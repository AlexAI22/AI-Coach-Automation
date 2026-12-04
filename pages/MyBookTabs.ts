import { Page, Locator, expect } from '@playwright/test';

/**
 * My Book (Beta) content tab strip: Accounts / Inbox / Dismissed Alerts /
 * Campaign Announcements.
 *
 * The tabs are plain <button aria-selected="true|false"> elements (no
 * role="tab"); they are the only aria-selected buttons on the page. Inbox and
 * Campaign Announcements can carry a count badge <span aria-label="N alerts">,
 * which loads AFTER the tabs render (Inbox's only once its alerts have loaded)
 * and is absent when there is nothing to count.
 *
 * Switching tabs is client-side: the URL stays /customer-value-portal/book.
 */
export const MY_BOOK_TABS = ['Accounts', 'Inbox', 'Dismissed Alerts', 'Campaign Announcements'] as const;
export type MyBookTab = (typeof MY_BOOK_TABS)[number];

/** Inline colour of the selected tab (brand accent #D40E8C). */
export const SELECTED_TAB_COLOR = 'rgb(212, 14, 140)';

const escapeRegExp = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export class MyBookTabs {
  readonly page: Page;
  /** All four tab buttons, in on-screen order. */
  readonly tabs: Locator;
  readonly selectedTab: Locator;

  constructor(page: Page) {
    this.page = page;
    this.tabs = page.locator('button[aria-selected]');
    this.selectedTab = page.locator('button[aria-selected="true"]');
  }

  /** A tab button. Matched by prefix: a count badge may follow the label. */
  tab(name: MyBookTab): Locator {
    return this.tabs.filter({ hasText: new RegExp(`^${escapeRegExp(name)}`) });
  }

  /** The "N alerts" count badge on a tab (absent when there is no count). */
  tabBadge(name: MyBookTab): Locator {
    return this.tab(name).locator('span[aria-label$=" alerts"]');
  }

  /** Click a tab and wait until it reports itself selected. */
  async open(name: MyBookTab): Promise<void> {
    await this.tab(name).click();
    await expect(this.tab(name)).toHaveAttribute('aria-selected', 'true');
  }
}
