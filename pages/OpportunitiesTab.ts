import { Page, Locator, expect } from '@playwright/test';

/**
 * The Opportunities tab of the customer account page
 * (https://.../customer-value-portal/customer?id=<id>&id_type=SourceGGP&...).
 *
 * Layout (staging, Dec 2026), top to bottom:
 *  - a two-button switcher: "Microsoft Success Engine - Roadmap Opportunities"
 *    and "All Opportunities" (the active one is filled: bg-zinc-900);
 *  - "Showing opportunities as of <d Mon yyyy>";
 *  - a "Next best actions" box;
 *  - one <section> per horizon — "Now", "Next", "Future", "Completed" — each
 *    with a header row (dot, h3, "<n> opportunities · <caption>", Collapse)
 *    and a list of opportunity cards. Horizons with nothing in them are not
 *    rendered, except "Completed", which shows an empty state.
 *
 * An open-horizon card is a toggle button (h3 title, "Stage: …", "Close: …")
 * followed by a details panel. The panel's content is fetched on first expand
 * (a pulse skeleton shows meanwhile) and it STAYS IN THE DOM when collapsed:
 * collapsing only animates grid-template-rows to 0fr and opacity to 0, which
 * Playwright still reports as visible. Open/closed is therefore read from the
 * panel's rendered height, not from toBeVisible().
 *
 * Expanded state is kept per opportunity and survives a switch between the
 * two views, so anything a test expands it must collapse again.
 */
export class OpportunitiesTab {
  readonly page: Page;

  /** The tab's content: switcher, "as of" label, next best actions and sections. */
  readonly root: Locator;
  readonly asOfLabel: Locator;
  readonly nextBestActions: Locator;
  /** The h3 of every rendered horizon section, in render order. */
  readonly sectionHeadings: Locator;

  static readonly MSE_VIEW = 'Microsoft Success Engine - Roadmap Opportunities';
  static readonly ALL_VIEW = 'All Opportunities';
  static readonly VIEWS = [OpportunitiesTab.MSE_VIEW, OpportunitiesTab.ALL_VIEW];

  /** "Showing opportunities as of 7 Dec 2026" ("Sept" is four letters). */
  static readonly AS_OF = /^Showing opportunities as of \d{1,2} [A-Z][a-z]{2,3} \d{4}$/;

  constructor(page: Page) {
    this.page = page;
    // The innermost block holding both the view switcher and the "as of"
    // label is the tab's content column.
    this.root = page
      .locator('main div')
      .filter({ has: page.getByRole('button', { name: OpportunitiesTab.MSE_VIEW, exact: true }) })
      .filter({ has: page.getByText(/^Showing opportunities as of /) })
      .last();
    this.asOfLabel = this.root.getByText(/^Showing opportunities as of /);
    this.nextBestActions = this.root
      .locator('div')
      .filter({ has: page.getByRole('heading', { level: 3, name: 'Next best actions', exact: true }) })
      // The box itself: the outermost such div that does not also hold the
      // horizon sections (its own header row is a narrower match).
      .filter({ hasNot: page.locator('section') })
      .first();
    this.sectionHeadings = this.root.locator('section > div:first-child').getByRole('heading', { level: 3 });
  }

  // ---------------------------------------------------------------------------
  // View switcher
  // ---------------------------------------------------------------------------

  viewButton(name: string): Locator {
    return this.root.getByRole('button', { name, exact: true });
  }

  /** The switcher's buttons, in render order. */
  get viewButtons(): Locator {
    return this.viewButton(OpportunitiesTab.MSE_VIEW).locator('xpath=..').getByRole('button');
  }

  async isViewActive(name: string): Promise<boolean> {
    return /\bbg-zinc-900\b/.test((await this.viewButton(name).getAttribute('class')) ?? '');
  }

  /**
   * Show one of the two views and wait until it is active. Which view is
   * active on load is not fixed (it has been seen both ways), so tests always
   * pick the view they assert on.
   */
  async openView(name: string): Promise<void> {
    if (!(await this.isViewActive(name))) await this.viewButton(name).click();
    await expect.poll(() => this.isViewActive(name), { timeout: 10000 }).toBe(true);
    await expect(this.sectionHeadings.first()).toBeVisible({ timeout: 30000 });
  }

  // ---------------------------------------------------------------------------
  // Horizon sections ("Now", "Next", "Future", "Completed")
  // ---------------------------------------------------------------------------

  section(name: string): Locator {
    return this.root.locator('section').filter({
      has: this.page.getByRole('heading', { level: 3, name, exact: true }),
    });
  }

  sectionHeader(section: Locator): Locator {
    return section.locator(':scope > div').first();
  }

  /** "7 opportunities · in pursuit this quarter". */
  sectionSummary(section: Locator): Locator {
    return this.sectionHeader(section).getByText(/^\d+ opportunit(y|ies) · /);
  }

  sectionCollapseButton(section: Locator): Locator {
    return this.sectionHeader(section).getByRole('button');
  }

