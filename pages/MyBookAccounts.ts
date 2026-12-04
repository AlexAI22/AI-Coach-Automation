import { Page, Locator, expect } from '@playwright/test';

/**
 * My Book (Beta) → "Accounts" tab: the "Accounts by priority" table and its
 * pagination footer. The page header lives in MyBookBeta.ts, the tab strip in
 * MyBookTabs.ts.
 *
 * Structure (recon on staging, Dec 2026):
 *   <section>
 *     tab strip (see MyBookTabs.ts)
 *     <h2>Accounts by priority</h2> <p>N shown</p>
 *     <table> 10 sortable columns: <th aria-sort="none|ascending|descending">
 *       with a <button> inside.
 *       Account rows: <tr tabindex="0" aria-expanded="false|true">. Clicking a
 *       row (or Enter / Space on it) toggles a details row right after it with
 *       two regions, "Open alerts for <name>" and "Upcoming events for <name>".
 *       The account NAME is a <button> that opens the account page instead.
 *       While loading (~5-15s) the tbody holds placeholder <tr>s with no name
 *       button, so a bare `tbody tr` count is not "rows loaded".
 *     footer: "Showing X of Y customers" + First/Previous/<page>/Next/Last.
 *   </section>
 *
 * The details row's alert cards carry "Dismiss" and "Add comment" buttons.
 * Those MUTATE real data — nothing here clicks them.
 */

/** The table's columns, left to right. */
export const ACCOUNT_COLUMNS = [
  'Account',
  'Motion',
  'Escalations',
  'Unread Alerts',
  'Next Cadence Call',
  'Last Contact',
  'Sales Channel(s)',
  'CloudCare Renewal',
  'Annual MSFT Licensing Rev',
  'Total L12M ACR',
] as const;
export type AccountColumn = (typeof ACCOUNT_COLUMNS)[number];

export type SortDirection = 'ascending' | 'descending';

/** One account row, read from the DOM as text. */
export interface AccountRow {
  name: string;
  id: string;
  /** Number in the red badge before the name. */
  unreadBadge: string;
  /** The badge's aria-label, e.g. "38 unread alerts". */
  unreadBadgeLabel: string;
  motion: string;
  escalations: string;
  unreadAlerts: string;
  nextCadenceCall: string;
  lastContact: string;
  salesChannels: string[];
  cloudCareRenewal: string;
  licensingRev: string;
  acr: string;
  cellCount: number;
}

/** The placeholder shown for an empty value. */
export const EMPTY_VALUE = '—';

/**
 * "£1.5M" → 1_500_000, "£577K" → 577_000, "$12" → 12. Returns null for the
 * "—" placeholder or anything without a number.
 */
export function parseMoney(text: string): number | null {
  const m = text.replace(/,/g, '').match(/(-?\d+(?:\.\d+)?)\s*([KMB])?/i);
  if (!m) return null;
  const scale = { K: 1e3, M: 1e6, B: 1e9 }[(m[2] ?? '').toUpperCase() as 'K' | 'M' | 'B'] ?? 1;
  return Number(m[1]) * scale;
}

export class MyBookAccountsTab {
  static readonly HEADING = 'Accounts by priority';

  readonly page: Page;
  readonly section: Locator;
  readonly heading: Locator;
  readonly shownLabel: Locator;
  readonly table: Locator;
  readonly columnHeaders: Locator;
  /** Real account rows only (not loading placeholders, not details rows). */
  readonly rows: Locator;
  readonly showingLabel: Locator;
  readonly firstPageButton: Locator;
  readonly prevPageButton: Locator;
  readonly nextPageButton: Locator;
  readonly lastPageButton: Locator;
  readonly currentPageButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading', { level: 2, name: MyBookAccountsTab.HEADING, exact: true });
    this.section = page.locator('section').filter({ has: this.heading });

    this.shownLabel = this.section.getByText(/^\d+ shown$/);

    this.table = this.section.locator('table');
    this.columnHeaders = this.table.locator('thead th');
    this.rows = this.table
      .locator('tbody > tr[aria-expanded]')
      .filter({ has: page.locator('td').first().getByRole('button') });

