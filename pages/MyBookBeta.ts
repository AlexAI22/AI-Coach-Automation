import { Page, Locator, expect } from '@playwright/test';
import { MY_BOOK_PATH } from '../support/routes';

/**
 * The welcome-modal handler registered on each page, so it is added once and
 * can be removed again (see autoDismissWelcomeDialog()).
 */
const welcomeHandlers = new WeakMap<Page, Locator>();

/**
 * Customer Value Portal → My Book (Beta) (https://.../customer-value-portal/book).
 *
 * Page header layout (left → right):
 *   - <h1> "My Book (Beta)"
 *   - subtitle "<user email> · <team>, <region> · <N> GGPs in your book"
 *     (the GGP count is a bold <span>)
 *   - note "All data displayed at GGP-level"
 *   - view switcher <nav aria-label="Customer Value Portal view"> with the links
 *     "My Book (Beta)" (/customer-value-portal/book) and "Customer List"
 *     (/customer-value-portal/customers); the active one has aria-current="page"
 *   - "Display currency" <select>
 *   - "Demo Mode" toggle button
 *   - "Customize book" button + hint "Add or remove accounts from your view"
 *
 * Below the header: My Book Summary tiles, the Accounts / Inbox / Dismissed
 * Alerts / Campaign Announcements tabs and the "Accounts by priority" table
 * (not modelled yet).
 *
 * Locators are anchored on roles, accessible names and text, like the rest of
 * the page objects in this suite. Everything header-level is scoped to the
 * <header> that holds the "My Book (Beta)" <h1>, so the app's top navigation
 * bar can never satisfy one of them.
 */
export class MyBookBetaPage {
  static readonly TITLE = 'My Book (Beta)';
  static readonly CUSTOMER_LIST_LABEL = 'Customer List';
  static readonly GGP_LEVEL_NOTE = 'All data displayed at GGP-level';
  static readonly CUSTOMIZE_BOOK_LABEL = 'Customize book';
  static readonly CUSTOMIZE_BOOK_HINT = 'Add or remove accounts from your view';
  static readonly DEMO_MODE_LABEL = 'Demo Mode';
  /** The subtitle separator: a MIDDLE DOT (U+00B7), not a bullet or a period. */
  static readonly SEPARATOR = '·';
  /** "5 GGPs in your book"; a singular "1 GGP in your book" is accepted too. */
  static readonly GGP_COUNT_PATTERN = /^(\d+) GGPs? in your book$/;

  readonly page: Page;

  readonly header: Locator;
  readonly heading: Locator;
  readonly subtitle: Locator;
  readonly ggpCount: Locator;
  readonly dataLevelNote: Locator;

  readonly viewSwitcher: Locator;
  readonly myBookViewLink: Locator;
  readonly customerListViewLink: Locator;

  readonly currencySelect: Locator;
  readonly selectedCurrency: Locator;
  readonly demoModeButton: Locator;
  readonly customizeBookButton: Locator;
  readonly customizeBookHint: Locator;

  /** App-wide first-run "Welcome to AI Coach" personalisation modal. */
  readonly welcomeDialogHeading: Locator;

  constructor(page: Page) {
    this.page = page;
    this.welcomeDialogHeading = page.getByRole('heading', { name: 'Welcome to AI Coach', exact: true });

    this.heading = page.getByRole('heading', { level: 1, name: MyBookBetaPage.TITLE, exact: true });
    this.header = page.locator('header').filter({ has: this.heading });

    // The subtitle is the only header paragraph carrying the GGP count.
    this.subtitle = this.header.locator('p').filter({ hasText: /GGPs? in your book/ });
    this.ggpCount = this.subtitle.locator('span');
    this.dataLevelNote = this.header.getByText(MyBookBetaPage.GGP_LEVEL_NOTE, { exact: true });

    this.viewSwitcher = page.getByRole('navigation', { name: 'Customer Value Portal view' });
    this.myBookViewLink = this.viewSwitcher.getByRole('link', { name: MyBookBetaPage.TITLE, exact: true });
    this.customerListViewLink = this.viewSwitcher.getByRole('link', {
      name: MyBookBetaPage.CUSTOMER_LIST_LABEL,
      exact: true,
    });

    this.currencySelect = this.header.getByRole('combobox', { name: 'Display currency' });
    this.selectedCurrency = this.currencySelect.locator('option:checked');
    this.demoModeButton = this.header.getByRole('button', { name: MyBookBetaPage.DEMO_MODE_LABEL, exact: true });
    this.customizeBookButton = this.header.getByRole('button', {
      name: MyBookBetaPage.CUSTOMIZE_BOOK_LABEL,
      exact: true,
    });
    this.customizeBookHint = this.header.getByText(MyBookBetaPage.CUSTOMIZE_BOOK_HINT, { exact: true });
  }

