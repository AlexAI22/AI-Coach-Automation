import fs from 'fs';
import path from 'path';
import { expect, type Page } from '@playwright/test';
import { LoginPage } from '../pages/LoginPage';
import { AuthBlockedError } from '../pages/MicrosoftLoginPage';
import { getEmail, getPassword } from './credentials';

/**
 * Authenticated session shared by the whole run.
 *
 * The login happens ONCE, in the single browser window the suite uses (see
 * tests/support/fixtures.ts) — there is no separate globalSetup browser any
 * more. The resulting cookies/localStorage are saved to AUTH_FILE so later runs
 * start already logged in and skip the login form altogether.
 */
export const AUTH_FILE = 'playwright/.auth/user.json';

/** True when a previous run left a usable session file behind. */
export function savedSessionExists(): boolean {
  try {
    return fs.statSync(AUTH_FILE).size > 0;
  } catch {
    return false;
  }
}

/**
 * Makes sure `page` is logged in, reusing the saved session when it is still
 * valid and logging in (once) when it is not.
 *
 * Called from the worker-scoped page fixture, so it runs a single time per run:
 * every test then starts from an authenticated window without re-authenticating.
 * Does nothing when no credentials are set — the credentialed tests skip
 * themselves in that case.
 */
/**
 * In-flight/completed auth for this worker process. The fixture that calls this
 * is worker-scoped, so it already runs once per run — this memo makes that a
 * guarantee rather than a consequence of fixture scoping: any extra caller gets
 * the same result without a second trip to the login form. A worker restart
 * re-imports the module and resets it, which is correct — that is a new browser.
 */
let authInFlight: Promise<void> | null = null;

/**
 * Records a login failure that retrying cannot fix (AuthBlockedError), so the
 * rest of the run fails at once instead of every test repeating the SSO
 * round-trip. It must be a file: Playwright replaces the worker process after
 * each failed test, which resets module state. It lives in the default output
 * dir, which Playwright empties at the start of every run, so it never leaks
 * into the next run.
 */
const AUTH_BLOCKED_FILE = path.join('test-results', '.auth-blocked.txt');

export async function ensureAuthenticated(page: Page): Promise<void> {
  if (authInFlight) return authInFlight;
  // Reset on failure so a retry can genuinely try again.
  authInFlight = authenticate(page).catch((error) => {
    authInFlight = null;
    if (error instanceof AuthBlockedError && !fs.existsSync(AUTH_BLOCKED_FILE)) {
      fs.mkdirSync(path.dirname(AUTH_BLOCKED_FILE), { recursive: true });
      fs.writeFileSync(AUTH_BLOCKED_FILE, error.message);
    }
    throw error;
  });
  return authInFlight;
}

async function authenticate(page: Page): Promise<void> {
  if (fs.existsSync(AUTH_BLOCKED_FILE)) {
    throw new AuthBlockedError(
      `Login already failed earlier in this run, not retrying: ${fs.readFileSync(AUTH_BLOCKED_FILE, 'utf8')}`,
    );
  }

  const email = getEmail();
  const password = getPassword();
  if (!email) {
    console.warn(
      '[session] No login email set (AICoach_MICROSOFT_EMAIL or EMAIL) — skipping login; credentialed tests will skip.',
    );
    return;
  }

  await page.goto('/', { waitUntil: 'domcontentloaded' });

  const loginPage = new LoginPage(page);
  // The PropelAuth login page renders a banner landmark too, so the banner
  // alone cannot tell the two apps apart — it must carry the signed-in user
  // menu, which only the authenticated shell has.
  const appShell = page
    .getByRole('banner')
    .filter({ has: page.getByRole('button', { name: 'User menu' }) });

  // Staging redirects to PropelAuth when the session is missing or expired, but
  // that redirect is CLIENT-SIDE and happens after domcontentloaded. Reading
  // page.url() here would race it and, when it lost, wrongly conclude the saved
  // session was still good — skipping the login and stranding every later
  // navigation on the login form (which surfaces as an unrelated "element not
  // found" timeout deep in a test). So wait for whichever actually renders.
  await expect(
    loginPage.continueButton.or(appShell).first(),
    'Neither the AI Coach app shell nor the PropelAuth "Sign in with SSO" page rendered',
  ).toBeVisible({ timeout: 45000 });

  if (await appShell.isVisible()) {
    console.warn('[session] Saved session still valid — no login needed this run.');
    // Re-save it so the refreshed token is persisted rather than letting the
    // stored one age out silently.
    await page.context().storageState({ path: AUTH_FILE });
    return;
  }

  console.warn(
    `[session] Saved session missing or expired — signing in once via SSO (${password ? 'password' : 'passwordless'} route).`,
  );
  await loginPage.isLoaded();
  await loginPage.loginExpectingSuccess(email, password);
  await expect(appShell, 'SSO login finished but the AI Coach app shell did not render').toBeVisible({
    timeout: 45000,
  });
  // Save (or refresh) the session so subsequent runs skip the login form.
  await page.context().storageState({ path: AUTH_FILE });
}
