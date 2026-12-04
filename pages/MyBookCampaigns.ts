import { Page, Locator, expect } from '@playwright/test';

/**
 * My Book (Beta) → "Campaign Announcements" tab.
 *
 * Structure (recon on staging, Dec 2026):
 *   <h2>Campaign Announcements</h2>
 *   <div role="group" aria-label="Filter announcements">
 *     <button aria-pressed="true">All</button> <button aria-pressed>Active</button>
 *     <button aria-pressed>Dismissed</button> <button aria-label="Refresh" title="Refresh">
 *     <p>Newest first · Showing 10 of 56</p>
 *   </div>
 *   <article> × 10 per page (more load on scroll), each:
 *     <header> <h3>account</h3> <span>region, e.g. EMEA</span>
 *              <span>· Published 12/4/2026</span> [<span>Dismissed</span>] </header>
 *     <p>Sold-to: Validation Account (7500) (0010000003)</p>
 *     <p>campaign, e.g. Azure Solution Architecture Modernization (ASAM)</p>
 *     <footer> <button>Coach Me</button> <button>Dismiss | Re-open</button>
 *              <button data-testid="accordion-trigger">Comments</button> </footer>
 *
 * MEASURED: the heading and filters render at once; the cards follow ~9s later
 * with no spinner in between. The published date follows the browser locale
 * (12/4/2026 in en-US, 04/12/2026 in en-GB).
 *
 * The list is LIVE data. "Dismiss" / "Re-open" change it, "Coach Me" starts an
 * AI session and "Comments" opens a note box visible to the team — nothing here
 * clicks any of them.
 */

export const CAMPAIGN_FILTERS = ['All', 'Active', 'Dismissed'] as const;
export type CampaignFilter = (typeof CAMPAIGN_FILTERS)[number];

/** "Newest first · Showing 10 of 56" */
export const CAMPAIGN_SUMMARY = /^Newest first · Showing (\d+) of (\d+)$/;
/** "· Published 12/4/2026" (any d/m order and separator, per locale). */
export const CAMPAIGN_PUBLISHED = /^·\s*Published \d{1,2}[./-]\d{1,2}[./-]\d{4}$/;
/** "Sold-to: Validation Account (7500) (0010000003)" */
export const CAMPAIGN_SOLD_TO = /^Sold-to: .+ \(\d{10}\)$/;

/** Text read from one announcement card. */
export interface CampaignCardData {
  account: string;
  region: string;
  published: string;
  /** Tags after the date, e.g. ["Dismissed"]. */
  tags: string[];
  soldTo: string;
  campaign: string;
  /** Footer button labels, in order. */
  buttons: string[];
  /** data-accordion of the comments accordion: "closed" | "open". */
  commentsState: string;
}

export class MyBookCampaignsTab {
  static readonly HEADING = 'Campaign Announcements';
  static readonly FILTER_LABEL = 'Filter announcements';
  static readonly REFRESH_LABEL = 'Refresh';
  static readonly COACH_ME_LABEL = 'Coach Me';
  static readonly DISMISS_LABEL = 'Dismiss';
  static readonly REOPEN_LABEL = 'Re-open';
  static readonly COMMENTS_LABEL = 'Comments';
  static readonly DISMISSED_TAG = 'Dismissed';

  readonly page: Page;
  readonly heading: Locator;
  readonly filters: Locator;
  readonly refreshButton: Locator;
  readonly summary: Locator;
  /** The block holding the heading, the filters and the cards. */
  readonly root: Locator;
  readonly cards: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole('heading', { level: 2, name: MyBookCampaignsTab.HEADING, exact: true });
    this.filters = page.getByRole('group', { name: MyBookCampaignsTab.FILTER_LABEL });
    this.refreshButton = this.filters.getByRole('button', { name: MyBookCampaignsTab.REFRESH_LABEL, exact: true });
    this.summary = this.filters.locator('p');
    this.root = page.locator('div').filter({ has: this.heading }).filter({ has: this.filters }).last();
    this.cards = this.root.locator('article');
  }

  filterButton(name: CampaignFilter): Locator {
    return this.filters.getByRole('button', { name, exact: true });
  }

  /** Wait for the first announcement card (~9s after the tab opens). */
  async waitForCards(): Promise<void> {
    await expect(this.heading).toBeVisible({ timeout: 30000 });
    await expect(this.cards.first(), 'No campaign announcements loaded').toBeVisible({ timeout: 90000 });
  }

  card(index: number): Locator {
    return this.cards.nth(index);
  }

  /** Footer button of a card by label (Coach Me / Dismiss / Re-open / Comments). */
  cardButton(card: Locator, label: string): Locator {
    return card.locator('footer').getByRole('button', { name: label, exact: true });
  }

  /** Read one card's texts in a single round trip. */
  async readCard(card: Locator): Promise<CampaignCardData> {
    return card.evaluate((article) => {
      const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
      const header = article.querySelector(':scope > header');
      const spans = Array.from(header?.querySelectorAll(':scope > span') ?? []);
      const paragraphs = Array.from(article.querySelectorAll(':scope > p'));
      return {
        account: text(header?.querySelector('h3')),
        region: text(spans[0]),
        published: text(spans[1]),
        tags: spans.slice(2).map((s) => text(s)),
        soldTo: text(paragraphs[0]),
        campaign: text(paragraphs[1]),
        buttons: Array.from(article.querySelectorAll('footer button')).map((b) => text(b)),
        commentsState: article.querySelector('[data-accordion]')?.getAttribute('data-accordion') ?? '',
      };
    });
  }
}
