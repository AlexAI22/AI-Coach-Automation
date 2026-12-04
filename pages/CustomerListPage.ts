import { Page, Locator, expect } from '@playwright/test';
import { CUSTOMER_LIST_VIEW_PATH } from '../support/routes';
import { openInfoTooltip } from './infoTooltip';

/**
 * The welcome-modal handler registered on each page, so it is added once and
 * can be removed again (see autoDismissWelcomeDialog()).
 */
const welcomeHandlers = new WeakMap<Page, Locator>();

/** One customer of the Demo Mode sample set, as rendered in the list. */
export type DemoCustomer = {
  name: string;
  id: string;
  /** Channel badges in display order, including a trailing "+N" overflow badge. */
  channels: string[];
  licensingRevenue: string;
  acr: string;
  invoicedTotal: string;
  /** Account team initials badges, in display order. */
  accountTeam: string[];
};

/**
 * Customer Value Portal → Customer List (https://.../customer-value-portal/customers).
 *
 * Layout (top → bottom):
 *   - <h1> "Microsoft Customer Insights" + subtitle
 *   - view switcher <nav aria-label="Customer Value Portal view"> with the links
 *     "My Book (Beta)" (/customer-value-portal/book) and "Customer List"
 *     (/customer-value-portal/customers); the active one has aria-current="page"
 *   - "Demo Mode" toggle button and the "Display currency" <select>
 *   - search box + "Filter by account team" dropdown
 *   - the customer list: a CSS grid (not a <table>) with a header row of six
 *     columns, each carrying a "More information" tooltip icon, then one
 *     clickable row per customer
 *   - "Showing X of Y customers" + First / Previous / <page> / Next / Last
 *
 * MEASURED on staging (Dec 2026):
 *   - Tooltips are rendered up front, one per column, as role="tooltip" with
 *     aria-hidden="true" and opacity 0. Hovering OR focusing an icon flips its
 *     tooltip to aria-hidden="false" / opacity 1 and only THEN sets the icon's
 *     aria-describedby to that tooltip's id. Playwright counts an opacity-0
 *     element as visible, so "hidden" is asserted through aria-hidden.
 *   - The account team filter lists the REAL Insight team (~480 entries), not
 *     the Demo Mode set. It closes when its toggle or the page is clicked, but
 *     NOT on Escape.
 *   - A row click opens /customer-value-portal/customer?id=<id>&id_type=SourceGGP
 *     &id_region=<region>&from=customers.
 *
 * Locators are anchored on roles, accessible names, text and grid structure,
 * like the rest of the page objects in this suite.
 */
export class CustomerListPage {
  static readonly TITLE = 'Microsoft Customer Insights';
  static readonly SUBTITLE = 'Manage and track your Microsoft customer relationships';
  static readonly MY_BOOK_LABEL = 'My Book (Beta)';
  static readonly CUSTOMER_LIST_LABEL = 'Customer List';
  static readonly DEMO_MODE_LABEL = 'Demo Mode';
  static readonly SEARCH_PLACEHOLDER = "Search by customer's sold-to, RP, GP, or GGP name or ID number";
  static readonly TEAM_FILTER_PLACEHOLDER = 'Filter by account team';
  /** Ends in a real ellipsis character (U+2026), not three dots. */
  static readonly TEAM_FILTER_SEARCH_PLACEHOLDER = 'Type a name…';
  static readonly TEAM_FILTER_ALL_OPTION = 'All team members';

  /** Every currency the selector offers, in display order. */
  static readonly CURRENCY_OPTIONS = [
    'AUD ($)',
    'CAD ($)',
    'CHF',
    'CNY (¥)',
    'EUR (€)',
    'GBP (£)',
    'HKD ($)',
    'NZD ($)',
    'SEK (kr)',
    'SGD ($)',
    'USD ($)',
  ];

  /** Column headers in display order, each with its tooltip text. */
  static readonly COLUMNS: ReadonlyArray<{ title: string; tooltip: string }> = [
    {
      title: 'Customer',
      tooltip: 'Insight SAP GGP - Great Grand Parent account. Used in local SAP instances.',
    },
    { title: 'Channel', tooltip: 'Vendor Sales Channel / Contract form.' },
    {
      title: 'MS L12M Licensing Revenue',
      tooltip:
        'Revenue against Microsoft licensing in the last 12 months across both Direct EA and SAP-billed Microsoft licensing.',
    },
    { title: 'MS L12M ACR', tooltip: 'Last 12 months MSFT Azure Consumed revenue.' },
    {
      title: 'L12M Invoiced Total',
      tooltip: 'Total Insight invoicing against the customer, inclusive of MSFT Direct Enterprise invoicing',
    },
    { title: 'Account Team', tooltip: 'Insight RepOwn, Teamed Reps, CSD, and CSM Employees.' },
  ];

