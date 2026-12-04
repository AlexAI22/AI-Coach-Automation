import { test, expect } from './support/fixtures';
import { MyBookBetaPage } from '../pages/MyBookBeta';
import { watchHttpErrors } from './support/httpErrors';
import { getEmail, hasCredentials } from '../support/credentials';
import { CUSTOMER_LIST_VIEW_PATH, MY_BOOK_PATH } from '../support/routes';

/**
 * Customer Value Portal → My Book (Beta) (https://.../customer-value-portal/book).
 *
 * Test cases are documented in features/myBookBeta.feature; each test carries
 * its case ID as a tag, e.g. `npx playwright test myBookBeta --grep @TC-MB-03`.
 *
 * Runs in the single shared browser window from tests/support/fixtures.ts,
 * logged in once per run. The tests follow the manual flow in order (open the
 * view → Demo Mode → check the header), but every test calls ensureOpen(), so
 * each one can also run on its own.
 *
 * Demo Mode is left ON afterwards on purpose: the rest of the suite (the
 * customer list and account-detail specs) expects the Demo Mode sample data.
 */

/**
 * The "<team>, <region>" part of the subtitle for the logged-in staging
 * account. It is account-specific, so it can be overridden for a different
 * account (e.g. on CI) with MY_BOOK_SCOPE.
 */
const EXPECTED_BOOK_SCOPE = process.env.MY_BOOK_SCOPE ?? 'Books, EMEA';

/** Escape a literal string for use inside a RegExp. */
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SKIP_REASON =
  'Credentials must be set (AICoach_MICROSOFT_EMAIL/AICoach_MICROSOFT_PASSWORD or EMAIL/PASSWORD)';

