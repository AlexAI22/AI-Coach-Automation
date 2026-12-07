import { Page, Locator, expect } from '@playwright/test';
import { CustomerValuePortalPage } from './CustomerValuePortalPage';
import { CUSTOMER_ACCOUNT_PATH, CUSTOMER_LIST_VIEW_PATH } from '../support/routes';

/**
 * Customer account detail page
 * (https://.../customer-value-portal/customer?id=<id>&id_type=SourceGGP).
 *
 * Reached by clicking a customer row on the Customer Value Portal. Layout: a
 * breadcrumb + title header with a currency <select>, four KPI cards, a
 * collapsible "Sales Channel Overview" table, "Insight Account Team" and "Key
 * Customer Contacts" cards, and a tab strip (Opportunities / Expansion Plan /
 * Account Roadmap / Microsoft Deep Dive) whose Opportunities tab lists
 * opportunity cards with a "Coach Me" action.
 */
export class CustomerAccountPage {
  readonly page: Page;

  /**
   * Customer whose account page goto() last opened. Kept so the page object can
   * reopen itself (see selectCurrency) without the caller passing the id again.
   */
  private openedCustomerId = '0009623781';
  // Without id_region the deep link bounces to the portal list.
  private openedRegion: string | undefined;

  readonly root: Locator;
  readonly accountTitle: Locator;
  readonly customersLink: Locator;
  readonly heading: Locator;
  readonly customerId: Locator;
  readonly currencySelect: Locator;

  readonly kpiCards: Locator;

  readonly salesChannelSection: Locator;
  readonly salesChannelToggle: Locator;
  readonly salesChannelTable: Locator;

  readonly teamCards: Locator;
  readonly accountTeamCard: Locator;
  readonly keyContactsCard: Locator;

  readonly tabs: Locator;
  readonly opportunities: Locator;
  readonly opportunityCards: Locator;
  readonly coachMeButtons: Locator;

  // Per-tab panel content.
  readonly expansionPlanList: Locator;
  readonly expansionPlanArea: Locator;
  readonly accountRoadmap: Locator;
  readonly roadmapSections: Locator;
  readonly deepDiveTenant: Locator;

  /** The Account Roadmap accordion section titles, in render order. */
  static readonly ROADMAP_SECTIONS = [
    'Client Context',
    'Insight and Client Relationship',
    'Customer Personas',
    'Technology Landscape',
  ];

  /** The four KPI card titles, in render order. */
  static readonly KPI_TITLES = [
    'Total L12M ACR',
    'Annual Microsoft Licensing Revenue',
    'L12M Booked Insight-Delivered Services Revenue',
    'Renewal Dates',
  ];

  /**
   * Route the app serves the customer account detail page from. Re-exported
   * from support/routes.ts so specs can keep saying CustomerAccountPage.PATH
   * while the portal page object reads the same constant without importing this
   * class back (that would be a cycle).
   */
  static readonly PATH = CUSTOMER_ACCOUNT_PATH;

  /**
   * Where the header's "Customers" breadcrumb (customersLink) points: the
   * Customer List view. It was the bare '/customer-value-portal' until Dec 2026
   * and is now '/customer-value-portal/customers', whether the page was reached
   * from the list or by a deep link.
   */
  static readonly CUSTOMERS_PATH = CUSTOMER_LIST_VIEW_PATH;

  /** The tab strip labels, in render order (staging, Dec 2026). */
  static readonly TAB_NAMES = [
    'Expansion Plan',
    'Opportunities',
    'Account Roadmap',
    'Renewal Management',
    'Microsoft Deep Dive',
    'Microsoft Success Motion',
    'FFA',
    'Submission Tracker',
    'Campaign Announcements',
  ];

  /** Subtitle under every KPI card title. */
  static readonly KPI_SUBTITLE = 'Across all sales channels';

  /** The Sales Channel Overview column headers, in render order. */
  static readonly SALES_CHANNEL_COLUMNS = [
    'Sales Channel',
    'ACR',
    'Licensing Rev',
    'Next Renewal Date',
    'Majority Seat Renewal',
  ];

