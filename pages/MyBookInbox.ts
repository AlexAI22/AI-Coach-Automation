import { Page, Locator, expect } from '@playwright/test';
import { readAlertCard, type AlertCardData } from './MyBookAlertCard';

/**
 * My Book (Beta) → "Inbox" tab: the "Alerts & Actions" feed and the
 * "Upcoming events" panel.
 *
 * Structure (recon on staging, Dec 2026):
 *   <section>                                   ← Alerts & Actions
 *     <h2>Alerts & Actions <span>48139</span></h2>
 *     <article> × 6 per page — the alert card in MyBookAlertCard.ts, with an
 *       optional "New" tag, an action pill, "Open customer detail page",
 *       "Dismiss" and an "Add comment" / "N comment(s)" toggle
 *     "Showing 6 of 48139 alerts" + pagination
 *   </section>
 *   <section>                                   ← Upcoming events
 *     <h2>Upcoming events</h2> <p>Your activities logged in Salesforce</p>
 *     <div role="group" aria-label="Events to show"> <button aria-pressed>My events</button>
 *     empty state: "No upcoming events" / "Your Salesforce activities will appear here."
 *   </section>
 *
 * MEASURED: the alert cards take ~20s to arrive after the tab is opened (a
 * role="status" spinner holds their place); the Inbox tab's count badge only
 * appears once they have.
 *
 * The alert data is LIVE and changes constantly, so tests check the structure
 * of the cards, never their content. "Dismiss" and the comment controls MUTATE
 * real data — nothing here clicks them.
 */

export class MyBookInboxTab {
  static readonly ALERTS_HEADING = 'Alerts & Actions';
  static readonly EVENTS_HEADING = 'Upcoming events';
  static readonly EVENTS_SUBTITLE = 'Your activities logged in Salesforce';
  static readonly EVENTS_FILTER_LABEL = 'Events to show';
  static readonly MY_EVENTS_LABEL = 'My events';
  static readonly EVENTS_EMPTY_TITLE = 'No upcoming events';
  static readonly EVENTS_EMPTY_HINT = 'Your Salesforce activities will appear here.';
  static readonly OPEN_DETAIL_LABEL = 'Open customer detail page';
  static readonly DISMISS_LABEL = 'Dismiss';

  readonly page: Page;

  readonly alertsHeading: Locator;
  readonly alertsCountBadge: Locator;
  readonly alertsSection: Locator;
  readonly alertsLoading: Locator;
  readonly alertCards: Locator;

  readonly eventsHeading: Locator;
  readonly eventsSection: Locator;
  readonly eventsLoading: Locator;
  readonly eventsSubtitle: Locator;
  readonly eventsFilter: Locator;
  readonly myEventsButton: Locator;
  readonly eventsEmptyTitle: Locator;
  readonly eventsEmptyHint: Locator;

  constructor(page: Page) {
    this.page = page;

    // The heading's name includes its count badge ("Alerts & Actions 48139").
    this.alertsHeading = page.getByRole('heading', { level: 2, name: /^Alerts & Actions/ });
    this.alertsCountBadge = this.alertsHeading.locator('span');
    // The tab's outer <section> also contains this heading; .last() is the
    // innermost one, i.e. the Alerts & Actions section itself.
    this.alertsSection = page.locator('section').filter({ has: this.alertsHeading }).last();
    this.alertsLoading = this.alertsSection.getByRole('status');
    this.alertCards = this.alertsSection.locator('article');

    this.eventsHeading = page.getByRole('heading', { level: 2, name: MyBookInboxTab.EVENTS_HEADING, exact: true });
    this.eventsSection = page.locator('section').filter({ has: this.eventsHeading }).last();
    this.eventsLoading = this.eventsSection.getByRole('status');
    this.eventsSubtitle = this.eventsSection.getByText(MyBookInboxTab.EVENTS_SUBTITLE, { exact: true });
    this.eventsFilter = this.eventsSection.getByRole('group', { name: MyBookInboxTab.EVENTS_FILTER_LABEL });
    this.myEventsButton = this.eventsFilter.getByRole('button', { name: MyBookInboxTab.MY_EVENTS_LABEL, exact: true });
    this.eventsEmptyTitle = this.eventsSection.getByText(MyBookInboxTab.EVENTS_EMPTY_TITLE, { exact: true });
    this.eventsEmptyHint = this.eventsSection.getByText(MyBookInboxTab.EVENTS_EMPTY_HINT, { exact: true });
  }

  /** Wait until at least `count` alert cards have replaced the loading spinner. */
  async waitForAlerts(count = 1): Promise<void> {
    await expect(this.alertsHeading).toBeVisible({ timeout: 30000 });
    await expect(
      this.alertCards.nth(count - 1),
      `Fewer than ${count} alert cards loaded in Alerts & Actions`,
    ).toBeVisible({ timeout: 90000 });
    await expect(this.alertsLoading).toHaveCount(0);
  }

  /** Wait until the Upcoming events panel has finished loading. */
  async waitForEvents(): Promise<void> {
    await expect(this.eventsHeading).toBeVisible({ timeout: 30000 });
    await expect(this.eventsLoading).toHaveCount(0, { timeout: 60000 });
  }

  card(index: number): Locator {
    return this.alertCards.nth(index);
  }

  openDetailButton(card: Locator): Locator {
    return card.getByRole('button', { name: MyBookInboxTab.OPEN_DETAIL_LABEL, exact: true });
  }

  dismissButton(card: Locator): Locator {
    return card.getByRole('button', { name: MyBookInboxTab.DISMISS_LABEL, exact: true });
  }

  /** "Add comment" / "<N> comment(s)" toggle (it carries aria-expanded). */
  commentToggle(card: Locator): Locator {
    return card.locator('button[aria-expanded]');
  }

  /** Read one card's texts (see MyBookAlertCard.ts). */
  async readCard(card: Locator): Promise<AlertCardData> {
    return readAlertCard(card);
  }
}