  /** Navigate straight to the My Book (Beta) view. */
  async goto(): Promise<void> {
    await this.page.goto(MY_BOOK_PATH, { waitUntil: 'domcontentloaded' });
  }

  /** True when the browser is currently on the My Book (Beta) path. */
  isOnMyBookPath(): boolean {
    try {
      return new URL(this.page.url()).pathname.replace(/\/$/, '') === MY_BOOK_PATH;
    } catch {
      return false; // about:blank etc.
    }
  }

  /**
   * Dismiss the "Welcome to AI Coach" modal automatically whenever it shows up.
   *
   * MEASURED on this page (Dec 2026): the modal appears anywhere from ~2s to
   * ~16s after navigation — sometimes only once the accounts table has loaded —
   * so the fixed 8s wait the other page objects use can miss it, and the modal
   * then intercepts the next click. A locator handler runs before every action
   * and auto-waiting assertion instead, whenever the modal is visible.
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
   * Wait until the header is interactive: the title, the Demo Mode toggle and
   * the GGP count. (The welcome modal is handled by autoDismissWelcomeDialog().)
   *
   * goto() only waits for domcontentloaded, and on the customer list the Demo
   * Mode toggle was MEASURED to report its server-rendered (inactive) class
   * mid-hydration while the real state was on — clicking on that misread turns
   * Demo Mode OFF. The GGP count comes from the book data, so it having
   * rendered is used as the "hydrated" signal here.
   */
  async waitUntilReady(): Promise<void> {
    await this.autoDismissWelcomeDialog();
    await expect(this.heading).toBeVisible({ timeout: 30000 });
    await this.demoModeButton.waitFor({ state: 'visible', timeout: 30000 });
    await expect(this.ggpCount).toHaveText(MyBookBetaPage.GGP_COUNT_PATTERN, { timeout: 30000 });
  }

  /**
   * Make sure the page is the loaded My Book (Beta) view, navigating only when
   * it is not already there. Lets a single test run on its own (`--grep`)
   * without depending on an earlier test having opened the page.
   */
  async ensureOpen(): Promise<void> {
    if (!this.isOnMyBookPath()) {
      await this.goto();
    }
    await this.waitUntilReady();
    await this.selectMyBookView();
  }

  /**
   * Select "My Book (Beta)" in the view switcher. Navigating to MY_BOOK_PATH
   * already selects it, so this only clicks when it is not the current view.
   */
  async selectMyBookView(): Promise<void> {
    if ((await this.myBookViewLink.getAttribute('aria-current')) !== 'page') {
      await this.myBookViewLink.click();
      await this.page.waitForURL((url) => url.pathname.replace(/\/$/, '') === MY_BOOK_PATH);
      await this.waitUntilReady();
    }
    await expect(this.myBookViewLink).toHaveAttribute('aria-current', 'page');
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
   * Turn Demo Mode on if it is off; if it is already on, only verify it.
   * Returns which of the two happened so the test can report it.
   *
   * Before clicking, it gives the toggle a short grace period to flip to "on"
   * by itself: Demo Mode persists across navigation, and a late hydration can
   * still be applying the stored state (see waitUntilReady()).
   */
  async ensureDemoModeOn(): Promise<'already-on' | 'enabled'> {
    const onWithin = (timeout: number): Promise<boolean> =>
      expect
        .poll(() => this.isDemoModeOn(), { timeout })
        .toBe(true)
        .then(() => true, () => false);

    if (await onWithin(3000)) {
      return 'already-on';
    }

    await this.demoModeButton.click();
    await expect
      .poll(() => this.isDemoModeOn(), {
        timeout: 15000,
        message: 'Demo Mode did not switch on after clicking the toggle',
      })
      .toBe(true);
    // Enabling Demo Mode swaps the book's data set; wait for it to land again.
    await expect(this.ggpCount).toHaveText(MyBookBetaPage.GGP_COUNT_PATTERN, { timeout: 30000 });
    return 'enabled';
  }

  /**
   * The subtitle split on its "·" separators, each part trimmed:
   * [email, "<team>, <region>", "<N> GGPs in your book"].
   */
  async subtitleParts(): Promise<string[]> {
    const text = (await this.subtitle.textContent()) ?? '';
    return text.split(MyBookBetaPage.SEPARATOR).map((part) => part.replace(/\s+/g, ' ').trim());
  }

  /** The number from "<N> GGPs in your book" (NaN if it does not parse). */
  async ggpCountValue(): Promise<number> {
    const text = ((await this.ggpCount.textContent()) ?? '').trim();
    return Number(text.match(MyBookBetaPage.GGP_COUNT_PATTERN)?.[1] ?? NaN);
  }
}