  /** Tooltip text behind each "More information" icon on the page. */
  static readonly TOOLTIPS = {
    'Total L12M ACR': '12 calendar months. Total metered usage irrespective of Rebate recognition programs.',
    'Annual Microsoft Licensing Revenue':
      'Microsoft Spend by a customer in the trailing 12 calendar months. Contains all non-azure spend across both SAP and Direct EA cost.',
    'L12M Booked Insight-Delivered Services Revenue':
      'Total Invoiced Revenue in the last 12 calendar months for manufacturer Insight and material line of business services.',
    'Renewal Dates':
      'Upcoming renewal dates across all sales channels. Majority seat shows the largest renewal by value.',
    'Sales Channel Overview':
      'Lists out all sales channels for Microsoft with key revenue and renewal metrics. ACR is out of scope for renewals, the renewal value contains the total value up for renewal.',
    ACR: 'Azure Consumed Revenue - total metered usage in the trailing 12 months for the sales channel.',
  } as const;

  /** The explanatory paragraph at the top of the Expansion Plan tab ("3–5" is an EN DASH). */
  static readonly EXPANSION_PLAN_INTRO =
    "Plans are automatically generated based on this account's invoiced spend, open pipeline, and AI-driven upsell signals. Each plan is tailored to the account's profile (e.g. cloud-heavy, device-centric, security-focused) and highlights 3–5 strategic growth actions across Microsoft Copilot, AI, Security, and Device as a Service.";

  static readonly CATALOGUE_MAPPING_TITLE = 'AI catalogue mapping';
  static readonly CATALOGUE_MAPPING_SOURCE = '· matched from Microsoft & Insight offer catalogue';
  static readonly CATALOGUE_MAPPING_DISCLAIMER =
    'Catalogue match generated by AI based on account signals, consumption data, and Microsoft offer eligibility rules. Review before submitting.';

  /** Currency code -> symbol shown in the value cells. */
  static readonly CURRENCY_SYMBOL: Record<string, string> = {
    GBP: '£',
    USD: '$',
    EUR: '€',
  };

  /**
   * The app stopped emitting `data-sentry-component` hooks, so every locator
   * below is anchored on accessible roles/text or on structure. Inner `has:`
   * locators must be page-rooted — they resolve relative to the outer match.
   */
  constructor(page: Page) {
    this.page = page;
    const main = page.locator('main');

    this.root = main;
    // Pairing the breadcrumb with the title keeps this off the portal LIST,
    // which has no "Customers" link — goto()'s bounce check depends on that.
    this.accountTitle = main
      .locator('div')
      .filter({ has: page.getByRole('link', { name: 'Customers' }) })
      .filter({ has: page.getByRole('heading', { level: 1 }) })
      .last();
    this.customersLink = this.accountTitle.getByRole('link', { name: 'Customers' });
    this.heading = this.accountTitle.getByRole('heading', { level: 1 }).first();
    // The id label is "Customer ID:" or "GGP ID:" depending on how the page
    // was reached, so match either.
    this.customerId = this.accountTitle.getByText(/ID:\s*\d+/).first();
    this.currencySelect = main.getByRole('combobox', { name: 'Display currency' });

    this.kpiCards = main
      .locator('p')
      .filter({ hasText: new RegExp(`^(${CustomerAccountPage.KPI_TITLES.join('|')})$`) });

    this.salesChannelToggle = main.getByRole('button', { name: 'Sales Channel Overview' });
    this.salesChannelSection = main
      .locator('div')
      .filter({ has: page.getByRole('button', { name: 'Sales Channel Overview' }) })
      .filter({ has: page.locator('table') })
      .last();
    this.salesChannelTable = this.salesChannelSection.locator('table');

    this.accountTeamCard = main
      .locator('div')
      .filter({ has: page.getByRole('heading', { name: 'Insight Account Team', exact: true }) })
      .filter({ hasText: /Account Owner|Customer Success Manager/ })
      .last();
    this.keyContactsCard = main
      .locator('div')
      .filter({ has: page.getByRole('heading', { name: 'Key Customer Contacts', exact: true }) })
      .last();
    this.teamCards = this.accountTeamCard.or(this.keyContactsCard);

    this.tabs = main
      .locator('div')
      .filter({ has: page.getByRole('button', { name: 'Microsoft Deep Dive', exact: true }) })
      .filter({ has: page.getByRole('button', { name: 'Upload Materials', exact: true }) })
      .last();

    // Only one tab panel renders at a time, so the opportunity and expansion
    // lists are both the panel's first child.
    this.opportunities = this.tabPanel.locator(':scope > div').first();
    this.opportunityCards = this.opportunities.locator(':scope > div');
    this.coachMeButtons = this.opportunities.getByRole('button', { name: 'Coach Me' });

    this.expansionPlanList = this.tabPanel.locator(':scope > div').first();
    this.expansionPlanArea = this.expansionPlanList;

    this.accountRoadmap = main
      .locator('div')
      .filter({ has: page.getByRole('heading', { level: 1, name: 'Account Roadmap', exact: true }) })
      .filter({ has: page.getByRole('button', { name: 'Coach Me' }) })
      .last();
    const sections = CustomerAccountPage.ROADMAP_SECTIONS;
    this.roadmapSections = this.accountRoadmap
      .locator('div')
      .filter({ has: page.getByRole('button', { name: sections[0], exact: true }) })
      .filter({ has: page.getByRole('button', { name: sections[sections.length - 1], exact: true }) })
      .last()
      .locator(':scope > div');

    this.deepDiveTenant = this.tabPanel.getByText(/All tenants/).first();
  }

