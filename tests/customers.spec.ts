import { test, expect } from './support/fixtures';
import { CustomerListPage, type DemoCustomer } from '../pages/CustomerListPage';
import { CustomerAccountPage } from '../pages/CustomerAccountPage';
import { MyBookBetaPage } from '../pages/MyBookBeta';
import { watchHttpErrors } from './support/httpErrors';
import { hasCredentials } from '../support/credentials';
import { CUSTOMER_LIST_VIEW_PATH, MY_BOOK_PATH } from '../support/routes';

/**
 * Customer Value Portal → Customer List (https://.../customer-value-portal/customers).
 *
 * Test cases are documented in features/customers.feature; each test carries
 * its case ID as a tag, e.g. `npx playwright test customers --grep @TC-CL-07`.
 *
 * Flow, as in the manual test: select "Customer List" in the view switcher,
 * make sure Demo Mode is on, then check the page's text and elements. Every
 * test calls ensureOpen() + ensureDemoModeOn(), so each can also run alone.
 *
 * READ-ONLY. Nothing that changes data is clicked; the account team filter is
 * opened and closed but no member is picked.
 *
 * Demo Mode is left ON afterwards on purpose: the rest of the suite expects the
 * Demo Mode sample data.
 */

const SKIP_REASON =
  'Credentials must be set (AICoach_MICROSOFT_EMAIL/AICoach_MICROSOFT_PASSWORD or EMAIL/PASSWORD)';

/** Escape a literal string for use inside a RegExp. */
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The currency the Demo Mode values below are expressed in. */
const DEMO_CURRENCY = { code: 'GBP', symbol: '£', label: 'GBP (£)' };

/**
 * The Demo Mode sample set, in display order (alphabetical, case-insensitive),
 * as rendered in GBP on staging, Dec 2026.
 *
 * The amounts are CONVERTED for display (switching to USD turns £577K into
 * $773K), so if the app moves to live exchange rates these GBP figures can
 * drift without anything being wrong. If a money cell is the only mismatch,
 * check the rate before raising a bug. Names, IDs, channels and team initials
 * do not depend on the currency.
 */
const DEMO_CUSTOMERS: DemoCustomer[] = [
  {
    name: 'Ballyvesey Industries Ltd',
    id: '0009626222',
    channels: ['Microsoft CSP'],
    licensingRevenue: '£577K',
    acr: '£253K',
    invoicedTotal: '£830K',
    accountTeam: ['DW'],
  },
  {
    name: 'Inflexion Buyout V Investments LP',
    id: '0009623781',
    channels: ['Microsoft CSP', 'Microsoft Enterprise Agreement - Direct'],
    licensingRevenue: '£2.1M',
    acr: '£370K',
    invoicedTotal: '£2.4M',
    accountTeam: ['DW', 'RT'],
  },
  {
    name: 'Slater & Gordon',
    id: '0009608953',
    channels: ['Microsoft CSP', 'Microsoft MPSA'],
    licensingRevenue: '£530K',
    acr: '£96K',
    invoicedTotal: '£626K',
    accountTeam: ['JW'],
  },
  {
    name: 'SPORTECH PLC',
    id: '0009622311',
    channels: ['Microsoft CSP'],
    licensingRevenue: '£191K',
    acr: '£343K',
    invoicedTotal: '£534K',
    accountTeam: ['JW'],
  },
  {
    name: 'Tunstall Healthcare',
    id: '0009620780',
    // Four channels: the first two are shown, the rest collapse into "+2".
    channels: ['Microsoft CAMPUS/SCHOOL/EDUCATIONAL', 'Microsoft CSP', '+2'],
    licensingRevenue: '£1.5M',
    acr: '£493K',
    invoicedTotal: '£2.0M',
    accountTeam: ['DW'],
  },
];

/** A compact money amount: symbol, digits, optional one decimal, K/M/B suffix. */
const moneyPattern = (symbol: string): RegExp => new RegExp(`^${escapeRegExp(symbol)}\\d+(\\.\\d)?[KMB]?$`);