test.describe('My Book (Beta) — header (reused session)', () => {
  test.describe.configure({ mode: 'serial' });

  let myBook: MyBookBetaPage;

  test.beforeEach(async ({ page }) => {
    test.skip(!hasCredentials(), SKIP_REASON);
    myBook = new MyBookBetaPage(page);
    await myBook.autoDismissWelcomeDialog();
  });

  // The window is shared by the whole run; sales-coach.spec.ts needs the
  // welcome modal to stay open, so never leave the auto-dismiss handler behind.
  test.afterEach(async () => {
    await myBook?.stopAutoDismissWelcomeDialog();
  });

  test(
    'should open the My Book (Beta) view from the view switcher',
    { tag: '@TC-MB-01' },
    async ({ page }) => {
      const httpErrors = watchHttpErrors(page);

      await myBook.goto();
      await myBook.waitUntilReady();
      await myBook.selectMyBookView();

      await expect(page).toHaveURL(new RegExp(`${escapeRegExp(MY_BOOK_PATH)}/?(\\?|#|$)`));
      await expect(myBook.heading).toBeVisible();

      // The view switcher shows both views, with My Book (Beta) the active one.
      await expect(myBook.viewSwitcher).toBeVisible();
      await expect(myBook.myBookViewLink).toHaveText(MyBookBetaPage.TITLE);
      await expect(myBook.myBookViewLink).toHaveAttribute('aria-current', 'page');
      await expect(myBook.myBookViewLink).toHaveAttribute('href', MY_BOOK_PATH);

      await expect(myBook.customerListViewLink).toBeVisible();
      await expect(myBook.customerListViewLink).toHaveText(MyBookBetaPage.CUSTOMER_LIST_LABEL);
      await expect(myBook.customerListViewLink).not.toHaveAttribute('aria-current', 'page');
      await expect(myBook.customerListViewLink).toHaveAttribute('href', CUSTOMER_LIST_VIEW_PATH);

      expect(httpErrors, `Unexpected HTTP errors: ${JSON.stringify(httpErrors, null, 2)}`).toEqual([]);
    },
  );

  test(
    'should enable Demo Mode, or confirm it is already enabled',
    { tag: '@TC-MB-02' },
    async () => {
      await myBook.ensureOpen();

      const outcome = await myBook.ensureDemoModeOn();
      test.info().annotations.push({
        type: 'Demo Mode',
        description:
          outcome === 'already-on'
            ? 'Was already enabled; state verified only, toggle not clicked.'
            : 'Was disabled; enabled by this test.',
      });

      await expect(myBook.demoModeButton).toBeVisible();
      await expect(myBook.demoModeButton).toHaveText(MyBookBetaPage.DEMO_MODE_LABEL);
      expect(await myBook.isDemoModeOn(), 'Demo Mode toggle should show its active state').toBe(true);
    },
  );

  test(
    'should display the My Book (Beta) title, owner, scope, GGP count and data-level note',
    { tag: '@TC-MB-03' },
    async () => {
      await myBook.ensureOpen();
      await myBook.ensureDemoModeOn();

      // Title.
      await expect(myBook.heading).toHaveText(MyBookBetaPage.TITLE);

      // Subtitle: "<email> · <team>, <region> · <N> GGPs in your book".
      // The app shows the email of the LOGGED-IN user, i.e. the account the run
      // signed in with, so it is compared with that rather than hard-coded.
      // (\s+ rather than literal spaces: whitespace is not normalised for a RegExp.)
      const email = (getEmail() ?? '').toLowerCase();
      await expect(myBook.subtitle).toHaveText(
        new RegExp(
          `^\\s*${escapeRegExp(email)}\\s+·\\s+${escapeRegExp(EXPECTED_BOOK_SCOPE)}\\s+·\\s+\\d+ GGPs? in your book\\s*$`,
          'i',
        ),
      );

      // Same checks part by part, so a failure names the part that is wrong.
      const parts = await myBook.subtitleParts();
      expect(parts, 'Subtitle should have exactly three "·"-separated parts').toHaveLength(3);
      expect(parts[0].toLowerCase(), 'Subtitle part 1: logged-in user email').toBe(email);
      expect(parts[1], 'Subtitle part 2: "<team>, <region>"').toBe(EXPECTED_BOOK_SCOPE);
      expect(parts[2], 'Subtitle part 3: GGP count').toMatch(MyBookBetaPage.GGP_COUNT_PATTERN);

      // The GGP count is emphasised (bold) and is a positive number. It is not
      // pinned to a fixed value: "Customize book" adds/removes accounts, so the
      // count legitimately changes. It is recorded in the report instead.
      await expect(myBook.ggpCount).toHaveText(MyBookBetaPage.GGP_COUNT_PATTERN);
      await expect(myBook.ggpCount).toHaveCSS('font-weight', '600');
      const ggps = await myBook.ggpCountValue();
      expect(ggps, 'GGP count should be a positive integer').toBeGreaterThan(0);
      test.info().annotations.push({ type: 'GGPs in book', description: String(ggps) });

      // Data-level note.
      await expect(myBook.dataLevelNote).toBeVisible();
      await expect(myBook.dataLevelNote).toHaveText(MyBookBetaPage.GGP_LEVEL_NOTE);
    },
  );

  test(
    'should display the header controls with their labels',
    { tag: '@TC-MB-04' },
    async () => {
      await myBook.ensureOpen();
      await myBook.ensureDemoModeOn();

      // Currency selector: shown with a selected currency like "GBP (£)" / "CHF".
      // The default depends on the account's region, so it is not pinned here.
      await expect(myBook.currencySelect).toBeVisible();
      await expect(myBook.selectedCurrency).toHaveText(/^[A-Z]{3}( \(.+\))?$/);
      for (const code of ['GBP', 'USD', 'EUR']) {
        await expect(myBook.currencySelect.locator(`option[value="${code}"]`)).toHaveCount(1);
      }

      // Demo Mode toggle.
      await expect(myBook.demoModeButton).toBeVisible();
      await expect(myBook.demoModeButton).toHaveText(MyBookBetaPage.DEMO_MODE_LABEL);

      // Customize book button and its hint.
      await expect(myBook.customizeBookButton).toBeVisible();
      await expect(myBook.customizeBookButton).toBeEnabled();
      await expect(myBook.customizeBookButton).toHaveText(MyBookBetaPage.CUSTOMIZE_BOOK_LABEL);
      await expect(myBook.customizeBookHint).toBeVisible();
      await expect(myBook.customizeBookHint).toHaveText(MyBookBetaPage.CUSTOMIZE_BOOK_HINT);
    },
  );
});
