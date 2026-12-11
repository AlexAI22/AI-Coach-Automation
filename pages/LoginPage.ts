import { Page, Locator, expect } from '@playwright/test';
import { AuthBlockedError, MicrosoftLoginPage, IDENTITY_PROVIDER_URL } from './MicrosoftLoginPage';

/** Upper bound for the whole SSO round-trip, including time for a person to answer a passkey/MFA prompt. */
const SSO_LOGIN_TIMEOUT_MS = 180000;

/**
 * PropelAuth "Sign in with SSO" page (staging tenant AICOACH-STAGING).
 *
 * Email/password login was switched off on PropelAuth: every visit to the login
 * page now lands on /en/login_sso, which only asks for an organization email.
 * PropelAuth then looks the domain up (GET /api/fe/v3/login/check) and, for
 * @insight.com, hands off over SAML to Microsoft Entra ID; see
 * MicrosoftLoginPage for the rest of the flow. A domain with no SSO
 * organization stays here with "Organization not found".
 */
export class LoginPage {
  static readonly SSO_PATH = /\/login_sso/;

  readonly page: Page;
  readonly pageHeading: Locator;
  readonly introText: Locator;
  readonly emailInput: Locator;
  readonly continueButton: Locator;
  /** Inline error for an email whose domain has no SSO organization. */
  readonly organizationNotFoundError: Locator;

  constructor(page: Page) {
    this.page = page;
    this.pageHeading = page.getByRole('heading', { name: 'Sign in with SSO' });
    this.introText = page.getByText('Enter your organization email address to sign in.');
    this.emailInput = page.getByRole('textbox', { name: 'Email' });
    this.continueButton = page.getByRole('button', { name: 'Continue' });
    this.organizationNotFoundError = page.getByText('Organization not found');
  }

  async goto(): Promise<void> {
    // Staging redirects to PropelAuth; wait for the DOM rather than every
    // resource so a slow third-party asset can't stall navigation.
    await this.page.goto('/', { waitUntil: 'domcontentloaded' });
  }

  async isLoaded(): Promise<void> {
    await expect(this.pageHeading).toBeVisible();
    await expect(this.continueButton).toBeVisible();
  }

  /** Enters an organization email and presses Continue. */
  async submitEmail(email: string): Promise<void> {
    await this.fillStable(this.emailInput, email);
    await this.continueButton.click();
  }

  /**
   * Full SSO login: PropelAuth email step, then Microsoft Entra ID, until the
   * app is reached.
   *
   * With a password the password route is taken (passkey prompts are stubbed
   * out). Without one the account's passwordless route is used, which needs a
   * person at the machine (Windows Hello / passkey), so it is only allowed
   * outside CI.
   *
   * NOTE: the password is inherently present in the Microsoft login request,
   * which a Playwright trace would capture; tracing is off by default.
   */
  async loginExpectingSuccess(email: string, password?: string): Promise<void> {
    const microsoft = new MicrosoftLoginPage(this.page);
    const interactive = !process.env.CI;
    const run = async () => {
      await this.submitEmail(email);
      await this.waitForHandOff(email);
      await microsoft.signIn({ email, password, interactive, timeoutMs: SSO_LOGIN_TIMEOUT_MS });
    };
    // Only a person at the machine can answer the OS passkey prompt, so stub it
    // out whenever the password route is available or nobody is there.
    await (password || !interactive ? microsoft.withoutPasskeys(run) : run());
    await expect(this.page).not.toHaveURL(IDENTITY_PROVIDER_URL, { timeout: 30000 });
  }

  /** Waits until PropelAuth sends the browser on to the organization's identity provider. */
  private async waitForHandOff(email: string): Promise<void> {
    await expect(
      this.organizationNotFoundError.or(this.page.locator('body').filter({ hasNot: this.pageHeading })),
    ).toBeVisible({ timeout: 30000 });
    if (await this.organizationNotFoundError.isVisible()) {
      throw new AuthBlockedError(
        `PropelAuth has no SSO organization for "${email}" (Organization not found). ` +
          'Use an @insight.com account in AICoach_MICROSOFT_EMAIL (CI: AICOACH_EMAIL).',
      );
    }
  }

  /**
   * Fills a PropelAuth field and confirms the value actually stuck.
   *
   * The PropelAuth email field re-renders the (controlled) input shortly after
   * the first keystroke, which wipes or truncates what was typed (observed:
   * "alexandru.strangov@..." arriving as "andru.strangov@..."). So we fill, let
   * it settle, and re-fill until the DOM value matches before moving on.
   */
  private async fillStable(field: Locator, value: string): Promise<void> {
    // A single-line input silently drops newlines, so compare against the value
    // that can actually land in the field.
    const expected = value.replace(/[\r\n]+/g, '');
    await field.click();
    await field.fill(expected);
    for (let attempt = 0; attempt < 5; attempt++) {
      await this.page.waitForTimeout(500);
      if ((await field.inputValue()) === expected) return;
      await field.fill(expected);
    }
    // Surface a clear failure rather than submitting a half-typed value.
    await expect(field).toHaveValue(expected, { timeout: 3000 });
  }
}