  /** The active tab's content, which renders as the tab strip's next sibling. */
  private get tabPanel(): Locator {
    return this.tabs.locator('xpath=following-sibling::div[1]');
  }

  /** An Account Roadmap accordion section located by its title. */
  roadmapSection(title: string): Locator {
    return this.roadmapSections.filter({ hasText: title });
  }

  /**
   * Expand an Account Roadmap accordion section and wait until it opens (its
   * height grows well beyond the collapsed header).
   */
  async expandRoadmapSection(title: string): Promise<void> {
    const section = this.roadmapSection(title);
    const collapsed = (await section.boundingBox())?.height ?? 0;
    await section.getByRole('button').first().click();
    // Even a near-empty ("No data available") section grows past its collapsed
    // header height, so assert growth rather than an absolute size.
    await expect
      .poll(async () => (await section.boundingBox())?.height ?? 0, { timeout: 10000 })
      .toBeGreaterThan(collapsed + 20);
  }

  /** Click a tab and wait until it becomes the active tab. */
  async openTab(name: string): Promise<void> {
    await this.tab(name).click();
    await expect
      .poll(async () => this.isTabActive(name), { timeout: 10000 })
      .toBe(true);
  }

  /**
   * Navigate directly to a customer's account page. The app addresses accounts
   * by `id` + `id_type=SourceGGP` (not `ggp_id`). Defaults to the stable demo
   * customer (Inflexion Buyout V Investments LP).
   *
   * THE ROUTE MOVED (Aug 2026): the detail page is served from
   * /customer-value-portal/CUSTOMER, not /account. The old path does not 404 —
   * the app keeps the URL and renders the portal LIST in its place, which
   * carries no AccountTitle, so the only symptom was this heading timing out
   * while the browser looked, by its URL, to be on the right page. The path
   * lives in CustomerAccountPage.PATH so the next rename is one line.
   *
   * Secondary precondition, kept as a guard rather than as a diagnosis: the
   * staging account has no real customers, so every customer this suite uses —
   * Ballyvesey included — exists only in the DEMO MODE sample set, and Demo
   * Mode is not carried by playwright/.auth/user.json (that file holds only the
   * PropelAuth cookies and their localStorage). A deep link therefore also
   * bounces to the list when Demo Mode is off, which the recovery below covers
   * so each spec stays runnable in isolation. It costs nothing when the account
   * page loads normally.
   */
  async goto(id = '0009623781', region?: string, from?: string): Promise<void> {
    const params = new URLSearchParams({ id, id_type: 'SourceGGP' });
    if (region) params.set('id_region', region);
    // `from` only shapes the breadcrumb ("customers" = reached from the list).
    if (from) params.set('from', from);
    const url = `${CustomerAccountPage.PATH}?${params.toString()}`;
    this.openedCustomerId = id;
    this.openedRegion = region;
    const portal = new CustomerValuePortalPage(this.page);
    // ensureCustomersLoaded() is slow (it waits out the list endpoint), so it
    // gets ONE shot rather than one per reload — six of them would outlast the
    // callers' test timeouts.
    let demoModeRecovered = false;

    // The account view also intermittently mounts an empty <main> (hydration/
    // data race), so reload until the header renders. Each attempt waits longer:
    // MEASURED (Nov 2026) the first render after a currency change takes ~20s,
    // and the old fixed wait reloaded mid-fetch so that render never landed.
    // (locator.isVisible() ignores its timeout, so waitFor() is used instead.)
    for (const timeout of [10000, 20000, 30000]) {
      await this.page.goto(url, { waitUntil: 'domcontentloaded' });
      await this.dismissWelcomeDialog();
      await this.heading
        .or(portal.heading)
        .first()
        .waitFor({ state: 'visible', timeout })
        .catch(() => {});
      if (await this.heading.isVisible()) {
        return;
      }

      // The portal's h1 renders only on the list page, so it is the signal that
      // the deep link was bounced rather than merely slow.
      const bounced = await portal.heading.isVisible();
      if (bounced && !demoModeRecovered) {
        demoModeRecovered = true;
        // If the portal list itself will not load, no account page can render,
        // so stop and report that rather than spending more reloads on it.
        const loaded = await portal.ensureCustomersLoaded().then(
          () => true,
          () => false,
        );
        if (!loaded) break;
        continue;
      }

      await this.page.waitForTimeout(1000);
    }

    // Web-first assertion rather than a bare waitFor, so the failure names
    // where the browser actually ended up instead of just the missing heading.
    await expect(
      this.heading,
      `The account page for customer ${id} never rendered; the browser is at ${this.page.url()}. ` +
        'If the portal LIST is on screen at that URL, the app served its fallback: either ' +
        `CustomerAccountPage.PATH (${CustomerAccountPage.PATH}) is stale again, or the list ` +
        'reads "Showing 0 of 0 customers" because Demo Mode is off and the sample customers ' +
        '(this one included) do not exist for the staging account.',
    ).toBeVisible({ timeout: 15000 });
  }

