import { test, expect } from './support/fixtures';
import { MyBookBetaPage } from '../pages/MyBookBeta';
import { MyBookTabs, MY_BOOK_TABS, SELECTED_TAB_COLOR } from '../pages/MyBookTabs';
import { MyBookDismissedAlertsTab } from '../pages/MyBookDismissedAlerts';
import { MyBookAccountsTab } from '../pages/MyBookAccounts';
import { MyBookInboxTab } from '../pages/MyBookInbox';
import { ALERT_AGE, ALERT_LABEL, ALERT_SEVERITY, alertDescription } from '../pages/MyBookAlertCard';
import { annotateKnownIssue, KNOWN_ISSUES } from './support/knownIssues';
import { hasCredentials } from '../support/credentials';
import { MY_BOOK_PATH } from '../support/routes';

/**
 * My Book (Beta) → Dismissed Alerts tab.
 *
 * Test cases: features/myBookBeta.feature (TC-MB-17, TC-MB-18); run one with
 * `npx playwright test myBook --grep @TC-MB-18`.
 *
 * The list is LIVE data, so — by design — only the FIRST THREE dismissed alerts
 * are checked, and only for being displayed with every part of a card present;
 * their content is never pinned.
 *
 * READ-ONLY: "Restore to inbox" moves the alert back to the Inbox and is never
 * clicked.
 */

const SKIP_REASON =
  'Credentials must be set (AICoach_MICROSOFT_EMAIL/AICoach_MICROSOFT_PASSWORD or EMAIL/PASSWORD)';

/** How many dismissed alerts are checked. */
const ALERTS_TO_CHECK = 3;

test.describe('My Book (Beta) — Dismissed Alerts tab (reused session)', () => {
  test.describe.configure({ mode: 'serial' });

  let myBook: MyBookBetaPage;
  let tabs: MyBookTabs;
  let dismissed: MyBookDismissedAlertsTab;

  test.beforeEach(async ({ page }) => {
    test.skip(!hasCredentials(), SKIP_REASON);
    // Page load (~15s) + the dismissed list (~18s measured, allowed up to 90s).
    test.setTimeout(180000);
    myBook = new MyBookBetaPage(page);
    tabs = new MyBookTabs(page);
    dismissed = new MyBookDismissedAlertsTab(page);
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

  test('should switch to the Dismissed Alerts tab', { tag: '@TC-MB-17' }, async ({ page }) => {
    await tabs.open('Dismissed Alerts');

    // The only selected tab, drawn in the accent colour.
    await expect(tabs.tab('Dismissed Alerts')).toHaveCSS('color', SELECTED_TAB_COLOR);
    for (const name of MY_BOOK_TABS) {
      await expect(tabs.tab(name)).toHaveAttribute('aria-selected', name === 'Dismissed Alerts' ? 'true' : 'false');
    }

    // Client-side switch: same URL; the list replaces Accounts / Inbox content.
    await expect(page).toHaveURL(new RegExp(`${MY_BOOK_PATH}/?(\\?|#|$)`));
    await expect(dismissed.heading).toBeVisible({ timeout: 90000 });
    await expect(dismissed.heading).toHaveText(MyBookDismissedAlertsTab.HEADING);
    await expect(new MyBookAccountsTab(page).heading).toBeHidden();
    await expect(new MyBookInboxTab(page).eventsHeading).toBeHidden();
  });

  test(
    `should display the first ${ALERTS_TO_CHECK} dismissed alerts`,
    { tag: '@TC-MB-18' },
    async () => {
      await tabs.open('Dismissed Alerts');
      await dismissed.waitForCards();

      // Up to three: the list is live and can legitimately hold fewer.
      const available = await dismissed.cards.count();
      const toCheck = Math.min(ALERTS_TO_CHECK, available);
      if (toCheck < ALERTS_TO_CHECK) {
        test.info().annotations.push({
          type: 'Dismissed alerts',
          description: `Only ${available} dismissed alert(s) listed; checked ${toCheck}.`,
        });
      }

      for (let i = 0; i < toCheck; i++) {
        await test.step(`dismissed alert ${i + 1}`, async () => {
          const card = dismissed.card(i);
          await expect(card).toBeVisible();
          const c = await dismissed.readCard(card);
          const at = `Card ${i + 1} ("${c.account || '(no account)'}")`;

          // Header: account, category, severity, age, and the "Dismissed" tag.
          expect.soft(c.account, `${at}: account name`).not.toBe('');
          expect.soft(c.category, `${at}: category pill`).not.toBe('');
          expect.soft(c.severity, `${at}: severity`).toMatch(ALERT_SEVERITY);
          expect.soft(c.age, `${at}: age`).toMatch(ALERT_AGE);
          expect.soft(c.tags, `${at}: tags`).toContain(MyBookDismissedAlertsTab.DISMISSED_TAG);

          // Body: "Alert:" label, then the description.
          expect.soft(c.alertLabel, `${at}: alert label`).toBe(ALERT_LABEL);
          if (alertDescription(c) === '') {
            // KNOWN PRODUCT ISSUE, recorded when seen (live data), never required.
            annotateKnownIssue(KNOWN_ISSUES.inboxAlertEmptyDescription);
            test.info().annotations.push({ type: 'empty alert description', description: at });
          }

          // Dismissed look: dimmed, with "Restore to inbox" as the only control.
          await expect.soft(card, `${at}: dimmed`).toHaveCSS('opacity', MyBookDismissedAlertsTab.DIMMED_OPACITY);
          await expect.soft(dismissed.restoreButton(card), `${at}: Restore to inbox`).toBeEnabled();
          await expect.soft(card.getByRole('button'), `${at}: only one control`).toHaveCount(1);
        });
      }
    },
  );
});
