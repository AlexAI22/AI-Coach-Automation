import { test, expect } from './support/fixtures';
import { PersonalDigestPage } from '../pages/PersonalDigestPage';
import { watchHttpErrors, type HttpError } from './support/httpErrors';
import { hasCredentials } from '../support/credentials';
import { expectKnownIssueStillPresent, KNOWN_ISSUES } from './support/knownIssues';

/**
 * Personal Digest → Daily Digest (https://.../personal-digest/daily-digest).
 *
 * Runs in the single shared browser window from tests/support/fixtures.ts, which
 * is logged in once per run and already carries the clipboard permissions the
 * "Copy talking point" assertion needs.
 */

test.describe('Personal Digest — Daily Digest (reused session)', () => {
  test.describe.configure({ mode: 'default' });

  let digest: PersonalDigestPage;

  test.beforeEach(async ({ page }) => {
    test.skip(
      !hasCredentials(),
      'Credentials must be set (AICoach_MICROSOFT_EMAIL/AICoach_MICROSOFT_PASSWORD or EMAIL/PASSWORD)',
    );
    digest = new PersonalDigestPage(page);
    await digest.goto();
  });

  test('should load the Daily Digest page with header and tabs', async ({ page }) => {
    const httpErrors = watchHttpErrors(page);

    await expect(page).toHaveURL(/\/personal-digest\/daily-digest/);
    await expect(digest.heading).toBeVisible();
    await expect(digest.description).toBeVisible();

    // Both tabs are present and point at the right routes.
    await expect(digest.dailyDigestTab).toHaveAttribute('href', '/personal-digest/daily-digest');
    await expect(digest.marketTrendsTab).toHaveAttribute('href', '/personal-digest/market-trends');

    // The About info control is available.
    await expect(digest.aboutButton).toBeVisible();

    // No app HTTP 4xx/5xx while the page loads.
    expect(httpErrors, `Unexpected HTTP errors: ${JSON.stringify(httpErrors, null, 2)}`).toEqual([]);
  });

  test('should show the KPI summary cards', async () => {
    // KPI cards come from a separate data source that can lag the digest
    // content, so allow extra time.
    await expect(digest.kpiCard).toBeVisible({ timeout: 30000 });
    await expect(digest.kpiCard).toContainText('Active Accounts');
    await expect(digest.kpiCard).toContainText('Tracked Industries');
    // Each KPI shows a numeric value.
    await expect(digest.kpiCard).toContainText(/\d+/);
  });

  test('should render Featured News with a consistent article count and valid links', async () => {
    // News/Talking-Points sections load asynchronously after the shell.
    await expect(digest.newsSection).toBeVisible({ timeout: 20000 });
    await expect(digest.newsSection.getByText('Featured News')).toBeVisible();

    const items = digest.newsItems;
    const count = await items.count();
    expect(count).toBeGreaterThan(0);

    // The "N articles" counter matches the number of rendered items.
    expect(await digest.articleCount()).toBe(count);

    // Exactly one item is flagged as the TOP STORY.
    await expect(digest.topStoryBadge).toHaveCount(1);

    // Every news item has a relevance badge and a title link that opens the
    // source in a new tab.
    for (let i = 0; i < count; i++) {
      const item = items.nth(i);
      // The relevance badge renders as its level text.
      await expect(item.getByText(/^(HIGH|MEDIUM|LOW)$/)).toBeVisible();
      const link = item.getByRole('link').first();
      await expect(link).toHaveAttribute('href', /^https?:\/\//);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /noopener/);
    }
  });

  test('should render Suggested Talking Points ranked with copy buttons', async () => {
    // The Talking Points section loads asynchronously (after Featured News).
    await expect(digest.talkingPointsSection).toBeVisible({ timeout: 20000 });
    await expect(digest.talkingPointsSection.getByText('Suggested Talking Points')).toBeVisible();

    const items = digest.talkingPointItems;
    const count = await items.count();
    expect(count).toBeGreaterThan(0);

    // Each item is ranked (#1, #2, …), has a title, a body, and a copy button.
    for (let i = 0; i < count; i++) {
      const item = items.nth(i);
      await expect(item.getByText(`#${i + 1}`, { exact: true })).toBeVisible();
      await expect(item.getByRole('heading')).toBeVisible();
      await expect(item.locator('p')).toBeVisible();
      await expect(item.getByRole('button', { name: 'Copy talking point' })).toBeVisible();
    }
  });

  test('should copy a talking point to the clipboard', async ({ page }) => {
    await digest.dismissWelcomeDialog();

    const firstPoint = digest.talkingPointItems.first();
    await expect(firstPoint).toBeVisible();
    await firstPoint.getByRole('button', { name: 'Copy talking point' }).click();

    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard.trim().length).toBeGreaterThan(0);
  });

  test('should navigate to Market Trends and back to Daily Digest', async ({ page }) => {
    await digest.dismissWelcomeDialog();

    await digest.marketTrendsTab.click();
    await expect(page).toHaveURL(/\/personal-digest\/market-trends/);
    // Same Personal Digest layout/header persists across tabs.
    await expect(digest.heading).toBeVisible();

    await digest.dailyDigestTab.click();
    await expect(page).toHaveURL(/\/personal-digest\/daily-digest/);
    await expect(digest.newsSection).toBeVisible();
  });

  /*
   * KNOWN PRODUCT ISSUE on staging (KNOWN_ISSUES.personalDigestRefresh504):
   * GET /sc/news_digest/refresh_news runs ~4 min and the gateway answers 504.
   * ONLY that exact 504 is tolerated, and it is collected rather than hidden.
   * The test is NOT marked test.fail() as a whole, because that would also hide
   * a regression in the button state or the digest content. Every other HTTP
   * error and check still fails the test. Once the backend is fixed, the 504
   * stops appearing and the test FAILS with "looks fixed". Remove the marker
   * then.
   *
   * retries: 0 for this test only. The 504 is deterministic, so a retry just
   * repeats a ~4 min request for the same result.
   */
  test.describe('refresh', () => {
    test.describe.configure({ retries: 0 });

    // @ai: Refresh regenerates the digest server-side (~3 min on staging), so it
    // stays out of the per-push smoke and runs in the nightly suite.
    test('should refresh the digest without HTTP errors', { tag: '@ai' }, async ({ page }) => {
      test.setTimeout(360000); // the regeneration alone takes ~186s on staging
      const knownRefresh504s: HttpError[] = [];
      const httpErrors = watchHttpErrors(page, {
        allow: (status, url) => status === 504 && url.includes(PersonalDigestPage.REFRESH_NEWS_PATH),
        onAllowed: (err) => knownRefresh504s.push(err),
      });

      await digest.dismissWelcomeDialog();
      await expect(digest.refreshButton).toHaveText('Refresh Digest');
      await expect(digest.refreshButton).toBeEnabled();

      // Clicks, waits for the refresh_news request to answer, and checks the
      // button returns to "Refresh Digest" (enabled).
      await digest.refreshDigest({ toleratedStatuses: [504] });

      // Content is still present after the refresh.
      await expect(digest.newsSection).toBeVisible();
      await expect(digest.newsItems.first()).toBeVisible();

      expect(httpErrors, `Unexpected HTTP errors: ${JSON.stringify(httpErrors, null, 2)}`).toEqual([]);
      expectKnownIssueStillPresent(KNOWN_ISSUES.personalDigestRefresh504, knownRefresh504s.length > 0);
    });
  });
});