  /** Dismiss the first-run "Welcome to AI Coach" modal if it appears. */
  async dismissWelcomeDialog(): Promise<void> {
    const welcome = this.page.getByRole('heading', { name: 'Welcome to AI Coach', exact: true });
    try {
      await welcome.waitFor({ state: 'visible', timeout: 8000 });
    } catch {
      return;
    }
    const skip = this.page.getByRole('button', { name: 'Skip for now' });
    if (await skip.isVisible().catch(() => false)) {
      await skip.click();
    } else {
      await this.page.getByRole('button', { name: 'Close modal' }).click();
    }
    await welcome.waitFor({ state: 'hidden' });
  }

  /** A KPI card located by its title text. */
  kpiCard(title: string): Locator {
    return this.kpiCards.filter({ hasText: title });
  }

  // ---------------------------------------------------------------------------
  // Header (breadcrumb, avatar, title, entity switcher)
  // ---------------------------------------------------------------------------

  /** Breadcrumb: "Customers" link › current customer name. */
  get breadcrumb(): Locator {
    return this.accountTitle.getByRole('navigation');
  }

  /** The last breadcrumb crumb (the current customer, plain text). */
  get breadcrumbCurrent(): Locator {
    return this.breadcrumb.locator(':scope > span');
  }

  /** The gradient initial-letter avatar left of the title. */
  get avatar(): Locator {
    return this.heading.locator('xpath=../preceding-sibling::div[1]');
  }

  /**
   * The account-level switcher right of the title. Its label starts with the
   * current level badge (GGP / GP / RP / Sold To) followed by the entity name.
   */
  get entitySwitcher(): Locator {
    return this.root.getByRole('button', { name: /^(GGP|GP|RP|Sold To)\s/i });
  }

  /** The switcher's dropdown panel (only rendered while open). */
  get entitySwitcherPanel(): Locator {
    return this.entitySwitcher.locator('xpath=following-sibling::div[1]');
  }

  /** One group per level in the open panel: a level badge, then its entities. */
  get entityGroups(): Locator {
    return this.entitySwitcherPanel.locator(':scope > div > div');
  }

  /** The level label ("GGP", "GP", ...) of an entity group. */
  entityGroupLabel(group: Locator): Locator {
    return group.locator(':scope > div').first();
  }

  /** The entity options (name + id) within a group. */
  entityOptions(group: Locator): Locator {
    return group.getByRole('button');
  }

  /** The currently selected entity: the only option carrying a check mark. */
  get selectedEntity(): Locator {
    return this.entitySwitcherPanel.getByRole('button').filter({ has: this.page.locator('svg') });
  }