  /** Index of each cell within a row (and of each header cell). */
  static readonly CELL = {
    customer: 0,
    channel: 1,
    licensingRevenue: 2,
    acr: 3,
    invoicedTotal: 4,
    accountTeam: 5,
  } as const;

  readonly page: Page;

  readonly heading: Locator;
  readonly subtitle: Locator;

  readonly viewSwitcher: Locator;
  readonly myBookViewLink: Locator;
  readonly customerListViewLink: Locator;

  readonly demoModeButton: Locator;
  readonly currencySelect: Locator;
  readonly selectedCurrency: Locator;

  readonly searchInput: Locator;
  readonly teamFilterButton: Locator;
  readonly teamFilterPanel: Locator;
  readonly teamFilterSearch: Locator;
  readonly teamFilterOptions: Locator;

  readonly tableHeader: Locator;
  readonly headerCells: Locator;
  readonly infoIcons: Locator;
  readonly rows: Locator;

  readonly showingLabel: Locator;
  readonly firstPageButton: Locator;
  readonly prevPageButton: Locator;
  readonly nextPageButton: Locator;
  readonly lastPageButton: Locator;
  readonly currentPageButton: Locator;

  /** App-wide first-run "Welcome to AI Coach" personalisation modal. */
  readonly welcomeDialogHeading: Locator;

  constructor(page: Page) {
    this.page = page;
    const main = page.locator('main');
    this.welcomeDialogHeading = page.getByRole('heading', { name: 'Welcome to AI Coach', exact: true });

    this.heading = page.getByRole('heading', { level: 1, name: CustomerListPage.TITLE, exact: true });
    this.subtitle = main.getByText(CustomerListPage.SUBTITLE, { exact: true });

    this.viewSwitcher = page.getByRole('navigation', { name: 'Customer Value Portal view' });
    this.myBookViewLink = this.viewSwitcher.getByRole('link', { name: CustomerListPage.MY_BOOK_LABEL, exact: true });
    this.customerListViewLink = this.viewSwitcher.getByRole('link', {
      name: CustomerListPage.CUSTOMER_LIST_LABEL,
      exact: true,
    });

    this.demoModeButton = main.getByRole('button', { name: CustomerListPage.DEMO_MODE_LABEL, exact: true });
    this.currencySelect = main.getByRole('combobox', { name: 'Display currency' });
    this.selectedCurrency = this.currencySelect.locator('option:checked');

    this.searchInput = main.getByPlaceholder(CustomerListPage.SEARCH_PLACEHOLDER, { exact: true });
    this.teamFilterButton = main.getByRole('button', { name: CustomerListPage.TEAM_FILTER_PLACEHOLDER });
    // The dropdown panel is the toggle's sibling inside the same wrapper.
    const teamFilter = this.teamFilterButton.locator('xpath=..');
    this.teamFilterSearch = teamFilter.getByPlaceholder(CustomerListPage.TEAM_FILTER_SEARCH_PLACEHOLDER, {
      exact: true,
    });
    // A `has:` locator must be relative to the filtered element, hence the
    // page-level getByPlaceholder() rather than this.teamFilterSearch.
    this.teamFilterPanel = teamFilter.locator(':scope > div').filter({
      has: page.getByPlaceholder(CustomerListPage.TEAM_FILTER_SEARCH_PLACEHOLDER, { exact: true }),
    });
    this.teamFilterOptions = this.teamFilterPanel.getByRole('button');

    // The header row is the innermost element carrying every column label;
    // the rows are its siblings. Only real rows are clickable (cursor-pointer),
    // which is what separates them from the loading placeholders.
    this.tableHeader = main
      .locator('div')
      .filter({ has: page.getByText('MS L12M Licensing Revenue', { exact: true }) })
      .filter({ has: page.getByText('Account Team', { exact: true }) })
      .last();
    this.headerCells = this.tableHeader.locator(':scope > div');
    this.infoIcons = this.tableHeader.getByRole('button', { name: 'More information' });
    this.rows = this.tableHeader.locator('xpath=..').locator(':scope > div.cursor-pointer');

    this.showingLabel = main.getByText(/^Showing\s+\d+\s+of\s+\d+\s+customers?$/);
    this.firstPageButton = main.getByRole('button', { name: 'First page' });
    this.prevPageButton = main.getByRole('button', { name: 'Previous page' });
    this.nextPageButton = main.getByRole('button', { name: 'Next page' });
    this.lastPageButton = main.getByRole('button', { name: 'Last page' });
    this.currentPageButton = main.locator('button[aria-current="page"]');
  }

