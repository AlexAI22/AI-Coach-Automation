import { Locator, expect } from '@playwright/test';

/**
 * The app's "More information" (i) icons and their tooltips, used across the
 * Customer Value Portal pages.
 *
 * MEASURED on staging (Dec 2026): every tooltip is rendered up front as
 * role="tooltip" with aria-hidden="true" and opacity 0. Hovering OR focusing an
 * icon flips its tooltip to aria-hidden="false" / opacity 1, and only THEN does
 * the icon get an aria-describedby pointing at that tooltip's id. Playwright
 * counts an opacity-0 element as visible, so "hidden" has to be asserted
 * through aria-hidden, not toBeHidden().
 */

/** Hover `icon` and return the tooltip it describes. */
export async function openInfoTooltip(icon: Locator): Promise<Locator> {
  await icon.scrollIntoViewIfNeeded();
  await icon.hover();
  await expect(icon).toHaveAttribute('aria-describedby', /.+/);
  const id = (await icon.getAttribute('aria-describedby')) ?? '';
  return icon.page().locator(`[role="tooltip"][id="${id}"]`);
}

/**
 * Hover `icon`, check its tooltip shows exactly `text`, then move the mouse away
 * and check it hides again.
 */
export async function expectInfoTooltip(icon: Locator, text: string): Promise<void> {
  const tooltip = await openInfoTooltip(icon);
  await expect(tooltip).toHaveAttribute('aria-hidden', 'false');
  await expect(tooltip).toHaveCSS('opacity', '1');
  await expect(tooltip).toHaveText(text);

  await icon.page().mouse.move(0, 0);
  await expect(tooltip).toHaveAttribute('aria-hidden', 'true');
}
