import { test, expect } from './support/fixtures';
import { MyBookBetaPage } from '../pages/MyBookBeta';
import { MY_BOOK_TABS, MyBookTabs, SELECTED_TAB_COLOR } from '../pages/MyBookTabs';
import {
  ACCOUNT_COLUMNS,
  EMPTY_VALUE,
  MyBookAccountsTab,
  parseMoney,
  type AccountColumn,
  type AccountRow,
  type SortDirection,
} from '../pages/MyBookAccounts';
import { watchHttpErrors } from './support/httpErrors';
import { hasCredentials } from '../support/credentials';
import { CUSTOMER_ACCOUNT_PATH, MY_BOOK_PATH } from '../support/routes';

/**
 * My Book (Beta) → Accounts tab ("Accounts by priority" table).
 *
 * Test cases: features/myBookBeta.feature (TC-MB-05 … TC-MB-13); each test
 * carries its ID as a tag, e.g. `npx playwright test myBook --grep @TC-MB-10`.
 *
 * Every test starts from a FRESH load of the page, with Demo Mode on, so a
 * sort or an expanded row from one test can never leak into the next one.
 *
 * READ-ONLY: the expanded row's alert cards have "Dismiss" / "Add comment"
 * buttons that change real data; nothing here clicks them.
 */

const SKIP_REASON =
  'Credentials must be set (AICoach_MICROSOFT_EMAIL/AICoach_MICROSOFT_PASSWORD or EMAIL/PASSWORD)';

/** How a column's values compare, and which way its FIRST click sorts. */
const SORTABLE: { column: AccountColumn; kind: 'text' | 'int' | 'money'; firstClick: SortDirection }[] = [
  // Measured on staging: text columns start A→Z, numeric ones start high→low.
  { column: 'Account', kind: 'text', firstClick: 'ascending' },
  { column: 'Unread Alerts', kind: 'int', firstClick: 'descending' },
  { column: 'Annual MSFT Licensing Rev', kind: 'money', firstClick: 'descending' },
  { column: 'Total L12M ACR', kind: 'money', firstClick: 'descending' },
];

const FIELD: Record<string, keyof AccountRow> = {
  Account: 'name',
  'Unread Alerts': 'unreadAlerts',
  'Annual MSFT Licensing Rev': 'licensingRev',
  'Total L12M ACR': 'acr',
};

/**
 * Whether `values` are in `direction` order. Ties are allowed (the app keeps
 * tied rows in their previous relative order); "—" money values are skipped.
 */
function isSorted(values: string[], kind: 'text' | 'int' | 'money', direction: SortDirection): boolean {
  const sign = direction === 'ascending' ? 1 : -1;
  const compare = (a: string, b: string): number => {
    if (kind === 'text') return a.localeCompare(b, undefined, { sensitivity: 'base' });
    if (kind === 'int') return Number(a) - Number(b);
    return (parseMoney(a) ?? 0) - (parseMoney(b) ?? 0);
  };
  const comparable = kind === 'money' ? values.filter((v) => parseMoney(v) !== null) : values;
  return comparable.every((v, i) => i === 0 || sign * compare(comparable[i - 1], v) <= 0);
}

const opposite = (d: SortDirection): SortDirection => (d === 'ascending' ? 'descending' : 'ascending');