  async openEntitySwitcher(): Promise<void> {
    if ((await this.entitySwitcherPanel.count()) === 0) await this.entitySwitcher.click();
    await expect(this.entitySwitcherPanel).toBeVisible();
  }

  async closeEntitySwitcher(): Promise<void> {
    if ((await this.entitySwitcherPanel.count()) > 0) await this.entitySwitcher.click();
    await expect(this.entitySwitcherPanel).toHaveCount(0);
  }

  // ---------------------------------------------------------------------------
  // KPI cards
  // ---------------------------------------------------------------------------

  /** The whole KPI card (border box) whose title is `title`. */
  kpiCardBox(title: string): Locator {
    return this.kpiCard(title).locator(
      'xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " rounded-xl ")][1]',
    );
  }

  /**
   * The value lines of a KPI card: the amount and its trend ("+15.1% MoM"), or
   * for Renewal Dates the "Majority seat: …" and "Next: …" lines.
   */
  kpiValueLines(title: string): Locator {
    return this.kpiCardBox(title).locator(':scope > div').nth(1).locator(':scope > p');
  }

  kpiInfoIcon(title: string): Locator {
    return this.kpiCardBox(title).getByRole('button', { name: 'More information' });
  }

  // ---------------------------------------------------------------------------
  // Sales Channel Overview
  // ---------------------------------------------------------------------------

  /**
   * The collapsible body under the Sales Channel Overview toggle. Collapsing
   * animates it to 0 height (grid-rows-[0fr]) but leaves the table in the DOM,
   * so Playwright still calls the table "visible" — assert on this height.
   */
  get salesChannelBody(): Locator {
    return this.salesChannelToggle.locator('xpath=following-sibling::div[1]');
  }

  get salesChannelInfoIcon(): Locator {
    return this.salesChannelToggle.getByRole('button', { name: 'More information' });
  }

  get salesChannelHeaders(): Locator {
    return this.salesChannelTable.locator('thead th');
  }

  get salesChannelRows(): Locator {
    return this.salesChannelTable.locator('tbody tr');
  }

  get acrColumnInfoIcon(): Locator {
    return this.salesChannelHeaders.nth(1).getByRole('button', { name: 'More information' });
  }

  async salesChannelBodyHeight(): Promise<number> {
    return (await this.salesChannelBody.boundingBox())?.height ?? 0;
  }

  // ---------------------------------------------------------------------------
  // Insight Account Team / Key Customer Contacts
  // ---------------------------------------------------------------------------

  /** One tile per team member: initials avatar, name, role. */
  get accountTeamMembers(): Locator {
    return this.accountTeamCard.locator(':scope > div').nth(1).locator(':scope > div');
  }

  memberAvatar(member: Locator): Locator {
    return member.locator(':scope > div').first();
  }

  memberName(member: Locator): Locator {
    return member.locator('p').first();
  }

  memberRole(member: Locator): Locator {
    return member.locator('p').nth(1);
  }

  /** The clickable Key Customer Contacts header (heading + chevron). */
  get keyContactsHeader(): Locator {
    return this.root.getByRole('heading', { name: 'Key Customer Contacts', exact: true }).locator('xpath=..');
  }

  /** The Key Customer Contacts content: only rendered while the card is expanded. */
  get keyContactsContent(): Locator {
    return this.keyContactsHeader.locator('xpath=following-sibling::div[1]');
  }

  // ---------------------------------------------------------------------------
  // Tab strip and Expansion Plan cards
  // ---------------------------------------------------------------------------

  /** The tab buttons only (the strip also holds "Upload Materials"). */
  get tabButtons(): Locator {
    return this.tabs.locator(':scope > div').first().getByRole('button');
  }

  planTitle(card: Locator): Locator {
    return card.getByRole('heading', { level: 3 });
  }

  planAiBadge(card: Locator): Locator {
    return card.getByTitle('AI-suggested', { exact: true });
  }

  planLastUpdated(card: Locator): Locator {
    return card.getByText(/^Last updated:/);
  }

  /** The plan description: the card's first paragraph. */
  planDescription(card: Locator): Locator {
    return card.locator('p').first();
  }

  /** The card-level "Send to Salesforce as a Lead" (the mapping panel has its own). */
  planSendToSalesforce(card: Locator): Locator {
    return card.getByRole('button', { name: 'Send to Salesforce as a Lead', exact: true }).first();
  }

