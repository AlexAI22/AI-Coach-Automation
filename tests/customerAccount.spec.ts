import { test, expect } from './support/fixtures';
import type { Locator, Page } from '@playwright/test';
import { CustomerListPage } from '../pages/CustomerListPage';
import { CustomerAccountPage } from '../pages/CustomerAccountPage';
import { expectInfoTooltip } from '../pages/infoTooltip';
import { watchHttpErrors } from './support/httpErrors';
import { KNOWN_ISSUES, expectKnownIssueStillPresent } from './support/knownIssues';
import { hasCredentials } from '../support/credentials';
import { CUSTOMER_LIST_VIEW_PATH } from '../support/routes';

/**
 * Customer account page for Inflexion Buyout V Investments LP, reached the way
 * a user reaches it: Customer List → Demo Mode on → click the customer's row
 * (https://.../customer-value-portal/customer?id=0009623781&id_type=SourceGGP
 * &id_region=EMEA&from=customers).
 *
 * Test cases are documented in features/customerAccount.feature; each test
 * carries its case ID as a tag, e.g. `npx playwright test customerAccount --grep @TC-CA-05`.
 *
 * Every test calls openAccount(), which reuses the page when it is already on
 * screen and otherwise goes through the Customer List, so tests run in order
 * without reloading and each one can also run on its own.
 *
 * READ-ONLY. Never clicked: "Coach Me" (starts an AI session), "Send to
 * Salesforce as a Lead", "Connect to Salesforce", "Upload Materials", and the
 * other entities in the entity switcher. Sections that are expanded or
 * collapsed are always put back the way they were.
 */

const SKIP_REASON =
  'Credentials must be set (AICoach_MICROSOFT_EMAIL/AICoach_MICROSOFT_PASSWORD or EMAIL/PASSWORD)';

/** The currency every amount below is expressed in. */
const CURRENCY = { code: 'GBP', symbol: '£', label: 'GBP (£)' };

/**
 * What the page shows for this customer with Demo Mode on, in GBP — a SNAPSHOT
 * of staging on 4 Dec 2026.
 *
 * Amounts, trends (MoM/YoY) and renewal dates are time-dependent: "Next: Dec
 * 2026" moves on once that renewal passes, and the trends move monthly. When
 * one of those is the only mismatch, refresh the snapshot rather than raising
 * a bug. The format checks (TC-CA-05) keep their value either way.
 */
const ACCOUNT = {
  name: 'Inflexion Buyout V Investments LP',
  id: '0009623781',
  region: 'EMEA',
  idLabel: 'GGP ID: 0009623781',
  kpis: [
    { title: 'Total L12M ACR', lines: ['£269K', '+15.1% MoM'] },
    { title: 'Annual Microsoft Licensing Revenue', lines: ['£2.1M', '+370.6% YoY'] },
    { title: 'L12M Booked Insight-Delivered Services Revenue', lines: ['£11K'] },
    { title: 'Renewal Dates', lines: ['Majority seat: Mar 2030 (£1.3M)', 'Next: Dec 2026 (£79)'] },
  ],
  salesChannels: [
    ['Microsoft CSP', '£370K', '£781K', 'Dec 2026 (£79)', 'Mar 2027 (£532K)'],
    ['Microsoft Enterprise Agreement - Direct', '£0', '£1.3M', 'Mar 2030 (£1.3M)', 'Mar 2030 (£1.3M)'],
  ],
  team: [
    { initials: 'DF', name: 'David Fitzgerald', role: 'Account Owner' },
    { initials: 'RT', name: 'Rebecca Taylor', role: 'Customer Success Manager' },
    { initials: 'JP', name: 'Joanne Pook', role: 'Customer Success Manager' },
  ],
  /** Entity switcher groups, top to bottom: [name, id] per entity. */
  entities: [
    { level: 'GGP', entries: [['Inflexion Buyout V Investments LP', '0009623781']] },
    { level: 'GP', entries: [['Inflexion Buyout V Investments LP', '0009623782']] },
    { level: 'RP', entries: [['Inflexion Buyout V Investments LP', '0009623783']] },
    {
      level: 'Sold To',
      entries: [
        ['XEIAD Ltd', '0010103593'],
        ['BRITISH ENGINEERING SERVICES', '0010070003'],
        ['British Engineering Services Asset', '0010106787'],
      ],
    },
  ],
};