    this.showingLabel = this.section.getByText(/^Showing \d+ of \d+ customers$/);
    this.firstPageButton = this.section.getByRole('button', { name: 'First page' });
    this.prevPageButton = this.section.getByRole('button', { name: 'Previous page' });
    this.nextPageButton = this.section.getByRole('button', { name: 'Next page' });
    this.lastPageButton = this.section.getByRole('button', { name: 'Last page' });
    this.currentPageButton = this.section.locator('button[aria-current="page"]');
  }

  /** Wait for the real account rows (the placeholders take ~5-15s to go). */
  async waitForRows(): Promise<void> {
    await expect(this.heading).toBeVisible({ timeout: 30000 });
    await expect(this.rows.first(), 'Accounts table never replaced its loading placeholders').toBeVisible({
      timeout: 60000,
    });
  }

  columnHeader(column: AccountColumn): Locator {
    return this.columnHeaders.filter({ has: this.page.getByRole('button', { name: column, exact: true }) });
  }

  sortButton(column: AccountColumn): Locator {
    return this.columnHeader(column).getByRole('button', { name: column, exact: true });
  }

  /** aria-sort of a column header: "none" | "ascending" | "descending". */
  async sortState(column: AccountColumn): Promise<string | null> {
    return this.columnHeader(column).getAttribute('aria-sort');
  }

  /**
   * Click a column's sort button and wait for the header to report `expected`.
   * Re-sorting is client-side and immediate, but the header is polled so a
   * slow re-render cannot be read half-way.
   */
  async sortBy(column: AccountColumn, expected: SortDirection): Promise<void> {
    await this.sortButton(column).click();
    await expect(this.columnHeader(column)).toHaveAttribute('aria-sort', expected);
  }

  cell(row: Locator, column: AccountColumn): Locator {
    return row.locator(':scope > td').nth(ACCOUNT_COLUMNS.indexOf(column));
  }

  nameButton(row: Locator): Locator {
    return this.cell(row, 'Account').getByRole('button');
  }

  /** Row for a given account name. */
  row(name: string): Locator {
    return this.rows.filter({ has: this.page.getByRole('button', { name, exact: true }) });
  }

  /** The details row rendered directly after an expanded account row. */
  detailsRow(row: Locator): Locator {
    return row.locator('xpath=following-sibling::tr[1]');
  }

  alertsRegion(name: string): Locator {
    return this.section.getByRole('region', { name: `Open alerts for ${name}`, exact: true });
  }

  eventsRegion(name: string): Locator {
    return this.section.getByRole('region', { name: `Upcoming events for ${name}`, exact: true });
  }

  /**
   * Toggle a row by clicking a plain cell. Escalations is used because it is
   * just a number — the Account cell holds the name button, which navigates.
   */
  async toggleRow(row: Locator): Promise<void> {
    await this.cell(row, 'Escalations').click();
  }

  /** Read every account row in on-screen order, in a single round trip. */
  async readRows(): Promise<AccountRow[]> {
    return this.rows.evaluateAll((trs) =>
      trs.map((tr) => {
        const td = Array.from(tr.querySelectorAll(':scope > td'));
        const text = (el: Element | null | undefined): string =>
          (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
        const account = td[0];
        const badge = account?.querySelector('span[aria-label]');
        return {
          name: text(account?.querySelector('button')),
          id: text(account?.querySelector('span:not([aria-label])')),
          unreadBadge: text(badge),
          unreadBadgeLabel: badge?.getAttribute('aria-label') ?? '',
          motion: text(td[1]),
          escalations: text(td[2]),
          unreadAlerts: text(td[3]),
          nextCadenceCall: text(td[4]),
          lastContact: text(td[5]),
          salesChannels: Array.from(td[6]?.querySelectorAll('span') ?? []).map((s) => text(s)),
          cloudCareRenewal: text(td[7]),
          licensingRev: text(td[8]),
          acr: text(td[9]),
          cellCount: td.length,
        };
      }),
    );
  }

  /** Parse "N shown". */
  async shownCount(): Promise<number> {
    const text = (await this.shownLabel.textContent()) ?? '';
    return Number(text.match(/(\d+) shown/)?.[1] ?? NaN);
  }

  /** Parse "Showing X of Y customers". */
  async showing(): Promise<{ shown: number; total: number }> {
    const text = (await this.showingLabel.textContent()) ?? '';
    const m = text.match(/Showing\s+(\d+)\s+of\s+(\d+)/);
    return { shown: Number(m?.[1] ?? NaN), total: Number(m?.[2] ?? NaN) };
  }
}
