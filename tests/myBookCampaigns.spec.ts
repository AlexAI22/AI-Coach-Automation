import { test, expect } from './support/fixtures';
import { MyBookBetaPage } from '../pages/MyBookBeta';
import { MyBookTabs, MY_BOOK_TABS, SELECTED_TAB_COLOR } from '../pages/MyBookTabs';
import {
  CAMPAIGN_FILTERS,
  CAMPAIGN_PUBLISHED,
  CAMPAIGN_SOLD_TO,
  CAMPAIGN_SUMMARY,
  MyBookCampaignsTab,
} from '../pages/MyBookCampaigns';
import { MyBookAccountsTab } from '../pages/MyBookAccounts';
import { hasCredentials } from '../support/credentials';
import { MY_BOOK_PATH } from '../support/routes';

/**
 * My Book (Beta) → Campaign Announcements tab.
 *
 * Test cases: features/myBookBeta.feature (TC-MB-19 … TC-MB-21); run one with
 * `npx playwright test myBook --grep @TC-MB-21`.
 *
 * The announcements are LIVE data, so — by design — the tests only check that
 * the TEXT is displayed: the toolbar's fixed labels, and the first three cards'
 * parts in their expected format. Their content is never pinned.
 *
 * READ-ONLY: nothing on a card is clicked — "Dismiss" / "Re-open" change data,
 * "Coach Me" starts an AI session, "Comments" opens a note box shared with the
 * team. The filters are not clicked either (display-only scope).
 */

const SKIP_REASON =
  'Credentials must be set (AICoach_MICROSOFT_EMAIL/AICoach_MICROSOFT_PASSWORD or EMAIL/PASSWORD)';

/** How many announcement cards are checked. */
const CARDS_TO_CHECK = 3;

test.describe('My Book (Beta) — Campaign Announcements tab (reused session)', () => {
  test.describe.configure({ mode: 'serial' });

  let myBook: MyBookBetaPage;
  let tabs: MyBookTabs;
  let campaigns: MyBookCampaignsTab;

  test.beforeEach(async ({ page }) => {
    test.skip(!hasCredentials(), SKIP_REASON);
    // Page load (~15s) + the announcements (~9s measured, allowed up to 90s).
    test.setTimeout(180000);
    myBook = new MyBookBetaPage(page);
    tabs = new MyBookTabs(page);
    campaigns = new MyBookCampaignsTab(page);
    await myBook.autoDismissWelcomeDialog();

    // Fresh load each time: My Book opens on the Accounts tab.
    await myBook.goto();
    await myBook.ensureOpen();
    await myBook.ensureDemoModeOn();
  });

  test.afterEach(async () => {
    // Shared window: sales-coach.spec.ts needs the welcome modal to stay open.
    await myBook?.stopAutoDismissWelcomeDialog();
  });

  test('should switch to the Campaign Announcements tab', { tag: '@TC-MB-19' }, async ({ page }) => {
    await tabs.open('Campaign Announcements');

    // The only selected tab, drawn in the accent colour.
    await expect(tabs.tab('Campaign Announcements')).toHaveCSS('color', SELECTED_TAB_COLOR);
    for (const name of MY_BOOK_TABS) {
      await expect(tabs.tab(name)).toHaveAttribute(
        'aria-selected',
        name === 'Campaign Announcements' ? 'true' : 'false',
      );
    }

    // Client-side switch: same URL; the announcements replace the Accounts table.
    await expect(page).toHaveURL(new RegExp(`${MY_BOOK_PATH}/?(\\?|#|$)`));
    await expect(campaigns.heading).toBeVisible();
    await expect(new MyBookAccountsTab(page).heading).toBeHidden();
  });

  test('should display the announcements heading, filters and summary', { tag: '@TC-MB-20' }, async () => {
    await tabs.open('Campaign Announcements');
    await campaigns.waitForCards();

    await expect(campaigns.heading).toHaveText(MyBookCampaignsTab.HEADING);

    // "Filter announcements": All / Active / Dismissed, with All selected.
    await expect(campaigns.filters).toBeVisible();
    for (const name of CAMPAIGN_FILTERS) {
      await expect(campaigns.filterButton(name)).toBeVisible();
      await expect(campaigns.filterButton(name)).toHaveText(name);
      await expect(campaigns.filterButton(name)).toHaveAttribute('aria-pressed', name === 'All' ? 'true' : 'false');
    }

    // Refresh is an icon button: its text lives in aria-label and the tooltip.
    await expect(campaigns.refreshButton).toBeVisible();
    await expect(campaigns.refreshButton).toHaveAttribute('title', MyBookCampaignsTab.REFRESH_LABEL);

    // "Newest first · Showing X of Y", with X no more than Y.
    await expect(campaigns.summary).toHaveText(CAMPAIGN_SUMMARY);
    const [, shown, total] = ((await campaigns.summary.textContent()) ?? '').trim().match(CAMPAIGN_SUMMARY) ?? [];
    expect(Number(shown), 'Showing X of Y: X').toBeGreaterThan(0);
    expect(Number(shown), 'Showing X of Y: X should not exceed Y').toBeLessThanOrEqual(Number(total));
    test.info().annotations.push({ type: 'Campaign Announcements', description: `Showing ${shown} of ${total}` });
  });

  test(
    `should display the text of the first ${CARDS_TO_CHECK} announcements`,
    { tag: '@TC-MB-21' },
    async () => {
      await tabs.open('Campaign Announcements');
      await campaigns.waitForCards();

      // Up to three: the list is live and can legitimately hold fewer.
      const toCheck = Math.min(CARDS_TO_CHECK, await campaigns.cards.count());

      for (let i = 0; i < toCheck; i++) {
        await test.step(`announcement ${i + 1}`, async () => {
          const card = campaigns.card(i);
          await expect(card).toBeVisible();
          const c = await campaigns.readCard(card);
          const at = `Card ${i + 1} ("${c.account || '(no account)'}")`;
          const dismissed = c.tags.includes(MyBookCampaignsTab.DISMISSED_TAG);

          // Header: account, region, published date, optional "Dismissed" tag.
          await expect.soft(card.getByRole('heading', { level: 3 }), `${at}: account heading`).toBeVisible();
          expect.soft(c.account, `${at}: account`).not.toBe('');
          expect.soft(c.region, `${at}: region`).not.toBe('');
          expect.soft(c.published, `${at}: published date`).toMatch(CAMPAIGN_PUBLISHED);
          for (const tag of c.tags) expect.soft(tag, `${at}: tag`).toBe(MyBookCampaignsTab.DISMISSED_TAG);

          // Body: "Sold-to: <name> (<10-digit id>)", then the campaign name.
          expect.soft(c.soldTo, `${at}: sold-to`).toMatch(CAMPAIGN_SOLD_TO);
          expect.soft(c.campaign, `${at}: campaign`).not.toBe('');

          // Footer labels (never clicked): Coach Me, Dismiss — or Re-open once
          // dismissed — and the Comments toggle, collapsed.
          const action = dismissed ? MyBookCampaignsTab.REOPEN_LABEL : MyBookCampaignsTab.DISMISS_LABEL;
          expect.soft(c.buttons, `${at}: footer buttons`).toEqual([
            MyBookCampaignsTab.COACH_ME_LABEL,
            action,
            MyBookCampaignsTab.COMMENTS_LABEL,
          ]);
          for (const label of c.buttons) {
            await expect.soft(campaigns.cardButton(card, label), `${at}: "${label}" visible`).toBeVisible();
          }
          expect.soft(c.commentsState, `${at}: comments collapsed`).toBe('closed');
        });
      }
    },
  );
});