  /** The section body: the cards, or the empty-state paragraph. */
  sectionBody(section: Locator): Locator {
    return section.locator(':scope > div').nth(1);
  }

  cards(section: Locator): Locator {
    return this.sectionBody(section).locator(':scope > div');
  }

  // ---------------------------------------------------------------------------
  // Opportunity card (open horizons)
  // ---------------------------------------------------------------------------

  cardToggle(card: Locator): Locator {
    return card.locator(':scope > button');
  }

  cardTitle(card: Locator): Locator {
    return this.cardToggle(card).getByRole('heading', { level: 3 });
  }

  cardStage(card: Locator): Locator {
    return this.cardToggle(card).getByText(/^Stage: /);
  }

  cardClose(card: Locator): Locator {
    return this.cardToggle(card).getByText(/^Close: /);
  }

  /** The collapsible details panel (in the DOM even when collapsed). */
  cardDetails(card: Locator): Locator {
    return card.locator(':scope > div');
  }

  async cardDetailsHeight(card: Locator): Promise<number> {
    return (await this.cardDetails(card).boundingBox())?.height ?? 0;
  }

  /** "Opportunity ID: 006…", "Forecast Category: Commit", … in render order. */
  cardFields(card: Locator): Locator {
    return this.cardDetails(card)
      .locator('div')
      .filter({ has: this.page.getByText(/^Opportunity ID:/) })
      .last()
      .locator(':scope > span');
  }

  cardLatestNoteLabel(card: Locator): Locator {
    return this.cardDetails(card).getByText('Latest note', { exact: true });
  }

  cardLatestNote(card: Locator): Locator {
    return this.cardLatestNoteLabel(card).locator('xpath=following-sibling::p[1]');
  }

  cardPriorityLabel(card: Locator): Locator {
    return this.cardDetails(card).getByText('Priority:', { exact: true });
  }

  cardPriority(card: Locator): Locator {
    return this.cardPriorityLabel(card).locator('xpath=following-sibling::span[1]');
  }

  cardTasksLabel(card: Locator): Locator {
    return this.cardDetails(card).getByText('Tasks · Read only', { exact: true });
  }

  /** The tasks column: label, task list (or empty state) and the action buttons. */
  cardTasksColumn(card: Locator): Locator {
    return this.cardTasksLabel(card).locator('xpath=..');
  }

  cardEditInSalesforce(card: Locator): Locator {
    return this.cardDetails(card).getByRole('link', { name: 'Edit in Salesforce', exact: true });
  }

  /** "Edit in Qorus" / "View Offer Collateral": role=button wrappers around an aria-disabled label. */
  cardDisabledAction(card: Locator, name: string): Locator {
    return this.cardDetails(card).getByRole('button', { name, exact: true });
  }

  /** The "Recent activity" column (header + activity list or empty state). */
  cardActivityColumn(card: Locator): Locator {
    return this.cardDetails(card)
      .locator('div')
      .filter({ has: this.page.getByText('Recent activity', { exact: true }) })
      .filter({ hasNot: this.page.getByText('Tasks · Read only', { exact: true }) })
      .first();
  }

  /** One row per activity: age ("206d ago"), subject, body. */
  cardActivities(card: Locator): Locator {
    return this.cardActivityColumn(card)
      .locator(':scope > div')
      .nth(1)
      .locator(':scope > div')
      .filter({ has: this.page.getByText(/^\d+[a-z]+ ago$/) });
  }

  activityAge(row: Locator): Locator {
    return row.locator(':scope > span');
  }

  activitySubject(row: Locator): Locator {
    return row.locator('p').nth(0);
  }

  activityBody(row: Locator): Locator {
    return row.locator('p').nth(1);
  }

  /**
   * Expand a card and wait for its details to load (the panel shows a pulse
   * skeleton until the per-opportunity fetch answers).
   */
  async expandCard(card: Locator): Promise<void> {
    if ((await this.cardDetailsHeight(card)) === 0) await this.cardToggle(card).click();
    await expect.poll(() => this.cardDetailsHeight(card), { timeout: 5000 }).toBeGreaterThan(0);
    await expect(this.cardDetails(card).getByText(/^Opportunity ID:/)).toBeVisible({ timeout: 60000 });
    // The panel animates open; wait until its height stops changing.
    let previous = -1;
    await expect
      .poll(
        async () => {
          const h = await this.cardDetailsHeight(card);
          const settled = h > 0 && h === previous;
          previous = h;
          return settled;
        },
        { timeout: 10000, intervals: [400] },
      )
      .toBe(true);
  }

  /** Collapse a card if it is open, and wait for the panel to close. */
  async collapseCard(card: Locator): Promise<void> {
    if ((await this.cardDetailsHeight(card)) > 0) await this.cardToggle(card).click();
    await expect.poll(() => this.cardDetailsHeight(card), { timeout: 5000 }).toBe(0);
  }
}
