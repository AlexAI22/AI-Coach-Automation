import { test, expect } from './support/fixtures';
import type { Locator } from '@playwright/test';
import { CustomerAccountPage } from '../pages/CustomerAccountPage';
import { CustomerListPage } from '../pages/CustomerListPage';
import { OpportunitiesTab } from '../pages/OpportunitiesTab';
import { watchHttpErrors } from './support/httpErrors';
import { hasCredentials } from '../support/credentials';

/**
 * Opportunities tab of the customer account page for Inflexion Buyout V
 * Investments LP, opened by deep link:
 * https://stage-aicoach.insight.com/customer-value-portal/customer?id=0009623781
 *   &id_type=SourceGGP&id_region=EMEA&from=customers
 *
 * Covers the text of both views of the tab:
 *  - "Microsoft Success Engine - Roadmap Opportunities": the whole view, plus
 *    the details of its single "Now" opportunity;
 *  - "All Opportunities": ONLY the first card of the "Now" section, collapsed
 *    and expanded.
 *
 * Test cases are documented in features/opportunitiesTab.feature; each test
 * carries its case ID as a tag, e.g. `npx playwright test opportunitiesTab --grep @TC-OPP-03`.
 *
 * READ-ONLY. Never clicked: "Edit in Salesforce" (only its href is checked),
 * "Upload Materials", "view all". Every card a test expands is collapsed again
 * (expanded state survives a switch between the two views).
 */

const SKIP_REASON =
  'Credentials must be set (AICoach_MICROSOFT_EMAIL/AICoach_MICROSOFT_PASSWORD or EMAIL/PASSWORD)';

const ACCOUNT = { name: 'Inflexion Buyout V Investments LP', id: '0009623781', region: 'EMEA', from: 'customers' };

/** Amounts are shown in GBP for this (UK) customer. */
const CURRENCY = 'GBP';

const SALESFORCE_OPPORTUNITY_URL = (id: string): string =>
  `https://nsit.my.salesforce.com/lightning/r/Opportunity/${id}/view`;

type OpportunityDetails = {
  title: string;
  stage: string;
  close: string;
  id: string;
  /** "Label: value" lines of the details box, in render order. */
  fields: string[];
  latestNote: string;
  priority: string;
};

/**
 * A SNAPSHOT of staging on 7 Dec 2026. Opportunities move between horizons as
 * their close dates pass ("CSP fees q4" closes 31 Dec 2026 and will leave
 * "Now"), and their fields change in Salesforce. When the only mismatch is
 * data like that, refresh the snapshot rather than raising a bug.
 */
const MSE_VIEW = {
  nextBestActionsEmpty: 'No next best actions for this customer right now.',
  sections: ['Now', 'Completed'],
  now: {
    summary: '1 opportunity · in pursuit this quarter',
    cards: [['ICAT - Security Consultation following CSAT', 'Stage: Proposal', 'Close: 25 Feb 2027']],
  },
  completed: {
    summary: '0 opportunities · closed',
    empty: 'No completed opportunities yet.',
  },
};

const ICAT: OpportunityDetails = {
  title: 'ICAT - Security Consultation following CSAT',
  stage: 'Stage: Proposal',
  close: 'Close: 25 Feb 2027',
  id: '006TP00000PL0hmYAD',
  fields: [
    'Opportunity ID: 006TP00000PL0hmYAD',
    'Campaign: 2026_Project Paddington',
    'Forecast Category: Best Case',
    'Sales Cycle: Unknown',
    'Probability: In Process',
    'Date Modified: 19 Nov 2026',
    'Estimated Revenue: £5,000',
    'Estimated GP: £2,500',
  ],
  latestNote:
    '11/23 - E5 commercials now shared, Looking to book time in with BES to discuss everything that is included in the E5 tech stack. Security and Teams projects pending in 2027 which could support E5 upgrade.',
  priority: 'Resilience',
};

