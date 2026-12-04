import { Page, Locator, expect } from '@playwright/test';
import { readAlertCard, type AlertCardData } from './MyBookAlertCard';

/**
 * My Book (Beta) → "Dismissed Alerts" tab.
 *
 * Structure (recon on staging, Dec 2026):
 *   <section>
 *     <h2>Dismissed alerts</h2>        ← lower-case "a", unlike the tab label
 *     <article class="… opacity-80"> × N — the alert card in MyBookAlertCard.ts,
 *       dimmed, tagged "Dismissed", whose only control is "Restore to inbox"
 *       (no action pill, no "Dismiss", no comments)
 *     "Showing 3 of 3 alerts" + pagination
 *   </section>
 *
 * MEASURED: the heading and the cards appear TOGETHER ~18s after the tab is
 * clicked (no spinner in between), so "heading visible" already means loaded.
 *
 * The list is LIVE data. "Restore to inbox" MOVES an alert back to the Inbox —
 * real data — so nothing here clicks it.
 */
export class MyBookDismissedAlertsTab {
  static readonly HEADING = 'Dismissed alerts';
  static readonly DISMISSED_TAG = 'Dismissed';
  static readonly RESTORE_LABEL = 'Restore to inbox';
  /** Dismissed cards are drawn dimmed (Tailwind opacity-80). */
  static readonly DIMMED_OPACITY = '0.8';

  readonly page: Page;
  readonly heading: Locator;
  readonly section: Locator;
  readonly cards: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading', { level: 2, name: MyBookDismissedAlertsTab.HEADING, exact: true });
    this.section = page.locator('section').filter({ has: this.heading }).last();
    this.cards = this.section.locator('article');
  }

  /** Wait for the heading + first card (they arrive together, ~18s). */
  async waitForCards(): Promise<void> {
    await expect(this.heading, 'The Dismissed alerts list never loaded').toBeVisible({ timeout: 90000 });
    await expect(
      this.cards.first(),
      'No dismissed alerts are listed — has someone restored them all to the Inbox?',
    ).toBeVisible({ timeout: 30000 });
  }

  card(index: number): Locator {
    return this.cards.nth(index);
  }

  restoreButton(card: Locator): Locator {
    return card.getByRole('button', { name: MyBookDismissedAlertsTab.RESTORE_LABEL, exact: true });
  }

  /** Read one card's texts (see MyBookAlertCard.ts). */
  async readCard(card: Locator): Promise<AlertCardData> {
    return readAlertCard(card);
  }
}