/** Escape a literal string for use inside a RegExp. */
const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const SYM = escapeRegExp(CURRENCY.symbol);
/** "£269K", "£2.1M", "£0", "£79". */
const MONEY = new RegExp(`^${SYM}\\d+(\\.\\d)?[KMB]?$`);
/** "+15.1% MoM", "-3.0% YoY". */
const TREND = /^[+-]\d+(\.\d+)?% (MoM|YoY)$/;
/** "Dec 2026 (£79)". */
const RENEWAL = new RegExp(`^[A-Z][a-z]{2} \\d{4} \\(${SYM}\\d+(\\.\\d)?[KMB]?\\)$`);

test.describe(`Customer account page: ${ACCOUNT.name} (reused session)`, () => {
  // In order (one worker), but NOT serial: one failing check should not skip
  // the rest of the page's checks.
  test.describe.configure({ mode: 'default' });

  let list: CustomerListPage;
  let account: CustomerAccountPage;

  /** Customer List → Demo Mode → GBP → click the customer (unless already open). */
  async function openAccount(page: Page): Promise<void> {
    if (await account.isOpenFor(ACCOUNT.id)) return;
    await list.ensureOpen();
    await list.ensureDemoModeOn();
    await list.ensureCurrency(CURRENCY.code, CURRENCY.symbol);
    await list.rowFor(ACCOUNT.name).click();
    await page.waitForURL((u) => u.pathname === CustomerAccountPage.PATH, { timeout: 30000 });
    await account.waitUntilLoaded(ACCOUNT.name);
  }

  test.beforeEach(async ({ page }) => {
    test.skip(!hasCredentials(), SKIP_REASON);
    list = new CustomerListPage(page);
    account = new CustomerAccountPage(page);
    // The list's handler is page-wide, so it covers the account page too.
    await list.autoDismissWelcomeDialog();
  });

  // The window is shared by the whole run; sales-coach.spec.ts needs the
  // welcome modal to stay open, so never leave the auto-dismiss handler behind.
  test.afterEach(async () => {
    await list?.stopAutoDismissWelcomeDialog();
  });

  test(
    'should open the account page from the Customer List',
    { tag: '@TC-CA-01' },
    async ({ page }) => {
      const httpErrors = watchHttpErrors(page);

      // Always the full user path here, even if the page is already open.
      await list.goto();
      await list.ensureOpen();
      await list.ensureDemoModeOn();
      await list.ensureCurrency(CURRENCY.code, CURRENCY.symbol);
      await list.rowFor(ACCOUNT.name).click();

      await page.waitForURL((u) => u.pathname === CustomerAccountPage.PATH, { timeout: 30000 });
      const url = new URL(page.url());
      expect(url.searchParams.get('id')).toBe(ACCOUNT.id);
      expect(url.searchParams.get('id_type')).toBe('SourceGGP');
      expect(url.searchParams.get('id_region')).toBe(ACCOUNT.region);
      expect(url.searchParams.get('from')).toBe('customers');

      await account.waitUntilLoaded(ACCOUNT.name);
      expect(httpErrors, `Unexpected HTTP errors: ${JSON.stringify(httpErrors, null, 2)}`).toEqual([]);
    },
  );

  test(
    'should show the breadcrumb, avatar, customer name and GGP ID',
    { tag: '@TC-CA-02' },
    async ({ page }) => {
      await openAccount(page);

      await expect(account.breadcrumb).toBeVisible();
      await expect(account.customersLink).toHaveText('Customers');
      // Reached from the Customer List, the breadcrumb leads back to it.
      await expect(account.customersLink).toHaveAttribute('href', CUSTOMER_LIST_VIEW_PATH);
      await expect(account.breadcrumbCurrent).toHaveText(ACCOUNT.name);

      await expect(account.avatar).toHaveText(ACCOUNT.name.charAt(0));
      await expect(account.heading).toHaveText(ACCOUNT.name);
      await expect(account.customerId).toHaveText(ACCOUNT.idLabel);
    },
  );

  test(
    'should show the entity switcher and the currency selector',
    { tag: '@TC-CA-03' },
    async ({ page }) => {
      await openAccount(page);

      await expect(account.entitySwitcher).toBeVisible();
      await expect(account.entitySwitcher).toHaveText(`GGP${ACCOUNT.name}`);

      await expect(account.currencySelect).toBeVisible();
      await expect(account.currencySelect.locator('option')).toHaveText(CustomerListPage.CURRENCY_OPTIONS);
      // The account page follows the currency picked on the list.
      await expect(account.currencySelect).toHaveValue(CURRENCY.code);
      await expect(account.currencySelect.locator('option:checked')).toHaveText(CURRENCY.label);
    },
  );

  test(
    'should list the account hierarchy in the entity switcher',
    { tag: '@TC-CA-04' },
    async ({ page }) => {
      await openAccount(page);

      await account.openEntitySwitcher();
      try {
        await expect(account.entityGroups).toHaveCount(ACCOUNT.entities.length);
        for (const [i, group] of ACCOUNT.entities.entries()) {
          await test.step(`${group.level} group`, async () => {
            const g = account.entityGroups.nth(i);
            await expect(account.entityGroupLabel(g)).toHaveText(group.level);
            const options = account.entityOptions(g);
            await expect(options).toHaveCount(group.entries.length);
            for (const [j, [name, id]] of group.entries.entries()) {
              await expect(options.nth(j).locator('p')).toHaveText([name, id]);
            }
          });
        }

        // The current GGP is the one (and only) entity ticked.
        await expect(account.selectedEntity).toHaveCount(1);
        await expect(account.selectedEntity.locator('p')).toHaveText([ACCOUNT.name, ACCOUNT.id]);
      } finally {
        await account.closeEntitySwitcher();
      }

      // Nothing was picked, so the page is still on the GGP.
      await expect(account.entitySwitcher).toHaveText(`GGP${ACCOUNT.name}`);
      await expect(page).toHaveURL(new RegExp(`[?&]id=${ACCOUNT.id}(&|$)`));
    },
  );

  test(
    'should render the four KPI cards with their titles, subtitle and values',
    { tag: '@TC-CA-05' },
    async ({ page }) => {
      await openAccount(page);

      // The four cards, in order.
      await expect(account.kpiCards).toHaveText(CustomerAccountPage.KPI_TITLES);

      for (const kpi of ACCOUNT.kpis) {
        await test.step(kpi.title, async () => {
          const box = account.kpiCardBox(kpi.title);
          await expect(box).toBeVisible();
          await expect(box.getByText(CustomerAccountPage.KPI_SUBTITLE, { exact: true })).toBeVisible();
          await expect(account.kpiInfoIcon(kpi.title)).toBeVisible();

          const lines = account.kpiValueLines(kpi.title);

          // Format, which holds whatever the figures are.
          if (kpi.title === 'Renewal Dates') {
            await expect(lines.nth(0)).toHaveText(new RegExp(`^Majority seat: ${RENEWAL.source.slice(1)}`));
            await expect(lines.nth(1)).toHaveText(new RegExp(`^Next: ${RENEWAL.source.slice(1)}`));
          } else {
            await expect(lines.nth(0)).toHaveText(MONEY);
            if (kpi.lines.length > 1) await expect(lines.nth(1)).toHaveText(TREND);
          }

          // The snapshot values (see ACCOUNT).
          await expect(lines).toHaveText(kpi.lines);
        });
      }
    },
  );

  test(
    'should show the tooltip behind every info icon',
    { tag: '@TC-CA-06' },
    async ({ page }) => {
      await openAccount(page);

      type TooltipLabel = keyof typeof CustomerAccountPage.TOOLTIPS;
      const icons: Array<{ label: TooltipLabel; icon: Locator }> = [
        ...CustomerAccountPage.KPI_TITLES.map((t) => ({ label: t as TooltipLabel, icon: account.kpiInfoIcon(t) })),
        { label: 'Sales Channel Overview', icon: account.salesChannelInfoIcon },
        { label: 'ACR', icon: account.acrColumnInfoIcon },
      ];
      // No info icon on the page is left untested.
      await expect(account.root.getByRole('button', { name: 'More information' })).toHaveCount(icons.length);

      for (const { label, icon } of icons) {
        await test.step(`"${label}" tooltip`, async () => {
          await expectInfoTooltip(icon, CustomerAccountPage.TOOLTIPS[label]);
        });
      }
    },
  );

  test(
    'should render the Sales Channel Overview table',
    { tag: '@TC-CA-07' },
    async ({ page }) => {
      await openAccount(page);

      await expect(account.salesChannelToggle).toBeVisible();
      await expect(account.salesChannelToggle.getByRole('heading', { level: 2 })).toHaveText('Sales Channel Overview');

      await expect(account.salesChannelHeaders).toHaveText(CustomerAccountPage.SALES_CHANNEL_COLUMNS);
      for (let i = 0; i < CustomerAccountPage.SALES_CHANNEL_COLUMNS.length; i++) {
        await expect(account.salesChannelHeaders.nth(i)).toHaveCSS('text-transform', 'uppercase');
      }
      await expect(account.acrColumnInfoIcon).toBeVisible();

      await expect(account.salesChannelRows).toHaveCount(ACCOUNT.salesChannels.length);
      for (const [i, cells] of ACCOUNT.salesChannels.entries()) {
        await test.step(cells[0], async () => {
          const row = account.salesChannelRows.nth(i).locator('td');
          // Format first, then the snapshot values.
          await expect(row.nth(1)).toHaveText(MONEY);
          await expect(row.nth(2)).toHaveText(MONEY);
          await expect(row.nth(3)).toHaveText(RENEWAL);
          await expect(row.nth(4)).toHaveText(RENEWAL);
          await expect(row).toHaveText(cells);
        });
      }
    },
  );

  test(
    'should collapse and expand the Sales Channel Overview',
    { tag: '@TC-CA-08' },
    async ({ page }) => {
      await openAccount(page);

      // Expanded by default.
      await expect.poll(() => account.salesChannelBodyHeight()).toBeGreaterThan(50);

      await account.salesChannelToggle.click();
      try {
        // The table stays in the DOM; the body animates to zero height.
        await expect.poll(() => account.salesChannelBodyHeight(), { timeout: 5000 }).toBe(0);
        await expect(account.salesChannelToggle).toBeVisible();
      } finally {
        await account.salesChannelToggle.click();
      }
      await expect.poll(() => account.salesChannelBodyHeight(), { timeout: 5000 }).toBeGreaterThan(50);
      await expect(account.salesChannelRows.first()).toBeVisible();
    },
  );

  test(
    'should list the Insight Account Team with initials, names and roles',
    { tag: '@TC-CA-09' },
    async ({ page }) => {
      await openAccount(page);

      await expect(account.accountTeamCard).toBeVisible();
      await expect(account.accountTeamCard.getByRole('heading', { level: 2 })).toHaveText('Insight Account Team');
      await expect(account.accountTeamMembers).toHaveCount(ACCOUNT.team.length);

      for (const [i, member] of ACCOUNT.team.entries()) {
        await test.step(member.name, async () => {
          const tile = account.accountTeamMembers.nth(i);
          await expect(account.memberName(tile)).toHaveText(member.name);
          await expect(account.memberRole(tile)).toHaveText(member.role);
          await expect(account.memberAvatar(tile)).toHaveText(member.initials);
          // The initials are the first letters of the first and last name.
          const derived = member.name
            .split(/\s+/)
            .filter(Boolean)
            .map((w) => w[0].toUpperCase());
          expect(member.initials).toBe(derived[0] + derived[derived.length - 1]);
        });
      }
    },
  );

  test(
    'should expand and collapse Key Customer Contacts',
    { tag: '@TC-CA-10' },
    async ({ page }) => {
      await openAccount(page);

      await expect(account.keyContactsHeader).toBeVisible();
      await expect(account.keyContactsHeader.getByRole('heading', { level: 2 })).toHaveText('Key Customer Contacts');
      // Collapsed by default: no content rendered.
      await expect(account.keyContactsContent).toHaveCount(0);

      await account.keyContactsHeader.click();
      try {
        await expect(account.keyContactsContent).toBeVisible();
        // Either contacts (each with a name) or the empty state. This customer
        // currently has none; if contacts appear, they are checked for a name.
        const contacts = account.keyContactsContent.locator(':scope > div');
        const empty = account.keyContactsContent.getByText('No members available', { exact: true });
        await expect(contacts.first().or(empty)).toBeVisible({ timeout: 20000 });
        if (await empty.isVisible()) {
          test.info().annotations.push({ type: 'Key Customer Contacts', description: 'No members available' });
        } else {
          for (let i = 0; i < (await contacts.count()); i++) {
            await expect(contacts.nth(i).locator('p').first()).not.toBeEmpty();
          }
        }
      } finally {
        await account.keyContactsHeader.click();
      }
      await expect(account.keyContactsContent).toHaveCount(0);
    },
  );

  test(
    'should show the tab strip with Expansion Plan active and Upload Materials',
    { tag: '@TC-CA-11' },
    async ({ page }) => {
      await openAccount(page);

      await expect(account.tabButtons).toHaveText(CustomerAccountPage.TAB_NAMES);

      // Exactly one tab is active on load, and it is Expansion Plan.
      const active: string[] = [];
      for (const name of CustomerAccountPage.TAB_NAMES) {
        if (await account.isTabActive(name)) active.push(name);
      }
      expect(active, 'Active tab(s) on load').toEqual(['Expansion Plan']);

      await expect(account.uploadMaterialsButton).toBeVisible();
      await expect(account.uploadMaterialsButton).toBeEnabled();
      await expect(account.uploadMaterialsButton).toHaveText('Upload Materials');
    },
  );

  test(
    'should show the Expansion Plan intro and the Salesforce connection state',
    { tag: '@TC-CA-12' },
    async ({ page }) => {
      await openAccount(page);
      await account.openExpansionPlanTab();

      await expect(account.expansionPlanIntro).toHaveText(CustomerAccountPage.EXPANSION_PLAN_INTRO);

      // Button and status pill always describe the same connection state. The
      // state belongs to the logged-in user, so either pair is accepted.
      await expect(account.salesforceConnectionButton).toBeVisible();
      await expect(account.salesforceConnectionButton).toBeEnabled();
      const label = ((await account.salesforceConnectionButton.textContent()) ?? '').trim();
      const connected = label === 'Disconnect Salesforce';
      await expect(account.salesforceStatus).toHaveText(connected ? 'Salesforce connected' : 'Salesforce not connected');
      test.info().annotations.push({ type: 'Salesforce', description: connected ? 'connected' : 'not connected' });
    },
  );

  test(
    'should list 3 to 5 Expansion Plan cards, each with its title, AI badge, date, description and actions',
    { tag: '@TC-CA-13' },
    async ({ page }) => {
      await openAccount(page);
      await account.openExpansionPlanTab();

      // The intro promises "3–5 strategic growth actions".
      const count = await account.expansionPlanCards.count();
      expect(count, 'Number of expansion plans').toBeGreaterThanOrEqual(3);
      expect(count, 'Number of expansion plans').toBeLessThanOrEqual(5);

      // The plans are AI-generated, so their wording is not pinned — only that
      // every card carries every part, in the expected format.
      const descriptions: string[] = [];
      for (let i = 0; i < count; i++) {
        const card = account.expansionPlanCards.nth(i);
        const title = ((await account.planTitle(card).textContent()) ?? '').trim();
        await test.step(title || `plan ${i + 1}`, async () => {
          expect(title, 'Plan title').not.toBe('');

          await expect(account.planAiBadge(card)).toHaveText('AI');

          await expect(account.planLastUpdated(card)).toHaveText(/^Last updated: \d{2} [A-Z][a-z]{2} \d{4}$/);
          const date = ((await account.planLastUpdated(card).textContent()) ?? '').replace('Last updated:', '').trim();
          const updated = new Date(`${date} UTC`);
          expect(Number.isNaN(updated.getTime()), `"${date}" should be a real date`).toBe(false);
          expect(updated.getTime(), 'Last updated should not be in the future').toBeLessThanOrEqual(
            Date.now() + 24 * 60 * 60 * 1000,
          );

          const description = ((await account.planDescription(card).textContent()) ?? '').trim();
          descriptions.push(description);
          expect(description.replace(/\\n/g, '').trim().length, 'Plan description').toBeGreaterThan(20);

          for (const [button, label] of [
            [account.planSendToSalesforce(card), 'Send to Salesforce as a Lead'],
            [account.planCoachMe(card), 'Coach Me'],
            [account.planMappingToggle(card), 'Show AI catalogue mapping'],
          ] as const) {
            await expect(button).toBeVisible();
            await expect(button).toBeEnabled();
            await expect(button).toHaveText(label);
          }
        });
      }

      // KNOWN ISSUE: descriptions end with a literal "\n". Every check above is
      // hard; only this symptom is tolerated, and the test fails if it is gone.
      expectKnownIssueStillPresent(
        KNOWN_ISSUES.expansionPlanLiteralNewline,
        descriptions.some((d) => /\\n\s*$/.test(d)),
      );
    },
  );

  test(
    'should show and hide the AI catalogue mapping of a plan',
    { tag: '@TC-CA-14' },
    async ({ page }) => {
      await openAccount(page);
      await account.openExpansionPlanTab();

      const card = account.expansionPlanCards.first();
      const toggle = account.planMappingToggle(card);
      await expect(toggle).toHaveText('Show AI catalogue mapping');

      await toggle.click();
      try {
        await expect(toggle).toHaveText('Hide AI catalogue mapping');
        await expect(card.getByText(CustomerAccountPage.CATALOGUE_MAPPING_TITLE, { exact: true })).toBeVisible({
          timeout: 30000,
        });
        await expect(card.getByText(CustomerAccountPage.CATALOGUE_MAPPING_SOURCE, { exact: true })).toBeVisible();

        // At least one matched offer, each with a confidence and a rationale.
        const offers = account.planMappedOffers(card);
        await expect(offers.first()).toBeVisible({ timeout: 30000 });
        const n = await offers.count();
        for (let i = 0; i < n; i++) await expect(offers.nth(i)).not.toBeEmpty();
        const confidences = card.getByText(/^\d{1,3}% confidence$/);
        await expect(confidences).toHaveCount(n);
        for (const text of await confidences.allTextContents()) {
          expect(Number(text.match(/\d+/)?.[0])).toBeLessThanOrEqual(100);
        }
        await expect(card.getByText('Rationale:', { exact: true })).toHaveCount(n);

        await expect(card.getByText(CustomerAccountPage.CATALOGUE_MAPPING_DISCLAIMER, { exact: true })).toBeVisible();
      } finally {
        if (((await toggle.textContent()) ?? '').includes('Hide')) await toggle.click();
      }

      await expect(toggle).toHaveText('Show AI catalogue mapping');
      await expect(card.getByText(CustomerAccountPage.CATALOGUE_MAPPING_TITLE, { exact: true })).toHaveCount(0);
    },
  );

  // Navigates away from the account page, so it runs last.
  test(
    'should return to the Customer List via the breadcrumb',
    { tag: '@TC-CA-15' },
    async ({ page }) => {
      await openAccount(page);

      await account.customersLink.click();
      await page.waitForURL((u) => u.pathname.replace(/\/$/, '') === CUSTOMER_LIST_VIEW_PATH);
      await list.waitUntilReady();
      await expect(list.heading).toHaveText(CustomerListPage.TITLE);
      await expect(list.customerListViewLink).toHaveAttribute('aria-current', 'page');
      await expect(list.rowFor(ACCOUNT.name)).toHaveCount(1);
    },
  );
});
