import { expect, type Locator, type Page } from '@playwright/test';

/**
 * A login failure that retrying cannot fix (wrong account, rejected password,
 * MFA in an unattended run, ...). support/session.ts remembers it for the rest
 * of the run so every later test fails at once instead of repeating the whole
 * SSO round-trip.
 */
export class AuthBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthBlockedError';
  }
}

/** Hosts the login passes through: PropelAuth (SSO entry) and Microsoft Entra ID. */
export const IDENTITY_PROVIDER_URL = /^https:\/\/([^/]+\.propelauth(test)?\.com|login\.microsoft(online)?\.com)\//;

/** True once the browser has left the identity providers and the app's auth callback. */
export function isBackOnApp(url: string): boolean {
  return /^https?:/.test(url) && !IDENTITY_PROVIDER_URL.test(url) && !/\/api\/auth\//.test(url);
}

type Screen =
  | 'staySignedIn'
  | 'mfa'
  | 'passwordRejected'
  | 'password'
  | 'chooseMethod'
  | 'passkey'
  | 'email'
  | 'transition';

export type MicrosoftSignInOptions = {
  email: string;
  /** Optional: without it the passwordless (passkey / Windows Hello) route is used. */
  password?: string;
  /** Whether a person can complete passkey / MFA prompts in the window (false on CI). */
  interactive: boolean;
  timeoutMs: number;
};

/**
 * Microsoft Entra ID sign-in (tenant "Insight Single Sign on"), reached from the
 * PropelAuth "Sign in with SSO" page via SAML.
 *
 * Observed screens, in the order Microsoft can show them:
 *  1. "Sign in" email box. Skipped when PropelAuth's login_hint matches a known
 *     account: Microsoft then keeps `loginfmt` as a HIDDEN pre-filled input.
 *  2. "Face, fingerprint, PIN or security key": passwordless default for the
 *     account (Windows Hello / passkey OS prompt).
 *  3. "Choose a way to sign in": shown when that passkey attempt fails; offers
 *     "Use my password".
 *  4. "Enter password".
 *  5. MFA ("Approve sign in request", "Verify your identity", ...), if policy asks.
 *  6. "Stay signed in?".
 */
export class MicrosoftLoginPage {
  readonly page: Page;
  readonly emailInput: Locator;
  readonly nextButton: Locator;
  readonly passkeyHeading: Locator;
  readonly chooseMethodHeading: Locator;
  readonly useMyPasswordButton: Locator;
  readonly passwordInput: Locator;
  readonly signInButton: Locator;
  readonly passwordError: Locator;
  readonly mfaHeading: Locator;
  readonly staySignedInHeading: Locator;
  readonly staySignedInYesButton: Locator;

  constructor(page: Page) {
    this.page = page;
    // `:visible` matters: when the email step is skipped, a hidden `loginfmt`
    // input still holds the address.
    this.emailInput = page.locator('input[name="loginfmt"]:visible');
    this.nextButton = page.getByRole('button', { name: 'Next' });
    this.passkeyHeading = page.getByRole('heading', { name: 'Face, fingerprint, PIN or security key' });
    this.chooseMethodHeading = page.getByRole('heading', { name: 'Choose a way to sign in' });
    this.useMyPasswordButton = page.getByRole('button', { name: 'Use my password' });
    this.passwordInput = page.locator('input[name="passwd"]:visible');
    this.signInButton = page.getByRole('button', { name: 'Sign in' });
    this.passwordError = page
      .locator('#passwordError')
      .or(page.getByRole('alert').filter({ hasText: /password is incorrect|incorrect password/i }));
    this.mfaHeading = page.getByRole('heading', {
      name: /approve sign in request|verify your identity|enter code|more information required/i,
    });
    this.staySignedInHeading = page.getByRole('heading', { name: 'Stay signed in?' });
    this.staySignedInYesButton = page.getByRole('button', { name: 'Yes' });
  }

  /**
   * Drives the Microsoft screens until the browser is sent back to the app.
   * Each screen is handled as it appears, because which ones show up depends on
   * the account, the device and Conditional Access policy.
   */
  async signIn({ email, password, interactive, timeoutMs }: MicrosoftSignInOptions): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    /** Screens on which the run is waiting for a person (passkey, MFA, ...). */
    const announced = new Set<Screen>();
    const announce = (screen: Screen, message: string) => {
      if (announced.has(screen)) return;
      announced.add(screen);
      console.warn(`[login] ${message}`);
    };
    let passwordSubmitted = false;