/** ICAT's Recent activity: the same Salesforce email, logged twice. */
const ICAT_ACTIVITY_SUBJECT = 'BES x Insight Sync';
const ICAT_ACTIVITY_BODY =
  'Hi Mark, As discussed, let’s get together on Friday for a long overdue review ?? Brief agenda is below Proposed agenda ' +
  '* BES IT direction & value focus – your post-restructure priorities, value-driven spend, and the role you want partners to play. ' +
  '* Project Paddington – progress so far, what’s working, and whether this becomes a repeatable, BAU way of working. ' +
  '* Licensing optimisation & governance – D365 over-provisioning, Power BI position, and how we engage Microsoft pragmatically outside contract windows. ' +
  '* Data platform modernisation – Fabric direction, funding status, and how Insight supports planning and Microsoft alignment. ' +
  '* Cloud consolidation & control – Fin-Ops Acceleration, CSP alignment, removing unmanaged subscriptions, and improving visibility. ' +
  '* Forward look – timing for a 12-month roadmap session (data, Copilot, security) and senior-level cadence. ' +
  'If you require anything adding or amending, please do let me know. Best Regards, David';

/** The first card of "Now" on the All Opportunities view. */
const ALL_FIRST_NOW: OpportunityDetails = {
  title: 'CSP fees q4',
  stage: 'Stage: Closing',
  close: 'Close: 31 Dec 2026',
  id: '006TP00000QdOQ5YAN',
  fields: [
    'Opportunity ID: 006TP00000QdOQ5YAN',
    'Forecast Category: Commit',
    'Sales Cycle: Sales Generated',
    'Probability: In Process',
    'Date Modified: 01 Dec 2026',
    'Estimated Revenue: £95,000',
    'Estimated GP: £11,400',
  ],
  latestNote: 'PO in.',
  priority: 'Resilience',
};