  planCoachMe(card: Locator): Locator {
    return card.getByRole('button', { name: 'Coach Me', exact: true });
  }

  /** Reads "Show AI catalogue mapping" collapsed and "Hide …" expanded. */
  planMappingToggle(card: Locator): Locator {
    return card.getByRole('button', { name: /^(Show|Hide) AI catalogue mapping$/ });
  }

  /** The offers matched in an expanded catalogue mapping, one <h4> each. */
  planMappedOffers(card: Locator): Locator {
    return card.locator('h4');
  }

  // ---------------------------------------------------------------------------
  // Reaching the page from the Customer List
  // ---------------------------------------------------------------------------

  /** True when this customer's account page is already on screen. */
  async isOpenFor(id: string): Promise<boolean> {
    try {
      const url = new URL(this.page.url());
      if (url.pathname !== CustomerAccountPage.PATH || url.searchParams.get('id') !== id) return false;
    } catch {
      return false; // about:blank etc.
    }
    return this.heading.isVisible();
  }

  /**
   * After clicking a customer on the list, wait for the account view to mount.
   * It intermittently mounts an empty <main> (see goto()), so reload up to
   * twice — the URL already carries everything the page needs.
   */
  async waitUntilLoaded(name: string): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const mounted = await this.heading
        .waitFor({ state: 'visible', timeout: 30000 })
        .then(() => true, () => false);
      if (mounted) break;
      await this.page.reload({ waitUntil: 'domcontentloaded' });
    }
    await expect(this.heading).toHaveText(name, { timeout: 30000 });
  }

  /**
   * A tab button located by its label.
   *
   * `exact` matters: accessible-name matching is substring-based by default, and
   * the strip now carries both "Opportunities" and "Opportunities (new)", so a
   * loose match on "Opportunities" resolves to two elements and fails strict mode.
   */
  tab(name: string): Locator {
    return this.tabs.getByRole('button', { name, exact: true });
  }

  /**
   * A card on the FFA tab, located by its h3 title. The card is the bordered
   * rounded-xl wrapper (step number + title + description + Coach Me button).
   */
  ffaCard(title: string): Locator {
    return this.tabPanel
      .locator('div.rounded-xl')
      .filter({ has: this.page.getByRole('heading', { level: 3, name: title, exact: true }) });
  }

  /** An opportunity card on the Opportunities tab, located by its title. */
  opportunityCard(title: string): Locator {
    return this.opportunityCards.filter({ hasText: title });
  }

  /**
   * The expansion plan cards. The list renders an intro block followed by the
   * card wrapper, so the cards are the children of that LAST wrapper — matching
   * every grandchild would also pick up the intro block's own children.
   *
   * The wrapper is identified by containing Coach Me buttons: the Salesforce
   * connect block is also a direct child div and, while the plans are still
   * loading, it is the LAST one — so `.last()` alone matched it as "2 cards".
   */
  get expansionPlanCards(): Locator {
    return this.expansionPlanList
      .locator(':scope > div')
      .filter({ has: this.page.getByRole('button', { name: 'Coach Me' }) })
      .last()
      .locator(':scope > div');
  }

  /** The explanatory paragraph at the top of the Expansion Plan tab. */
  get expansionPlanIntro(): Locator {
    return this.expansionPlanList.locator(':scope > p').first();
  }

  /**
   * Salesforce connect/disconnect button above the expansion plans. Its label
   * depends on the account's connection state ("Connect to Salesforce" or
   * "Disconnect Salesforce"), so either is accepted.
   */
  get salesforceConnectionButton(): Locator {
    return this.expansionPlanList.getByRole('button', { name: /^(Connect to|Disconnect) Salesforce$/ });
  }

  /** Salesforce connection status pill ("Salesforce connected" / "Salesforce not connected"). */
  get salesforceStatus(): Locator {
    return this.expansionPlanList.getByRole('status');
  }

  /** Opens the Expansion Plan tab and waits for the (async) plan list. */
  async openExpansionPlanTab(): Promise<void> {
    await this.openTab('Expansion Plan');
    await this.expansionPlanList.waitFor({ state: 'visible', timeout: 60000 });
    // The plans are AI-generated and stream in after the list shell. 30s was
    // not enough on staging (nightly, Dec 2026: the first card had not appeared
    // after 30s, then rendered on the retry), so the first card gets the same
    // 60s budget as the list. Waiting on the response that delivers the plans
    // would be exact, but that endpoint has not been identified yet.
    await this.expansionPlanCards.first().waitFor({ state: 'visible', timeout: 60000 });
    // The cards stream in one by one and count() does not retry, so callers
    // would otherwise read a half-rendered list.
    let previous = -1;
    await expect
      .poll(
        async () => {
          const current = await this.expansionPlanCards.count();
          const settled = current > 0 && current === previous;
          previous = current;
          return settled;
        },
        { timeout: 60000, intervals: [1500] },
      )
      .toBe(true);
  }

  /** Opens the Expansion Coach modal for the nth expansion plan (0-based). */
  async openExpansionCoachMe(index: number): Promise<void> {
    await this.expansionPlanCards.nth(index).getByRole('button', { name: 'Coach Me' }).click();
  }

  /** The Expansion Plan card whose heading is exactly `title`. */
  expansionPlanCard(title: string): Locator {
    return this.expansionPlanCards.filter({
      has: this.page.getByRole('heading', { name: title, exact: true }),
    });
  }

  /**
   * "Upload Materials" action. It lives in the TAB STRIP header (alongside the
   * tab buttons), not inside any tab panel — it used to be asserted inside
   * AccountRoadmap, which stopped matching when the app moved it out.
   */
  get uploadMaterialsButton(): Locator {
    return this.tabs.getByRole('button', { name: 'Upload Materials' });
  }

  /** The single Coach Me button at the foot of the Account Roadmap tab. */
  get accountRoadmapCoachMeButton(): Locator {
    return this.accountRoadmap.getByRole('button', { name: 'Coach Me' });
  }

  /** Opens the Account Roadmap tab and waits for its content. */
  async openAccountRoadmapTab(): Promise<void> {
    await this.openTab('Account Roadmap');
    await this.accountRoadmap.waitFor({ state: 'visible', timeout: 60000 });
    await this.accountRoadmapCoachMeButton.waitFor({ state: 'visible', timeout: 30000 });
  }

  /** Opens the "Account Roadmap Coach" modal. */
  async openRoadmapCoachMe(): Promise<void> {
    await this.accountRoadmapCoachMeButton.click();
  }

  /**
   * Opens the AI Coach modal for an opportunity via its "Coach Me" button.
   * Assert on the modal with CoachMeModalPage afterwards.
   */
  async openCoachMe(opportunityTitle: string): Promise<void> {
    await this.opportunityCard(opportunityTitle).getByRole('button', { name: 'Coach Me' }).click();
  }

  /** Whether the given tab button is the active one (rose underline accent). */
  async isTabActive(name: string): Promise<boolean> {
    const cls = (await this.tab(name).getAttribute('class')) ?? '';
    return /border-rose-600/.test(cls);
  }

  /**
   * Select a display currency by its code (GBP/USD/EUR) and wait for the page
   * to come back.
   *
   * MEASURED against staging: picking a currency UNMOUNTS THE WHOLE ACCOUNT
   * VIEW. For a second or two there is no AccountPage, no AccountTitle, no KPI
   * card and an empty <main>; it then remounts with the new currency applied.
   * That remount is the same intermittent hydration/data race goto() already
   * reloads through, so when it does not come back on its own this reopens the
   * page and re-picks the currency.
   *
   * Without this, a caller asserting on the header straight after selecting
   * fails with "element(s) not found" on a locator that is merely mid-remount —
   * which is exactly how the account-currency test failed.
   */
  async selectCurrency(code: string): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
      // selectOption can itself lose the element to a remount already in
      // flight; that is a retry, not a failure.
      const picked = await this.currencySelect
        .selectOption(code)
        .then(() => true, () => false);

      if (picked) {
        const remounted = await this.currencySelect
          .waitFor({ state: 'visible', timeout: 30000 })
          .then(() => true, () => false);
        if (remounted) return;
      }

      // The remount landed empty — reload and pick again. The selection is not
      // assumed to survive the reload, which is why the loop re-selects.
      await this.goto(this.openedCustomerId, this.openedRegion);
    }

    await expect(
      this.currencySelect,
      `The account view never remounted after selecting ${code}; the browser is at ${this.page.url()}. ` +
        'Selecting a currency unmounts and re-renders the whole account page, so this means the ' +
        're-render came back empty three times in a row.',
    ).toBeVisible({ timeout: 20000 });
  }
}