  // ---------------------------------------------------------------------------
  // Navigation and setup
  // ---------------------------------------------------------------------------

  /** Navigate straight to the Customer List view. */
  async goto(): Promise<void> {
    await this.page.goto(CUSTOMER_LIST_VIEW_PATH, { waitUntil: 'domcontentloaded' });
  }

  /** True when the browser is currently on the Customer List path. */
  isOnCustomerListPath(): boolean {
    try {
      return new URL(this.page.url()).pathname.replace(/\/$/, '') === CUSTOMER_LIST_VIEW_PATH;
    } catch {
      return false; // about:blank etc.
    }
  }

  /**
   * Dismiss the "Welcome to AI Coach" modal automatically whenever it shows up
   * (it can appear several seconds after load and intercepts clicks).
   *
   * MUST be undone with stopAutoDismissWelcomeDialog() at the end of each test:
   * the page is shared by the whole run, and sales-coach.spec.ts asserts this
   * very modal is VISIBLE — a lingering handler would close it mid-assertion.
   */
  async autoDismissWelcomeDialog(): Promise<void> {
    if (welcomeHandlers.has(this.page)) return;
    const page = this.page;
    await page.addLocatorHandler(this.welcomeDialogHeading, async () => {
      const skip = page.getByRole('button', { name: 'Skip for now' });
      if (await skip.isVisible().catch(() => false)) {
        await skip.click();
      } else {
        await page.getByRole('button', { name: 'Close modal' }).click();
      }
    });
    welcomeHandlers.set(page, this.welcomeDialogHeading);
  }

  /** Remove the handler added by autoDismissWelcomeDialog(). Safe to call twice. */
  async stopAutoDismissWelcomeDialog(): Promise<void> {
    const locator = welcomeHandlers.get(this.page);
    if (!locator) return;
    welcomeHandlers.delete(this.page);
    if (!this.page.isClosed()) await this.page.removeLocatorHandler(locator);
  }

  /**
   * Wait until the view is interactive. The "Showing X of Y" label only renders
   * once the list endpoint has answered (it reads "Showing 0 of 0" with Demo
   * Mode off), so it doubles as the "hydrated" signal: reading the Demo Mode
   * toggle before that can report its server-rendered (inactive) class while
   * the stored state is on, and clicking on that misread turns Demo Mode OFF.
   */
  async waitUntilReady(): Promise<void> {
    await this.autoDismissWelcomeDialog();
    await expect(this.heading).toBeVisible({ timeout: 30000 });
    await this.demoModeButton.waitFor({ state: 'visible', timeout: 30000 });
    await expect(this.showingLabel).toBeVisible({ timeout: 60000 });
  }

  /**
   * Select "Customer List" in the view switcher, clicking only when it is not
   * already the current view.
   */
  async selectCustomerListView(): Promise<void> {
    if ((await this.customerListViewLink.getAttribute('aria-current')) !== 'page') {
      await this.customerListViewLink.click();
      await this.page.waitForURL((url) => url.pathname.replace(/\/$/, '') === CUSTOMER_LIST_VIEW_PATH);
    }
    await this.waitUntilReady();
    await expect(this.customerListViewLink).toHaveAttribute('aria-current', 'page');
  }

  /**
   * Make sure the page is the loaded Customer List view, navigating only when it
   * is not already there, so any single test can run on its own (`--grep`).
   */
  async ensureOpen(): Promise<void> {
    if (!this.isOnCustomerListPath()) {
      await this.goto();
    }
    await this.waitUntilReady();
    await this.selectCustomerListView();
  }

  /**
   * Whether Demo Mode is enabled. Active, the button carries the app's
   * "hunger" accent classes (`border-hunger bg-hunger/10 text-hunger`).
   * `hover:` variants are excluded by the whitespace anchoring.
   */
  async isDemoModeOn(): Promise<boolean> {
    const cls = (await this.demoModeButton.getAttribute('class')) ?? '';
    return /(^|\s)(bg-hunger\/10|text-hunger)(\s|$)/.test(cls);
  }