test.describe(`Customer account page — Opportunities tab: ${ACCOUNT.name} (reused session)`, () => {
  // In order (one worker), but NOT serial: one failing check should not skip the rest.
  test.describe.configure({ mode: 'default' });

  let list: CustomerListPage;
  let account: CustomerAccountPage;
  let opps: OpportunitiesTab;

  /** Open the account page by deep link (unless already open) and show the Opportunities tab. */
  async function openOpportunitiesTab(): Promise<void> {
    if (!(await account.isOpenFor(ACCOUNT.id))) {
      await account.goto(ACCOUNT.id, ACCOUNT.region, ACCOUNT.from);
      await account.waitUntilLoaded(ACCOUNT.name);
    }
    if ((await account.currencySelect.inputValue()) !== CURRENCY) await account.selectCurrency(CURRENCY);
    await account.openTab('Opportunities');
    await expect(opps.asOfLabel).toBeVisible({ timeout: 60000 });
  }

  /** The card header (title, stage, close date) and every part of its expanded details. */
  async function expectOpportunityDetails(card: Locator, expected: OpportunityDetails): Promise<void> {
    await test.step('details box', async () => {
      await expect(opps.cardFields(card)).toHaveText(expected.fields);
    });
    await test.step('latest note', async () => {
      await expect(opps.cardLatestNoteLabel(card)).toBeVisible();
      await expect(opps.cardLatestNoteLabel(card)).toHaveCSS('text-transform', 'uppercase');
      await expect(opps.cardLatestNote(card)).toHaveText(expected.latestNote);
    });
    await test.step('priority', async () => {
      await expect(opps.cardPriorityLabel(card)).toBeVisible();
      await expect(opps.cardPriority(card)).toHaveText(expected.priority);
    });
    await test.step('tasks and actions', async () => {
      await expect(opps.cardTasksLabel(card)).toBeVisible();
      await expect(opps.cardTasksColumn(card).getByText('No tasks for this opportunity.', { exact: true })).toBeVisible();

      const salesforce = opps.cardEditInSalesforce(card);
      await expect(salesforce).toBeVisible();
      await expect(salesforce).toHaveAttribute('href', SALESFORCE_OPPORTUNITY_URL(expected.id));
      await expect(salesforce).toHaveAttribute('target', '_blank');
      await expect(salesforce).toHaveAttribute('rel', /noopener/);

      for (const name of ['Edit in Qorus', 'View Offer Collateral']) {
        const action = opps.cardDisabledAction(card, name);
        await expect(action).toHaveText(name);
        await expect(action.locator('[aria-disabled="true"]')).toHaveCount(1);
      }
    });
    await test.step('recent activity header', async () => {
      const column = opps.cardActivityColumn(card);
      await expect(column.getByText('Recent activity', { exact: true })).toBeVisible();
      await expect(column.getByText('From Salesforce', { exact: true })).toBeVisible();
    });
  }

  test.beforeEach(async ({ page }) => {
    test.skip(!hasCredentials(), SKIP_REASON);
    list = new CustomerListPage(page);
    account = new CustomerAccountPage(page);
    opps = new OpportunitiesTab(page);
    // Page-wide, so the welcome modal can never cover the tab mid-test.
    await list.autoDismissWelcomeDialog();
  });

  // The window is shared by the whole run; sales-coach.spec.ts needs the
  // welcome modal to stay open, so never leave the auto-dismiss handler behind.
  test.afterEach(async () => {
    await list?.stopAutoDismissWelcomeDialog();
  });

  test(
    'should open the Opportunities tab with both views in the switcher',
    { tag: '@TC-OPP-01' },
    async ({ page }) => {
      const httpErrors = watchHttpErrors(page);

      // Always the full path here: deep link, then the tab.
      await account.goto(ACCOUNT.id, ACCOUNT.region, ACCOUNT.from);
      await account.waitUntilLoaded(ACCOUNT.name);
      const url = new URL(page.url());
      expect(url.pathname).toBe(CustomerAccountPage.PATH);
      expect(url.searchParams.get('id')).toBe(ACCOUNT.id);
      expect(url.searchParams.get('id_type')).toBe('SourceGGP');
      expect(url.searchParams.get('id_region')).toBe(ACCOUNT.region);
      expect(url.searchParams.get('from')).toBe(ACCOUNT.from);

      await openOpportunitiesTab();
      expect(await account.isTabActive('Opportunities'), 'Opportunities tab active').toBe(true);

      await expect(opps.viewButtons).toHaveText(OpportunitiesTab.VIEWS);
      // Exactly one view is active, whichever it is on load.
      const active = [];
      for (const v of OpportunitiesTab.VIEWS) if (await opps.isViewActive(v)) active.push(v);
      expect(active, 'Active view(s) on load').toHaveLength(1);
      test.info().annotations.push({ type: 'Active view on load', description: active[0] });

      expect(httpErrors, `Unexpected HTTP errors: ${JSON.stringify(httpErrors, null, 2)}`).toEqual([]);
    },
  );

  test(
    'should show the Microsoft Success Engine - Roadmap Opportunities view text',
    { tag: '@TC-OPP-02' },
    async () => {
      await openOpportunitiesTab();
      await opps.openView(OpportunitiesTab.MSE_VIEW);
      expect(await opps.isViewActive(OpportunitiesTab.ALL_VIEW), 'All Opportunities inactive').toBe(false);

      await expect(opps.asOfLabel).toHaveText(OpportunitiesTab.AS_OF);

      await test.step('Next best actions', async () => {
        await expect(opps.nextBestActions.getByRole('heading', { level: 3 })).toHaveText('Next best actions');
        await expect(opps.nextBestActions.getByText(MSE_VIEW.nextBestActionsEmpty, { exact: true })).toBeVisible();
      });

      // Only the horizons that have (or, for Completed, can show) entries.
      await expect(opps.sectionHeadings).toHaveText(MSE_VIEW.sections);

      await test.step('Now', async () => {
        const now = opps.section('Now');
        await expect(opps.sectionSummary(now)).toHaveText(MSE_VIEW.now.summary);
        await expect(opps.sectionCollapseButton(now)).toHaveText('Collapse');

        const cards = opps.cards(now);
        await expect(cards).toHaveCount(MSE_VIEW.now.cards.length);
        for (const [i, [title, stage, close]] of MSE_VIEW.now.cards.entries()) {
          const card = cards.nth(i);
          await expect(opps.cardTitle(card)).toHaveText(title);
          await expect(opps.cardStage(card)).toHaveText(stage);
          await expect(opps.cardClose(card)).toHaveText(close);
          // Collapsed by default.
          expect(await opps.cardDetailsHeight(card), `"${title}" details height`).toBe(0);
        }
      });

      await test.step('Completed', async () => {
        const completed = opps.section('Completed');
        await expect(opps.sectionSummary(completed)).toHaveText(MSE_VIEW.completed.summary);
        await expect(opps.sectionCollapseButton(completed)).toHaveText('Collapse');
        await expect(opps.sectionBody(completed)).toHaveText(MSE_VIEW.completed.empty);
      });
    },
  );

  test(
    'should show the details of the Microsoft Success Engine "Now" opportunity when expanded',
    { tag: '@TC-OPP-03' },
    async () => {
      await openOpportunitiesTab();
      await opps.openView(OpportunitiesTab.MSE_VIEW);

      const card = opps.cards(opps.section('Now')).first();
      await expect(opps.cardTitle(card)).toHaveText(ICAT.title);

      await opps.expandCard(card);
      try {
        await expectOpportunityDetails(card, ICAT);

        await test.step('recent activity entries', async () => {
          const rows = opps.cardActivities(card);
          await expect(rows).toHaveCount(2);
          for (let i = 0; i < 2; i++) {
            const row = rows.nth(i);
            // The age moves on daily ("206d ago" on 7 Dec 2026), so format only.
            await expect(opps.activityAge(row)).toHaveText(/^\d+d ago$/);
            await expect(opps.activitySubject(row)).toHaveText(ICAT_ACTIVITY_SUBJECT);
            await expect(opps.activityBody(row)).toHaveText(ICAT_ACTIVITY_BODY);
          }
        });
      } finally {
        await opps.collapseCard(card);
      }
    },
  );

  test(
    'should show the first "Now" opportunity on All Opportunities, collapsed and expanded',
    { tag: '@TC-OPP-04' },
    async () => {
      await openOpportunitiesTab();
      await opps.openView(OpportunitiesTab.ALL_VIEW);
      expect(await opps.isViewActive(OpportunitiesTab.MSE_VIEW), 'MSE view inactive').toBe(false);

      const card = opps.cards(opps.section('Now')).first();

      await test.step('collapsed header', async () => {
        await expect(opps.cardTitle(card)).toHaveText(ALL_FIRST_NOW.title);
        await expect(opps.cardStage(card)).toHaveText(ALL_FIRST_NOW.stage);
        await expect(opps.cardClose(card)).toHaveText(ALL_FIRST_NOW.close);
        expect(await opps.cardDetailsHeight(card), 'details height while collapsed').toBe(0);
      });

      await opps.expandCard(card);
      try {
        await expectOpportunityDetails(card, ALL_FIRST_NOW);
        await test.step('recent activity entries', async () => {
          await expect(opps.cardActivities(card)).toHaveCount(0);
          await expect(
            opps.cardActivityColumn(card).getByText('No recent activity for this opportunity.', { exact: true }),
          ).toBeVisible();
        });
        // The header does not change when the card opens.
        await expect(opps.cardTitle(card)).toHaveText(ALL_FIRST_NOW.title);
      } finally {
        await opps.collapseCard(card);
      }
    },
  );
});
