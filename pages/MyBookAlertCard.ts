import type { Locator } from '@playwright/test';

/**
 * The alert card used by the My Book (Beta) Inbox and Dismissed Alerts tabs.
 *
 *   <article>
 *     <div>
 *       header: <span>account</span> <span>category pill</span> <span>severity</span>
 *               <span>· 12h ago</span> [<span>tag</span> …]   tags: "New" (Inbox),
 *                                                              "Dismissed" (Dismissed Alerts)
 *       <p><span>Alert:</span> description</p>
 *       footer: Inbox     → <span>action pill</span>, Open customer detail page,
 *                           Dismiss, "Add comment" / "N comment(s)" toggle
 *               Dismissed → Restore to inbox
 *     </div>
 *   </article>
 *
 * The feeds are LIVE, so tests check that the parts are there and well-formed,
 * never what they say.
 */

/** Severity labels an alert can carry. */
export const ALERT_SEVERITY = /^(Critical|High|Medium|Low)$/;
/** Age, e.g. "· 12h ago", "· 3d ago", "· just now". */
export const ALERT_AGE = /^·\s*(\d+\s*[a-z]+ ago|just now)$/i;
/** Bold label that starts every alert paragraph. */
export const ALERT_LABEL = 'Alert:';

/** Text read from one alert card. */
export interface AlertCardData {
  account: string;
  category: string;
  severity: string;
  age: string;
  /** Tags after the age, e.g. ["New"] or ["Dismissed"]. */
  tags: string[];
  /** Full paragraph text, e.g. "Alert: <customer> has purchased 31 keyboards ...". */
  alertText: string;
  /** The paragraph's bold label; expected "Alert:". */
  alertLabel: string;
  /** Inbox only: the action pill ("" when the card has none). */
  actionPill: string;
  /** Inbox only: "Add comment" / "<N> comment(s)" ("" when the card has none). */
  commentToggle: string;
}

/** The description after the "Alert:" label ("" when it is missing). */
export function alertDescription(card: AlertCardData): string {
  return card.alertText.replace(/^Alert:\s*/, '');
}

/** Read one alert card's texts in a single round trip. */
export async function readAlertCard(card: Locator): Promise<AlertCardData> {
  return card.evaluate((article) => {
    const text = (el: Element | null | undefined): string => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const body = article.firstElementChild;
    // body > [header row, <p>, footer row]
    const header = body?.children[0];
    const spans = Array.from(header?.querySelectorAll(':scope > span') ?? []);
    const paragraph = body?.querySelector(':scope > p');
    const footer = body?.lastElementChild;
    return {
      account: text(spans[0]),
      category: text(spans[1]),
      severity: text(spans[2]),
      age: text(spans[3]),
      tags: spans.slice(4).map((s) => text(s)),
      alertText: text(paragraph),
      alertLabel: text(paragraph?.querySelector('span')),
      actionPill: text(footer?.querySelector(':scope > div > span')),
      commentToggle: text(article.querySelector('button[aria-expanded]')),
    };
  });
}
