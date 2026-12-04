import { test, expect } from './support/fixtures';
import { MyBookBetaPage } from '../pages/MyBookBeta';
import { MyBookTabs, MY_BOOK_TABS, SELECTED_TAB_COLOR } from '../pages/MyBookTabs';
import { MyBookInboxTab } from '../pages/MyBookInbox';
import { ALERT_AGE, ALERT_LABEL, ALERT_SEVERITY, alertDescription } from '../pages/MyBookAlertCard';
import { MyBookAccountsTab } from '../pages/MyBookAccounts';
import { annotateKnownIssue, KNOWN_ISSUES } from './support/knownIssues';
import { hasCredentials } from '../support/credentials';
import { MY_BOOK_PATH } from '../support/routes';

/**
 * My Book (Beta) → Inbox tab.
 *
 * Test cases: features/myBookBeta.feature (TC-MB-14 … TC-MB-16); run one with
 * `npx playwright test myBook --grep @TC-MB-15`.
 *
 * The alerts are LIVE data that change all the time, so — by design — only the
 * FIRST THREE "Alerts & Actions" cards are checked, and only for being
 * displayed with every part of a card present; their content is never pinned.
 * "Upcoming events" is checked for its static text only.
 *
 * READ-ONLY: "Dismiss" and the comment controls change real data and are never
 * clicked.
 */

const SKIP_REASON =
  'Credentials must be set (AICoach_MICROSOFT_EMAIL/AICoach_MICROSOFT_PASSWORD or EMAIL/PASSWORD)';

/** How many alert cards are checked. */
const ALERTS_TO_CHECK = 3;

/** e.g. "Add comment", "1 comment", "4 comments". */
const COMMENT_TOGGLE = /^(Add comment|\d+ comments?)$/;

test.describe('My Book (Beta) — Inbox tab (reused session)', () => {
  test.describe.configure({ mode: 'serial' });

  let myBook: MyBookBetaPage;
  let tabs: MyBookTabs;
  let inbox: MyBookInboxTab;

  test.beforeEach(async ({ page }) => {
    test.skip(!hasCredentials(), SKIP_REASON);
    myBook = new MyBookBetaPage(page);
    tabs = new MyBookTabs(page);
    inbox = new MyBookInboxTab(page);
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

  test('should switch to the Inbox tab', { tag: '@TC-MB-14' }, async ({ page }) => {
    await tabs.open('Inbox');

    // Inbox is now the only selected tab, drawn in the accent colour.
    await expect(tabs.tab('Inbox')).toHaveCSS('color', SELECTED_TAB_COLOR);
    for (const name of MY_BOOK_TABS) {
      await expect(tabs.tab(name)).toHaveAttribute('aria-selected', name === 'Inbox' ? 'true' : 'false');
    }

    // Client-side switch: same URL, Accounts content replaced by the Inbox's.
    await expect(page).toHaveURL(new RegExp(`${MY_BOOK_PATH}/?(\\?|#|$)`));
    await expect(new MyBookAccountsTab(page).heading).toBeHidden();
    await expect(inbox.alertsHeading).toBeVisible();
    await expect(inbox.eventsHeading).toBeVisible();
  });

  test(
    `should display the first ${ALERTS_TO_CHECK} Alerts & Actions cards`,
    { tag: '@TC-MB-15' },
    async () => {
      // Page load (~15s) + the alert feed (~20s measured, allowed up to 90s).
      test.setTimeout(180000);
      await tabs.open('Inbox');
      await inbox.waitForAlerts(ALERTS_TO_CHECK);

      // Heading: "Alerts & Actions" followed by its count badge.
      await expect(inbox.alertsHeading).toHaveText(/^Alerts & Actions\s*\d+$/);
      await expect(inbox.alertsCountBadge).toHaveText(/^\d+$/);

      for (let i = 0; i < ALERTS_TO_CHECK; i++) {
        await test.step(`alert card ${i + 1}`, async () => {
          const card = inbox.card(i);
          await expect(card).toBeVisible();
          const c = await inbox.readCard(card);
          const at = `Card ${i + 1} ("${c.account || '(no account)'}")`;

          // Header: account, category, severity, age, optional "New".
          expect.soft(c.account, `${at}: account name`).not.toBe('');
          expect.soft(c.category, `${at}: category pill`).not.toBe('');
          expect.soft(c.severity, `${at}: severity`).toMatch(ALERT_SEVERITY);
          expect.soft(c.age, `${at}: age`).toMatch(ALERT_AGE);
          // The only tag an Inbox card may carry is "New".
          for (const tag of c.tags) expect.soft(tag, `${at}: tag`).toBe('New');

          // Body: "Alert:" label, then the description.
          expect.soft(c.alertLabel, `${at}: alert label`).toBe(ALERT_LABEL);
          if (alertDescription(c) === '') {
            // KNOWN PRODUCT ISSUE: some alerts render no description. The feed
            // is live, so such a card is not ALWAYS in the first three — the
            // issue is therefore recorded when seen, never required.
            annotateKnownIssue(KNOWN_ISSUES.inboxAlertEmptyDescription);
            test.info().annotations.push({ type: 'empty alert description', description: at });
          }

          // Footer: action pill and the card's controls (never clicked).
          expect.soft(c.actionPill, `${at}: action pill`).not.toBe('');
          await expect.soft(inbox.openDetailButton(card), `${at}: Open customer detail page`).toBeEnabled();
          await expect.soft(inbox.dismissButton(card), `${at}: Dismiss`).toBeEnabled();
          await expect.soft(inbox.commentToggle(card), `${at}: comment toggle`).toHaveText(COMMENT_TOGGLE);
          await expect.soft(inbox.commentToggle(card), `${at}: comments collapsed`).toHaveAttribute(
            'aria-expanded',
            'false',
          );
        });
      }
    },
  );

  test('should display the Upcoming events texts', { tag: '@TC-MB-16' }, async () => {
    await tabs.open('Inbox');
    await inbox.waitForEvents();

    await expect(inbox.eventsHeading).toHaveText(MyBookInboxTab.EVENTS_HEADING);
    await expect(inbox.eventsSubtitle).toBeVisible();

    // "Events to show" filter with "My events" selected.
    await expect(inbox.eventsFilter).toBeVisible();
    await expect(inbox.myEventsButton).toBeVisible();
    await expect(inbox.myEventsButton).toHaveAttribute('aria-pressed', 'true');

    // Empty state. Events come from Salesforce, so when there ARE events the
    // empty-state texts are legitimately absent; that is recorded, not failed.
    if (await inbox.eventsEmptyTitle.isVisible()) {
      await expect(inbox.eventsEmptyTitle).toHaveText(MyBookInboxTab.EVENTS_EMPTY_TITLE);
      await expect(inbox.eventsEmptyHint).toBeVisible();
    } else {
      test.info().annotations.push({
        type: 'Upcoming events',
        description: 'Events are listed, so the "No upcoming events" empty-state texts were not checked.',
      });
    }
  });
});
