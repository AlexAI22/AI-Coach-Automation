import { test } from '@playwright/test';

/**
 * Known PRODUCT issues on staging that some tests reproduce.
 *
 * A test that hits one of these is marked EXPECTED TO FAIL instead of being left
 * red. That keeps the run green while the bug is open, so a NEW regression is not
 * lost among the standing failures, and it still reports the bug: the HTML
 * report shows a "known issue" annotation on the test. The day the product is
 * fixed, the test unexpectedly PASSES, which Playwright reports as a failure:
 * that is the cue to delete the entry here.
 *
 * Do not loosen a check to make a known issue pass. Mark it here instead.
 *
 * Expected failures are never retried, so they also no longer cost minutes of
 * AI runs per attempt on CI.
 *
 * `ticket`: set it to the bug's tracker key/URL once one is raised; it is shown
 * in the report next to the summary.
 */
export type KnownIssue = {
  summary: string;
  ticket?: string;
};

export const KNOWN_ISSUES = {
  /**
   * NON-DETERMINISTIC: the LLM mentions the missing entry on some prompts and
   * not others, and words it differently each time. So no single prompt is
   * marked expected-to-fail. Every answer that matches CONTENT_GAP is annotated
   * with this issue instead (askAndCheckAnswer's `knownContentGap` option), on
   * any FFA prompt, in both coachMeFFAAnswers and coachMeOpportunitiesAnswers.
   *
   * Because the symptom is intermittent there is NO automatic "looks fixed"
   * signal: once fixed, the annotation simply stops appearing in the report.
   * Check the report for it before deleting this entry.
   */
  serviceCatalogueNotLoaded: {
    summary:
      'Coach Me FFA: Service Catalogue entry not matched for Foundation Frontier Assessment. Answers decline with e.g. "The matched Service Catalogue entry is not loaded" / "is unavailable" / "no Service Catalogue entry is loaded" (both Inflexion Buyout V Investments LP and Ballyvesey Industries Ltd).',
  },
  advisoryMotionNotLoaded: {
    summary:
      '"How should I engage with Microsoft for this offer?" answers only "Advisory Motion training content has not been loaded" (~140 chars).',
  },
  fundingReplyPlaceholder: {
    summary:
      'Coach Me FFA: funding answer contains hard-coded "TBC" contact. The canned Microsoft funding reply ends "please reach out to TBC" (unfilled placeholder).',
  },
  personalDigestRefresh504: {
    summary:
      'Personal Digest: Refresh returns 504 gateway timeout. GET /sc/news_digest/refresh_news runs ~4 min and the gateway cuts it off with HTTP 504 (Dec 2026, every attempt).',
  },
  inboxAlertEmptyDescription: {
    summary:
      'My Book alert cards (Inbox / Dismissed Alerts) can have an empty description: just "Alert:" and nothing after it (seen Dec 2026 in the Inbox on an alert of category "Account Context", action "AWS Lifecycle - Churn Risk Mitigation").',
  },
  expansionPlanLiteralNewline: {
    summary:
      'Account page Expansion Plan card descriptions end with a literal "\\n" (backslash + n) shown to the user, e.g. "…in vendor funding.\\n" (seen Dec 2026 on all three plans for Inflexion Buyout V Investments LP).',
  },
} satisfies Record<string, KnownIssue>;

function describeIssue(issue: KnownIssue): string {
  return issue.ticket ? `${issue.ticket}: ${issue.summary}` : issue.summary;
}

/** Records the known issue on the current test's report entry. */
export function annotateKnownIssue(issue: KnownIssue): void {
  test.info().annotations.push({ type: 'known issue', description: describeIssue(issue) });
}

/**
 * Marks the WHOLE current test as expected to fail because of `issue`.
 *
 * Use it only when the issue is what the test checks. Any failure then counts
 * as expected, including an unrelated one, so for a test that checks several
 * things, use expectKnownIssueStillPresent() on the affected check instead.
 */
export function expectFailureFromKnownIssue(issue: KnownIssue): void {
  annotateKnownIssue(issue);
  test.fail(true, describeIssue(issue));
}

/**
 * Narrow alternative to expectFailureFromKnownIssue(), for tests that check
 * several things: only the known symptom is tolerated, and every other check
 * stays hard. Pass whether the symptom was observed. If it was, the issue is
 * annotated; if it was not, the test FAILS with a message saying the issue looks
 * fixed and its marker should be removed.
 */
export function expectKnownIssueStillPresent(issue: KnownIssue, observed: boolean): void {
  annotateKnownIssue(issue);
  if (!observed) {
    throw new Error(
      `Known issue no longer reproduces; it looks fixed. Remove its marker (tests/support/knownIssues.ts): ${describeIssue(issue)}`,
    );
  }
}