test.describe('My Book (Beta) — Accounts tab (reused session)', () => {
  test.describe.configure({ mode: 'serial' });

  let myBook: MyBookBetaPage;
  let accounts: MyBookAccountsTab;

  test.beforeEach(async ({ page }) => {
    test.skip(!hasCredentials(), SKIP_REASON);
    myBook = new MyBookBetaPage(page);
    accounts = new MyBookAccountsTab(page);
    await myBook.autoDismissWelcomeDialog();

    await myBook.goto();
    await myBook.ensureOpen();
    await myBook.ensureDemoModeOn();
    await accounts.waitForRows();
  });

  test.afterEach(async () => {
    // Shared window: sales-coach.spec.ts needs the welcome modal to stay open.
    await myBook?.stopAutoDismissWelcomeDialog();
  });

  test('should show the four tabs with Accounts selected by default', { tag: '@TC-MB-05' }, async ({ page }) => {
    const strip = new MyBookTabs(page);
    await expect(strip.tabs).toHaveCount(MY_BOOK_TABS.length);

    for (const [i, name] of MY_BOOK_TABS.entries()) {
      // In order, each labelled correctly (optionally followed by its badge).
      await expect(strip.tabs.nth(i)).toHaveText(new RegExp(`^${name}\\s*\\d*$`));
      await expect(strip.tab(name)).toBeVisible();
      await expect(strip.tab(name)).toHaveAttribute('aria-selected', name === 'Accounts' ? 'true' : 'false');
    }
    await expect(strip.selectedTab).toHaveCount(1);
    // The active tab is drawn in the brand accent (#D40E8C).
    await expect(strip.tab('Accounts')).toHaveCSS('color', SELECTED_TAB_COLOR);

    // Count badges load late and are absent when there is nothing to count, so
    // they are only checked when present: a number, labelled "<N> alerts".
    for (const name of MY_BOOK_TABS) {
      const badge = strip.tabBadge(name);
      if ((await badge.count()) === 0) continue;
      const value = ((await badge.textContent()) ?? '').trim();
      expect(value, `${name} badge should be a number`).toMatch(/^\d+$/);
      await expect(badge).toHaveAttribute('aria-label', `${value} alerts`);
      test.info().annotations.push({ type: `${name} badge`, description: value });
    }
  });

  test(
    'should show "Accounts by priority" with counts matching the rows and the book',
    { tag: '@TC-MB-06' },
    async ({ page }) => {
      const httpErrors = watchHttpErrors(page);

      await expect(accounts.heading).toHaveText(MyBookAccountsTab.HEADING);
      await expect(accounts.shownLabel).toBeVisible();
      await expect(accounts.showingLabel).toBeVisible();

      const rowCount = await accounts.rows.count();
      const shown = await accounts.shownCount();
      const showing = await accounts.showing();
      const ggps = await myBook.ggpCountValue();

      expect(rowCount, 'At least one account should be listed').toBeGreaterThan(0);
      expect(shown, '"N shown" should equal the rows on screen').toBe(rowCount);
      expect(showing.shown, '"Showing X of Y": X should equal the rows on screen').toBe(rowCount);
      expect(showing.total, '"Showing X of Y": Y should be at least X').toBeGreaterThanOrEqual(showing.shown);
      expect(showing.total, '"Showing X of Y": Y should equal the header\'s "N GGPs in your book"').toBe(ggps);

      // Pagination: on page 1, First/Previous are disabled; with everything on
      // one page, Next/Last are disabled too.
      await expect(accounts.currentPageButton).toHaveText('1');
      await expect(accounts.firstPageButton).toBeDisabled();
      await expect(accounts.prevPageButton).toBeDisabled();
      if (showing.shown >= showing.total) {
        await expect(accounts.nextPageButton).toBeDisabled();
        await expect(accounts.lastPageButton).toBeDisabled();
      }

      expect(httpErrors, `Unexpected HTTP errors: ${JSON.stringify(httpErrors, null, 2)}`).toEqual([]);
    },
  );

  test('should show all ten sortable column headers, unsorted', { tag: '@TC-MB-07' }, async () => {
    await expect(accounts.columnHeaders).toHaveCount(ACCOUNT_COLUMNS.length);
    for (const [i, column] of ACCOUNT_COLUMNS.entries()) {
      await expect(accounts.columnHeaders.nth(i), `Column ${i + 1}`).toHaveText(column);
      await expect(accounts.sortButton(column)).toBeVisible();
      await expect(accounts.columnHeader(column)).toHaveAttribute('aria-sort', 'none');
    }
  });

  test('should render every account row with well-formed values', { tag: '@TC-MB-08' }, async () => {
    const rows = await accounts.readRows();
    expect(rows.length).toBeGreaterThan(0);

    // Money cells start with the symbol of the selected currency, e.g. "GBP (£)" → "£".
    const currencyLabel = ((await myBook.selectedCurrency.textContent()) ?? '').trim();
    const symbol = currencyLabel.match(/\((.+)\)/)?.[1];
    const money = new RegExp(
      `^(${EMPTY_VALUE}|${symbol ? symbol.replace(/[$]/g, '\\$') : '\\D*'}\\s?\\d+(\\.\\d+)?[KMB]?)$`,
    );

    // Soft assertions: report every bad cell in every row, not just the first.
    for (const r of rows) {
      const at = `Row "${r.name || '(no name)'}"`;
      expect.soft(r.cellCount, `${at}: cell count`).toBe(ACCOUNT_COLUMNS.length);
      expect.soft(r.name, `${at}: account name`).not.toBe('');
      expect.soft(r.id, `${at}: account ID (10 digits)`).toMatch(/^\d{10}$/);
      expect.soft(r.motion, `${at}: motion`).not.toBe('');
      expect.soft(r.escalations, `${at}: escalations`).toMatch(/^\d+$/);
      expect.soft(r.unreadAlerts, `${at}: unread alerts`).toMatch(/^\d+$/);
      // The red badge before the name repeats the Unread Alerts count.
      if (r.unreadAlerts !== '0' || r.unreadBadge !== '') {
        expect.soft(r.unreadBadge, `${at}: badge should equal Unread Alerts`).toBe(r.unreadAlerts);
        expect.soft(r.unreadBadgeLabel, `${at}: badge aria-label`).toBe(`${r.unreadAlerts} unread alerts`);
      }
      expect.soft(r.nextCadenceCall, `${at}: next cadence call`).not.toBe('');
      expect.soft(r.lastContact, `${at}: last contact`).not.toBe('');
      expect.soft(r.salesChannels.length, `${at}: at least one sales channel`).toBeGreaterThan(0);
      for (const ch of r.salesChannels) expect.soft(ch, `${at}: sales channel chip`).not.toBe('');
      expect.soft(r.cloudCareRenewal, `${at}: CloudCare renewal`).not.toBe('');
      expect.soft(r.licensingRev, `${at}: Annual MSFT Licensing Rev (${currencyLabel})`).toMatch(money);
      expect.soft(r.acr, `${at}: Total L12M ACR (${currencyLabel})`).toMatch(money);
    }
  });

  /**
   * ASSUMPTION, inferred from staging data (Dec 2026) — confirm with product:
   * "priority" = most escalations first, then most unread alerts. Every account
   * currently has 0 escalations, so today this checks the Unread Alerts order.
   */
  test('should list accounts by priority (escalations, then unread alerts)', { tag: '@TC-MB-09' }, async () => {
    const rows = await accounts.readRows();
    const key = (r: AccountRow): [number, number] => [Number(r.escalations), Number(r.unreadAlerts)];
    for (let i = 1; i < rows.length; i++) {
      const [e0, u0] = key(rows[i - 1]);
      const [e1, u1] = key(rows[i]);
      expect(
        e0 > e1 || (e0 === e1 && u0 >= u1),
        `"${rows[i - 1].name}" (esc ${e0}, unread ${u0}) should not be below "${rows[i].name}" (esc ${e1}, unread ${u1})`,
      ).toBe(true);
    }
  });

  test('should sort by a column and reverse on the second click', { tag: '@TC-MB-10' }, async () => {
    const namesBefore = (await accounts.readRows()).map((r) => r.name).sort();

    for (const { column, kind, firstClick } of SORTABLE) {
      await test.step(`sort by ${column}`, async () => {
        for (const direction of [firstClick, opposite(firstClick)]) {
          await accounts.sortBy(column, direction);
          const rows = await accounts.readRows();
          const values = rows.map((r) => String(r[FIELD[column]]));
          expect(isSorted(values, kind, direction), `${column} ${direction}: ${values.join(', ')}`).toBe(true);

          // Sorting only reorders: the same accounts are still listed...
          expect(rows.map((r) => r.name).sort(), 'Sorting must not add or drop accounts').toEqual(namesBefore);
          // ...and only the sorted column reports a sort direction.
          for (const other of ACCOUNT_COLUMNS.filter((c) => c !== column)) {
            await expect(accounts.columnHeader(other), `${other} should be unsorted`).toHaveAttribute(
              'aria-sort',
              'none',
            );
          }
        }
      });
    }
  });

  test('should expand and collapse an account row on click', { tag: '@TC-MB-11' }, async ({ page }) => {
    const row = accounts.rows.first();
    const name = ((await accounts.nameButton(row).textContent()) ?? '').trim();
    const unread = ((await accounts.cell(row, 'Unread Alerts').textContent()) ?? '').trim();
    const rowCount = await accounts.rows.count();

    await expect(row).toHaveAttribute('aria-expanded', 'false');
    await accounts.toggleRow(row);

    // Expanding stays on the page and adds the details row under it.
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(page).toHaveURL(new RegExp(`${MY_BOOK_PATH}/?(\\?|#|$)`));
    const details = accounts.detailsRow(row);
    await expect(details.getByRole('region', { name: `Open alerts for ${name}`, exact: true })).toBeVisible();
    await expect(details.getByRole('region', { name: `Upcoming events for ${name}`, exact: true })).toBeVisible();

    // Both panels finish loading into a heading ("27 open alerts", "No upcoming events", ...).
    const alertsHeading = accounts.alertsRegion(name).getByRole('heading', { level: 3 });
    await expect(alertsHeading).toHaveText(/\d+ open alerts?|no open alerts/i, { timeout: 45000 });
    await expect(accounts.eventsRegion(name).getByRole('heading', { level: 3 }).first()).toBeVisible({
      timeout: 45000,
    });
    // "Open" and "unread" are different counts (open includes read alerts), so
    // they are recorded side by side rather than asserted equal.
    test.info().annotations.push({
      type: `Alerts for ${name}`,
      description: `${(await alertsHeading.textContent())?.trim()} / ${unread} unread in the table`,
    });

    // Second click collapses it again and removes the panels.
    await accounts.toggleRow(row);
    await expect(row).toHaveAttribute('aria-expanded', 'false');
    await expect(accounts.alertsRegion(name)).toBeHidden();
    await expect(accounts.eventsRegion(name)).toBeHidden();
    await expect(accounts.rows).toHaveCount(rowCount);
  });

  test('should expand with Enter and collapse with Space from the keyboard', { tag: '@TC-MB-12' }, async ({ page }) => {
    const row = accounts.rows.first();
    const name = ((await accounts.nameButton(row).textContent()) ?? '').trim();

    // Rows are focusable (tabindex=0) so they can be reached without a mouse.
    await expect(row).toHaveAttribute('tabindex', '0');
    await row.focus();
    await expect(row).toBeFocused();

    await page.keyboard.press('Enter');
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(accounts.alertsRegion(name)).toBeVisible();

    await page.keyboard.press(' ');
    await expect(row).toHaveAttribute('aria-expanded', 'false');
    await expect(accounts.alertsRegion(name)).toBeHidden();
  });

  test('should open the account page from the account name and return via the breadcrumb', { tag: '@TC-MB-13' }, async ({ page }) => {
    const row = accounts.rows.first();
    const name = ((await accounts.nameButton(row).textContent()) ?? '').trim();
    const id = ((await accounts.cell(row, 'Account').locator('span:not([aria-label])').textContent()) ?? '').trim();

    await accounts.nameButton(row).click();

    // e.g. /customer-value-portal/customer?id=<10-digit id>&id_type=SourceGGP&id_region=EMEA&from=book
    await page.waitForURL((url) => url.pathname === CUSTOMER_ACCOUNT_PATH);
    const url = new URL(page.url());
    expect(url.searchParams.get('id'), 'id').toBe(id);
    expect(url.searchParams.get('id_type'), 'id_type').toBe('SourceGGP');
    expect(url.searchParams.get('id_region'), 'id_region').toMatch(/^\w+$/);
    expect(url.searchParams.get('from'), 'from').toBe('book');

    // Reached from the book, the account page's breadcrumb is "My Book › <name>"
    // (NOT the "Customers" breadcrumb CustomerAccountPage keys on, which is why
    // that page object's heading locator is not reused here).
    const main = page.locator('main');
    // The account view can take a while to mount on staging.
    await expect(main.getByRole('heading', { level: 1 })).toHaveText(name, { timeout: 45000 });
    await expect(main.getByText(`GGP ID: ${id}`, { exact: true })).toBeVisible();
    const breadcrumb = main.getByRole('navigation').getByRole('link', { name: 'My Book', exact: true });
    await expect(breadcrumb).toHaveAttribute('href', MY_BOOK_PATH);

    // The breadcrumb leads back to My Book with the account listed again.
    await breadcrumb.click();
    await page.waitForURL((u) => u.pathname.replace(/\/$/, '') === MY_BOOK_PATH);
    await accounts.waitForRows();
    await expect(accounts.row(name)).toBeVisible();
  });
});