  /**
   * Turn Demo Mode on if it is off; if it is already on, only verify it — a
   * click while it is on would turn it OFF. Returns which of the two happened.
   * Either way it waits for the sample customers to be on screen.
   */
  async ensureDemoModeOn(): Promise<'already-on' | 'enabled'> {
    const onWithin = (timeout: number): Promise<boolean> =>
      expect
        .poll(() => this.isDemoModeOn(), { timeout })
        .toBe(true)
        .then(() => true, () => false);

    // Short grace period: Demo Mode persists across navigation and a late
    // hydration can still be applying the stored state.
    let outcome: 'already-on' | 'enabled' = 'already-on';
    if (!(await onWithin(3000))) {
      await this.demoModeButton.click();
      await expect
        .poll(() => this.isDemoModeOn(), {
          timeout: 15000,
          message: 'Demo Mode did not switch on after clicking the toggle',
        })
        .toBe(true);
      outcome = 'enabled';
    }

    // MEASURED: the sample rows land ~6-8s after Demo Mode is enabled.
    await expect(this.rows.first(), 'Demo Mode is on but no sample customers rendered').toBeVisible({
      timeout: 30000,
    });
    return outcome;
  }

  /**
   * Make sure `code` is the display currency. Changing it REFETCHES the list
   * (rows are swapped for placeholders for a few seconds), so this waits for
   * the rows to come back carrying the new currency symbol.
   */
  async ensureCurrency(code: string, symbol: string): Promise<void> {
    if ((await this.currencySelect.inputValue()) !== code) {
      await this.currencySelect.selectOption(code);
    }
    await expect(this.currencySelect).toHaveValue(code);
    await expect(this.cell(this.rows.first(), 'licensingRevenue')).toContainText(symbol, { timeout: 30000 });
  }

  // ---------------------------------------------------------------------------
  // Table helpers
  // ---------------------------------------------------------------------------

  /** The header cell (column title + info icon) at `index`. */
  headerCell(index: number): Locator {
    return this.headerCells.nth(index);
  }

  /** Hover a column's info icon and return its tooltip (see pages/infoTooltip.ts). */
  async openTooltip(index: number): Promise<Locator> {
    return openInfoTooltip(this.headerCell(index).getByRole('button', { name: 'More information' }));
  }

  /** The row whose customer name is exactly `name`. */
  rowFor(name: string): Locator {
    return this.rows.filter({ has: this.page.getByText(name, { exact: true }) });
  }

  /** A row's cell by column. Money cells are spans, the rest divs. */
  cell(row: Locator, column: keyof typeof CustomerListPage.CELL): Locator {
    return row.locator(':scope > *').nth(CustomerListPage.CELL[column]);
  }

  /** The initial-letter avatar in the customer cell. */
  avatarOf(row: Locator): Locator {
    return this.cell(row, 'customer').locator(':scope > div').first();
  }

  nameOf(row: Locator): Locator {
    return this.cell(row, 'customer').locator('p').first();
  }

  customerIdOf(row: Locator): Locator {
    return this.cell(row, 'customer').locator('p').nth(1);
  }

  channelBadgesOf(row: Locator): Locator {
    return this.cell(row, 'channel').locator('span');
  }

  accountTeamBadgesOf(row: Locator): Locator {
    return this.cell(row, 'accountTeam').locator(':scope > div');
  }

  /** Parse "Showing X of Y customers" into its two numbers. */
  async showing(): Promise<{ shown: number; total: number }> {
    const text = (await this.showingLabel.textContent()) ?? '';
    const m = text.match(/Showing\s+(\d+)\s+of\s+(\d+)/);
    return { shown: Number(m?.[1] ?? NaN), total: Number(m?.[2] ?? NaN) };
  }

  // ---------------------------------------------------------------------------
  // Account team filter
  // ---------------------------------------------------------------------------

  async openTeamFilter(): Promise<void> {
    if (!(await this.teamFilterSearch.isVisible())) {
      await this.teamFilterButton.click();
    }
    await expect(this.teamFilterSearch).toBeVisible();
  }

  /** Closes via the toggle: the panel does NOT close on Escape. */
  async closeTeamFilter(): Promise<void> {
    if (await this.teamFilterSearch.isVisible()) {
      await this.teamFilterButton.click();
    }
    await expect(this.teamFilterSearch).toBeHidden();
  }
}