test.describe('Customer List (reused session)', () => {
  // In order (one worker), but NOT serial: every test sets up its own state, so
  // one failing check should not skip the rest of the page's checks.
  test.describe.configure({ mode: 'default' });

  let list: CustomerListPage;

  test.beforeEach(async ({ page }) => {
    test.skip(!hasCredentials(), SKIP_REASON);
    list = new CustomerListPage(page);
    await list.autoDismissWelcomeDialog();
  });

  // The window is shared by the whole run; sales-coach.spec.ts needs the
  // welcome modal to stay open, so never leave the auto-dismiss handler behind.
  test.afterEach(async () => {
    await list?.stopAutoDismissWelcomeDialog();
  });

  test(
    'should open the Customer List view from the view switcher',
    { tag: '@TC-CL-01' },
    async ({ page }) => {
      const httpErrors = watchHttpErrors(page);

      // Start on the OTHER view, so selecting "Customer List" is a real switch.
      const myBook = new MyBookBetaPage(page);
      await myBook.goto();
      await expect(myBook.heading).toBeVisible({ timeout: 30000 });
      await expect(list.customerListViewLink).not.toHaveAttribute('aria-current', 'page');

      await list.customerListViewLink.click();
      await page.waitForURL((url) => url.pathname.replace(/\/$/, '') === CUSTOMER_LIST_VIEW_PATH);
      await list.waitUntilReady();

      await expect(page).toHaveURL(new RegExp(`${escapeRegExp(CUSTOMER_LIST_VIEW_PATH)}/?(\\?|#|$)`));
      await expect(list.heading).toBeVisible();

      // Customer List is now the current view; My Book (Beta) is not.
      await expect(list.viewSwitcher).toBeVisible();
      await expect(list.customerListViewLink).toHaveText(CustomerListPage.CUSTOMER_LIST_LABEL);
      await expect(list.customerListViewLink).toHaveAttribute('aria-current', 'page');
      await expect(list.customerListViewLink).toHaveAttribute('href', CUSTOMER_LIST_VIEW_PATH);
      await expect(list.myBookViewLink).toHaveText(CustomerListPage.MY_BOOK_LABEL);
      await expect(list.myBookViewLink).not.toHaveAttribute('aria-current', 'page');
      await expect(list.myBookViewLink).toHaveAttribute('href', MY_BOOK_PATH);

      expect(httpErrors, `Unexpected HTTP errors: ${JSON.stringify(httpErrors, null, 2)}`).toEqual([]);
    },
  );

  test(
    'should enable Demo Mode, or confirm it is already enabled',
    { tag: '@TC-CL-02' },
    async () => {
      await list.ensureOpen();

      const outcome = await list.ensureDemoModeOn();
      test.info().annotations.push({
        type: 'Demo Mode',
        description:
          outcome === 'already-on'
            ? 'Was already enabled; state verified only, toggle not clicked.'
            : 'Was disabled; enabled by this test.',
      });

      await expect(list.demoModeButton).toBeVisible();
      await expect(list.demoModeButton).toHaveText(CustomerListPage.DEMO_MODE_LABEL);
      expect(await list.isDemoModeOn(), 'Demo Mode toggle should show its active state').toBe(true);
      await expect(list.rows.first()).toBeVisible();
    },
  );

  test(
    'should display the page title and subtitle',
    { tag: '@TC-CL-03' },
    async () => {
      await list.ensureOpen();
      await list.ensureDemoModeOn();

      await expect(list.heading).toHaveText(CustomerListPage.TITLE);
      await expect(list.subtitle).toBeVisible();
      await expect(list.subtitle).toHaveText(CustomerListPage.SUBTITLE);
    },
  );

  test(
    'should offer every display currency in the currency selector',
    { tag: '@TC-CL-04' },
    async () => {
      await list.ensureOpen();
      await list.ensureDemoModeOn();

      await expect(list.currencySelect).toBeVisible();
      await expect(list.currencySelect.locator('option')).toHaveText(CustomerListPage.CURRENCY_OPTIONS);
      // The selected currency is shown as "<code> (<symbol>)" or a bare code.
      await expect(list.selectedCurrency).toHaveText(/^[A-Z]{3}( \(.+\))?$/);
    },
  );

  test(
    'should show the search box and the account team filter with their placeholders',
    { tag: '@TC-CL-05' },
    async () => {
      await list.ensureOpen();
      await list.ensureDemoModeOn();

      await expect(list.searchInput).toBeVisible();
      await expect(list.searchInput).toBeEditable();
      await expect(list.searchInput).toHaveAttribute('placeholder', CustomerListPage.SEARCH_PLACEHOLDER);
      await expect(list.searchInput).toHaveValue('');

      await expect(list.teamFilterButton).toBeVisible();
      await expect(list.teamFilterButton).toBeEnabled();
      await expect(list.teamFilterButton).toHaveText(CustomerListPage.TEAM_FILTER_PLACEHOLDER);
    },
  );

  test(
    'should open the account team filter with its search box and options, and close it again',
    { tag: '@TC-CL-06' },
    async () => {
      await list.ensureOpen();
      await list.ensureDemoModeOn();

      await list.openTeamFilter();
      try {
        await expect(list.teamFilterSearch).toBeEditable();
        await expect(list.teamFilterSearch).toHaveValue('');

        // "All team members" comes first, followed by the team itself. The team
        // is the REAL Insight team (~480 people), so its members are not pinned.
        await expect(list.teamFilterOptions.first()).toHaveText(CustomerListPage.TEAM_FILTER_ALL_OPTION);
        expect(await list.teamFilterOptions.count(), 'Filter should list team members').toBeGreaterThan(1);

        // Each member option shows a name line and a role line.
        const member = list.teamFilterOptions.nth(1).locator('span');
        await expect(member).toHaveCount(2);
        await expect(member.nth(0)).not.toBeEmpty();
        await expect(member.nth(1)).not.toBeEmpty();
      } finally {
        await list.closeTeamFilter();
      }

      // Nothing was picked, so the toggle still shows its placeholder.
      await expect(list.teamFilterButton).toHaveText(CustomerListPage.TEAM_FILTER_PLACEHOLDER);
    },
  );

  test(
    'should render the six column headers in order, each with an info icon',
    { tag: '@TC-CL-07' },
    async () => {
      await list.ensureOpen();
      await list.ensureDemoModeOn();

      await expect(list.tableHeader).toBeVisible();
      await expect(list.headerCells).toHaveText(CustomerListPage.COLUMNS.map((c) => c.title));
      await expect(list.infoIcons).toHaveCount(CustomerListPage.COLUMNS.length);

      for (let i = 0; i < CustomerListPage.COLUMNS.length; i++) {
        const cell = list.headerCell(i);
        // Titles are stored in title case and DISPLAYED in upper case.
        await expect(cell).toHaveCSS('text-transform', 'uppercase');
        await expect(cell.getByRole('button', { name: 'More information' })).toBeVisible();
      }

      // "Success Motion" belongs to the older list layout; it is not on this view.
      await expect(list.tableHeader).not.toContainText('Success Motion');
    },
  );

  test(
    'should show each column tooltip on hover and hide it again',
    { tag: '@TC-CL-08' },
    async ({ page }) => {
      await list.ensureOpen();
      await list.ensureDemoModeOn();

      for (const [i, column] of CustomerListPage.COLUMNS.entries()) {
        await test.step(`"${column.title}" tooltip`, async () => {
          const tooltip = await list.openTooltip(i);
          await expect(tooltip).toHaveAttribute('aria-hidden', 'false');
          await expect(tooltip).toHaveCSS('opacity', '1');
          await expect(tooltip).toHaveText(column.tooltip);

          // Move off the icon. Playwright treats opacity 0 as visible, so the
          // hidden state is asserted through aria-hidden.
          await page.mouse.move(0, 0);
          await expect(tooltip).toHaveAttribute('aria-hidden', 'true');
        });
      }
    },
  );

  test(
    'should list the Demo Mode customers with their name, ID, channels, amounts and account team',
    { tag: '@TC-CL-09' },
    async () => {
      await list.ensureOpen();
      await list.ensureDemoModeOn();
      await list.ensureCurrency(DEMO_CURRENCY.code, DEMO_CURRENCY.symbol);

      // Exactly the sample set, in display order.
      await expect(list.rows).toHaveCount(DEMO_CUSTOMERS.length);
      for (const [i, customer] of DEMO_CUSTOMERS.entries()) {
        await expect(list.nameOf(list.rows.nth(i)), `Row ${i + 1} name`).toHaveText(customer.name);
      }

      for (const customer of DEMO_CUSTOMERS) {
        await test.step(customer.name, async () => {
          const row = list.rowFor(customer.name);
          await expect(row).toHaveCount(1);

          await expect(list.avatarOf(row)).toHaveText(customer.name.charAt(0).toUpperCase());
          await expect(list.nameOf(row)).toHaveText(customer.name);
          await expect(list.customerIdOf(row)).toHaveText(`Customer ID: ${customer.id}`);

          // Labelled per cell so a failure names the customer and the column.
          // Dec 2026: the nightly once read Tunstall Healthcare licensingRevenue
          // as £1.4M (expected £1.5M). A soft-check re-run the same day matched
          // every cell, so DEMO_CUSTOMERS was left as is. If the money cells flip
          // again, suspect the GBP conversion (see DEMO_CUSTOMERS) before
          // the fixture.
          const who = customer.name;
          await expect(list.channelBadgesOf(row), `${who}: channels`).toHaveText(customer.channels);

          await expect(list.cell(row, 'licensingRevenue'), `${who}: licensingRevenue`).toHaveText(
            customer.licensingRevenue,
          );
          await expect(list.cell(row, 'acr'), `${who}: acr`).toHaveText(customer.acr);
          await expect(list.cell(row, 'invoicedTotal'), `${who}: invoicedTotal`).toHaveText(customer.invoicedTotal);

          await expect(list.accountTeamBadgesOf(row), `${who}: accountTeam`).toHaveText(customer.accountTeam);
        });
      }
    },
  );

  test(
    'should format every row consistently',
    { tag: '@TC-CL-10' },
    async () => {
      await list.ensureOpen();
      await list.ensureDemoModeOn();
      await list.ensureCurrency(DEMO_CURRENCY.code, DEMO_CURRENCY.symbol);

      // Format rules that hold for ANY customer, so they keep their value if the
      // sample set changes (TC-CL-09 pins the exact data).
      const count = await list.rows.count();
      expect(count).toBeGreaterThan(0);
      const money = moneyPattern(DEMO_CURRENCY.symbol);

      for (let i = 0; i < count; i++) {
        const row = list.rows.nth(i);
        const name = ((await list.nameOf(row).textContent()) ?? '').trim();
        await test.step(name || `row ${i + 1}`, async () => {
          expect(name, 'Customer name should not be empty').not.toBe('');
          await expect(list.avatarOf(row)).toHaveText(name.charAt(0).toUpperCase());
          await expect(list.customerIdOf(row)).toHaveText(/^Customer ID: \d{10}$/);

          // At least one channel; at most two named badges plus a "+N" overflow.
          const channels = list.channelBadgesOf(row);
          const channelTexts = (await channels.allTextContents()).map((t) => t.trim());
          expect(channelTexts.length, 'At least one channel badge').toBeGreaterThan(0);
          const named = channelTexts.filter((t) => !/^\+\d+$/.test(t));
          const overflow = channelTexts.filter((t) => /^\+\d+$/.test(t));
          expect(named.length, 'At most two named channel badges').toBeLessThanOrEqual(2);
          expect(overflow.length, 'At most one "+N" overflow badge').toBeLessThanOrEqual(1);
          if (overflow.length) {
            expect(channelTexts[channelTexts.length - 1], 'The "+N" badge comes last').toBe(overflow[0]);
            expect(named.length, 'Overflow only once two channels are shown').toBe(2);
          }
          for (const t of named) expect(t).toMatch(/^Microsoft /);

          for (const column of ['licensingRevenue', 'acr', 'invoicedTotal'] as const) {
            await expect(list.cell(row, column), column).toHaveText(money);
          }

          // Account team: one or more two-letter initials badges.
          const team = list.accountTeamBadgesOf(row);
          expect(await team.count(), 'At least one account team badge').toBeGreaterThan(0);
          for (const t of await team.allTextContents()) expect(t.trim()).toMatch(/^[A-Z]{2}$/);
        });
      }
    },
  );

  test(
    'should show the "Showing X of Y" count and single-page pagination',
    { tag: '@TC-CL-11' },
    async () => {
      await list.ensureOpen();
      await list.ensureDemoModeOn();

      const rowCount = await list.rows.count();
      await expect(list.showingLabel).toHaveText(`Showing ${rowCount} of ${DEMO_CUSTOMERS.length} customers`);
      const { shown, total } = await list.showing();
      expect(shown, 'Label count should equal the rows rendered').toBe(rowCount);
      expect(total).toBe(DEMO_CUSTOMERS.length);

      // The whole sample set fits on one page: page 1 is current and every
      // navigation button is disabled.
      await expect(list.currentPageButton).toHaveText('1');
      await expect(list.currentPageButton).toHaveAttribute('aria-current', 'page');
      for (const button of [list.firstPageButton, list.prevPageButton, list.nextPageButton, list.lastPageButton]) {
        await expect(button).toBeVisible();
        await expect(button).toBeDisabled();
      }
    },
  );

  test(
    'should change the currency symbol on every amount and restore it',
    { tag: '@TC-CL-12' },
    async () => {
      await list.ensureOpen();
      await list.ensureDemoModeOn();

      const amounts = list.rows.locator(':scope > span');
      try {
        await list.ensureCurrency('USD', '$');
        await expect(list.selectedCurrency).toHaveText('USD ($)');
        await expect(list.rows).toHaveCount(DEMO_CUSTOMERS.length);
        // Three amounts per row, all in dollars now.
        await expect(amounts).toHaveCount(DEMO_CUSTOMERS.length * 3);
        const usd = moneyPattern('$');
        for (const text of await amounts.allTextContents()) expect(text.trim()).toMatch(usd);
      } finally {
        // Put the currency back for the rest of the run.
        await list.ensureCurrency(DEMO_CURRENCY.code, DEMO_CURRENCY.symbol);
      }

      await expect(list.selectedCurrency).toHaveText(DEMO_CURRENCY.label);
      // Switching back restores the original figures.
      const first = list.rowFor(DEMO_CUSTOMERS[0].name);
      await expect(list.cell(first, 'licensingRevenue')).toHaveText(DEMO_CUSTOMERS[0].licensingRevenue);
      await expect(list.cell(first, 'acr')).toHaveText(DEMO_CUSTOMERS[0].acr);
      await expect(list.cell(first, 'invoicedTotal')).toHaveText(DEMO_CUSTOMERS[0].invoicedTotal);
    },
  );

  // Navigates away from the list, so it runs last.
  test(
    'should open the customer account page when a row is clicked',
    { tag: '@TC-CL-13' },
    async ({ page }) => {
      await list.ensureOpen();
      await list.ensureDemoModeOn();

      const customer = DEMO_CUSTOMERS[0];
      await list.rowFor(customer.name).click();

      // Compared by exact pathname: a pattern for "/customer-value-portal/customer"
      // is already satisfied by the list's own ".../customers" URL.
      await page.waitForURL((u) => u.pathname === CustomerAccountPage.PATH, { timeout: 30000 });
      const url = new URL(page.url());
      expect(url.pathname).toBe(CustomerAccountPage.PATH);
      expect(url.searchParams.get('id')).toBe(customer.id);
      expect(url.searchParams.get('id_type')).toBe('SourceGGP');
      expect(url.searchParams.get('from'), 'The account page should know it came from the Customer List').toBe(
        'customers',
      );

      // The account view can take a while to mount on staging.
      const account = new CustomerAccountPage(page);
      await expect(account.heading).toHaveText(customer.name, { timeout: 45000 });
    },
  );
});
