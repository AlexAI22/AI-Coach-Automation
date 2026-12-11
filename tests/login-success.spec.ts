import { test, expect } from './support/fixtures';
import { LoginPage } from '../pages/LoginPage';
import { MicrosoftLoginPage } from '../pages/MicrosoftLoginPage';

/**
 * PropelAuth "Sign in with SSO" page behaviour, so these tests need a LOGGED-OUT
 * page: they take `anonPage` instead of `page`. It is a second window in the
 * SAME browser as the rest of the suite (see tests/support/fixtures.ts), opened
 * once and reused by every test here, with cookies cleared in between.
 *
 * No credentials are used: the hand-off test uses an address that only has to
 * carry the SSO domain, and stops at Microsoft's email box.
 */
const SSO_DOMAIN_PROBE_EMAIL = 'sso-routing-check@insight.com';

test.describe('Login (SSO)', () => {
  let loginPage: LoginPage;

  test.beforeEach(async ({ anonPage }) => {
    loginPage = new LoginPage(anonPage);
    await loginPage.goto();
    await loginPage.isLoaded();
  });

  test('should redirect a logged-out visitor to the Sign in with SSO page', async ({ anonPage }) => {
    await expect(anonPage).toHaveURL(LoginPage.SSO_PATH);
    await expect(loginPage.pageHeading).toBeVisible();
    await expect(loginPage.introText).toBeVisible();
    await expect(loginPage.emailInput).toBeVisible();
    await expect(loginPage.emailInput).toHaveAttribute('type', 'email');
    await expect(loginPage.continueButton).toBeVisible();
  });

  test('should stay on the SSO page when Continue is pressed with no email', async ({ anonPage }) => {
    await loginPage.continueButton.click();
    await expect(anonPage).toHaveURL(LoginPage.SSO_PATH);
    await expect(loginPage.emailInput).toBeVisible();
    await expect(loginPage.organizationNotFoundError).toHaveCount(0);
  });

  test('should block a malformed email with the browser validation', async ({ anonPage }) => {
    await loginPage.submitEmail('not-an-email');
    await expect(anonPage).toHaveURL(LoginPage.SSO_PATH);
    expect(await loginPage.emailInput.evaluate((input: HTMLInputElement) => input.validity.valid)).toBe(false);
  });

  test('should report "Organization not found" for a domain without SSO', async ({ anonPage }) => {
    await loginPage.submitEmail('invalid@test.com');
    await expect(loginPage.organizationNotFoundError).toBeVisible();
    await expect(loginPage.emailInput).toHaveAttribute('aria-invalid', 'true');
    await expect(anonPage).toHaveURL(LoginPage.SSO_PATH);
  });

  test('should hand an @insight.com email over to Microsoft Entra ID', async ({ anonPage }) => {
    await loginPage.submitEmail(SSO_DOMAIN_PROBE_EMAIL);
    await expect(anonPage).toHaveURL(/^https:\/\/login\.microsoftonline\.com\/[^/]+\/saml2/, { timeout: 30000 });
    // PropelAuth passes the address as login_hint, so Microsoft pre-fills it.
    await expect(new MicrosoftLoginPage(anonPage).emailInput).toHaveValue(SSO_DOMAIN_PROBE_EMAIL);
  });

  // The credentialed SSO login itself runs once per run in support/session.ts;
  // sales-coach.spec.ts asserts the app is reached without logging in again.
});