    while (Date.now() < deadline) {
      if (isBackOnApp(this.page.url())) return;
      const screen = await this.currentScreen();
      switch (screen) {
        case 'email':
          await this.emailInput.fill(email);
          await this.advance(this.emailInput, () => this.nextButton.click());
          break;
        case 'passkey':
          if (password) {
            // The passkey prompt is stubbed out (see withoutPasskeys), so this
            // attempt fails and Microsoft moves on to "Choose a way to sign in".
          } else if (interactive) {
            announce(screen, 'Complete the Windows Hello / passkey prompt to finish signing in.');
          } else {
            throw new AuthBlockedError(
              `Microsoft asks ${email} for a passkey (Windows Hello / security key), which an unattended run cannot provide. ` +
                'Set AICoach_MICROSOFT_PASSWORD (CI: AICOACH_PASSWORD) so the password route is used.',
            );
          }
          break;
        case 'chooseMethod':
          if (!password) {
            if (!interactive) {
              throw new AuthBlockedError(
                'Microsoft fell back to "Choose a way to sign in" and no password is set (AICoach_MICROSOFT_PASSWORD / PASSWORD).',
              );
            }
            announce(screen, 'Pick a sign-in method in the browser window to continue.');
            break;
          }
          await this.advance(this.chooseMethodHeading, () => this.useMyPasswordButton.click());
          break;
        case 'password':
          if (!password) {
            if (!interactive) {
              throw new AuthBlockedError('Microsoft asks for a password and none is set (AICoach_MICROSOFT_PASSWORD / PASSWORD).');
            }
            announce(screen, 'Enter your password in the browser window to continue.');
            break;
          }
          if (passwordSubmitted) break; // still processing the submit
          await this.passwordInput.fill(password);
          passwordSubmitted = true;
          await this.advance(this.passwordInput, () => this.signInButton.click());
          break;
        case 'passwordRejected':
          throw new AuthBlockedError(
            `Microsoft rejected the password for ${email}. Check AICoach_MICROSOFT_PASSWORD (CI: AICOACH_PASSWORD); ` +
              'repeated attempts can lock the account.',
          );
        case 'mfa':
          if (!interactive) {
            throw new AuthBlockedError(
              `Microsoft requires multi-factor authentication for ${email}, which an unattended run cannot complete. ` +
                'Use a test account excluded from MFA by Conditional Access, or run locally and approve the prompt.',
            );
          }
          announce(screen, 'Approve the multi-factor prompt (e.g. Microsoft Authenticator) to continue.');
          break;
        case 'staySignedIn':
          await this.advance(this.staySignedInHeading, () => this.staySignedInYesButton.click());
          break;
        case 'transition':
          break;
      }
      await this.page.waitForTimeout(1000);
    }
    const waitingOn = [...announced].join(', ');
    const message =
      `Microsoft sign-in did not return to the app within ${Math.round(timeoutMs / 1000)}s` +
      `${waitingOn ? ` while waiting for a person to complete: ${waitingOn}` : ''} (last URL: ${this.page.url().split('?')[0]}).`;
    // An unanswered prompt will not answer itself on the next test, so stop the run rather than wait again.
    throw waitingOn ? new AuthBlockedError(message) : new Error(message);
  }

  /**
   * Turns WebAuthn into a virtual authenticator with no credentials for `run`,
   * so Microsoft's passkey attempt fails straight away instead of opening an OS
   * Windows Hello dialog nobody will answer. Chromium only; a no-op elsewhere.
   */
  async withoutPasskeys<T>(run: () => Promise<T>): Promise<T> {
    if (this.page.context().browser()?.browserType().name() !== 'chromium') return run();
    const cdp = await this.page.context().newCDPSession(this.page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: false,
      },
    });
    try {
      return await run();
    } finally {
      await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }).catch(() => {});
      await cdp.send('WebAuthn.disable').catch(() => {});
      await cdp.detach().catch(() => {});
    }
  }

  private async currentScreen(): Promise<Screen> {
    if (!/login\.microsoft(online)?\.com/.test(this.page.url())) return 'transition';
    // Order matters: the rejected-password state is the password screen plus an error.
    const checks: [Screen, Locator][] = [
      ['staySignedIn', this.staySignedInHeading],
      ['mfa', this.mfaHeading],
      ['passwordRejected', this.passwordError],
      ['password', this.passwordInput],
      ['chooseMethod', this.chooseMethodHeading],
      ['passkey', this.passkeyHeading],
      ['email', this.emailInput],
    ];
    for (const [screen, locator] of checks) {
      if (await locator.isVisible().catch(() => false)) return screen;
    }
    return 'transition';
  }

  /** Performs `action`, then gives the screen (identified by `anchor`) time to go away. */
  private async advance(anchor: Locator, action: () => Promise<void>): Promise<void> {
    await action();
    await expect(anchor).toBeHidden({ timeout: 15000 }).catch(() => {});
  }
}
