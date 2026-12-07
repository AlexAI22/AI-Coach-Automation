import type { Page, TestInfo } from '@playwright/test';
import { expect } from './fixtures';
import { CoachMeModalPage } from '../../pages/CoachMeModalPage';
import { annotateKnownIssue, KNOWN_ISSUES, type KnownIssue } from './knownIssues';

/**
 * Shared flow and checks for the Coach Me ANSWER suites (FFA, Expansion Plan,
 * Account Roadmap, Opportunities): ask one suggested question, wait for the
 * answer, check it, then clear the chat for the next prompt.
 *
 * Answers are non-deterministic prose, so the checks cover properties every
 * valid answer must have (completes, question echoed verbatim, exactly one
 * answer, substantial length, no failure marker). Content-gap, placeholder and
 * topic checks are always SOFT so they flag issues without masking the rest.
 * The full answer is attached to the HTML report.
 */

/** A usable coaching answer is well past this; catches empty/stub responses. */
export const MIN_ANSWER_LENGTH = 200;

/** Settle time between an answer landing and clearing the chat. */
export const SETTLE_AFTER_ANSWER_MS = 3000;

/**
 * Content gaps the generic FAILURE_MARKERS miss: FFA answers that decline
 * because the Service Catalogue entry is missing (they pass the length/marker
 * checks). The LLM words this differently each run. All of these are seen on
 * staging and must match:
 *   "The matched Service Catalogue entry is not loaded"
 *   "no matched Service Catalogue entry"
 *   "no Service Catalogue entry is loaded"
 *   "Matched Service Catalogue entry is unavailable"
 *   "The loaded Service Catalogue entry is not available"
 * The first two were the only ones the old pattern caught, so the same defect
 * passed or failed depending on wording. Likely variants are covered too:
 * "has not been loaded", "could not be found/matched", the plural "entries",
 * "isn't"/"isn’t" (both apostrophes) and the US spelling "catalog".
 *
 * A NEGATION is required ("not loaded/available/found/matched", "unavailable",
 * "no ... entry"), so an answer that just cites the entry ("Per the Service
 * Catalogue entry, the outcomes are...", "the entry has been loaded") does not
 * match.
 */
export const CONTENT_GAP =
  /service\s+catalog(?:ue)?\s+entr(?:y|ies)\s+(?:(?:(?:is|are|was|were)\s+not|(?:is|are|was|were)n['’]t|(?:has|have)\s+not\s+been|(?:has|have)n['’]t\s+been|not|could\s+not\s+be|couldn['’]t\s+be|cannot\s+be|can['’]t\s+be)\s+(?:yet\s+)?(?:loaded|available|found|matched)|(?:(?:is|are|was|were)\s+)?unavailable)|\bno\s+(?:matched\s+)?service\s+catalog(?:ue)?\s+entr(?:y|ies)/i;

/**
 * Known product issues on specific opportunity (FFA) Coach Me prompts, keyed by
 * prompt TEXT (not number) so a prompt being added or removed cannot shift a
 * marker onto the wrong question. Shared by coachMeFFAAnswers.spec.ts and
 * coachMeOpportunitiesAnswers.spec.ts so both carry identical coverage. These
 * symptoms are deterministic (canned text), so the case is marked expected-to-
 * fail as a whole; see tests/support/knownIssues.ts.
 *
 * The Service Catalogue gap is NOT listed here: it is non-deterministic and can
 * hit any prompt, so it is handled per answer through `knownContentGap`.
 */
export const OPPORTUNITY_PROMPT_KNOWN_ISSUES: Readonly<Record<string, KnownIssue>> = {
  // ~140-char stub: trips MIN_ANSWER_LENGTH and FAILURE_MARKERS.
  'How should I engage with Microsoft for this offer?': KNOWN_ISSUES.advisoryMotionNotLoaded,
  // "please reach out to TBC": trips UNFILLED_PLACEHOLDER.
  'What do I need to do to get Microsoft funding for this opportunity?': KNOWN_ISSUES.fundingReplyPlaceholder,
};

/**
 * Throws if a marker in OPPORTUNITY_PROMPT_KNOWN_ISSUES names a prompt that is
 * no longer offered. A reworded prompt would otherwise silently drop its marker
 * (the case would then fail on the real defect, which is safe but confusing).
 *
 * Called at the top of the two specs that use the map, NOT at this module's
 * load: this file is shared with the Expansion Plan and Account Roadmap answer
 * specs, which must keep loading when an FFA prompt is reworded.
 */
export function assertOpportunityPromptKnownIssuesCurrent(): void {
  const stale = Object.keys(OPPORTUNITY_PROMPT_KNOWN_ISSUES).filter(
    (prompt) => !CoachMeModalPage.SUGGESTED_QUESTIONS.includes(prompt),
  );
  if (stale.length) {
    throw new Error(
      `OPPORTUNITY_PROMPT_KNOWN_ISSUES has markers for prompts that are not in ` +
        `CoachMeModalPage.SUGGESTED_QUESTIONS: ${JSON.stringify(stale)}`,
    );
  }
}

/**
 * Unfilled placeholders in user-facing copy (e.g. "please reach out to TBC").
 * Square-bracket slots like "[Contact name]" are excluded — email drafts use
 * them by design.
 */
export const UNFILLED_PLACEHOLDER = /\b(TBC|TBD|TODO|lorem ipsum)\b/;

export const CREDENTIALS_REQUIRED =
  'Credentials must be set (AICoach_MICROSOFT_EMAIL/AICoach_MICROSOFT_PASSWORD or EMAIL/PASSWORD)';

export type AskAndCheckOptions = {
  /** Zero-based prompt index; reported as Q1, Q2, ... */
  index: number;
  prompt: string;
  /** Log prefix identifying the suite, e.g. "FFA". */
  label: string;
  /** Customer name; the log notes whether the answer mentions its first word. */
  customerName: string;
  /** What an on-topic answer must mention (soft check). Omit to skip. */
  topic?: RegExp;
  /** Extra context written above the answer in the report attachment. */
  attachmentContext?: string;
  /**
   * true: every check after the question is echoed is soft, so one bad answer
   * does not stop the remaining prompts of a single-test suite. false: the core
   * answer checks are hard (one test per prompt).
   */
  allSoft: boolean;
  /**
   * A known product issue that explains a CONTENT_GAP match. When set and the
   * answer matches, the issue is annotated on the test instead of failing the
   * soft content-gap check. Every other check runs exactly as before. When the
   * answer does not match, nothing is recorded. Omit it (Expansion, Roadmap) to
   * keep CONTENT_GAP a failure.
   */
  knownContentGap?: KnownIssue;
};

/** Asks one suggested question, checks the answer, and clears the chat. Returns the answer. */
export async function askAndCheckAnswer(
  page: Page,
  coach: CoachMeModalPage,
  testInfo: TestInfo,
  opts: AskAndCheckOptions,
): Promise<string> {
  const { index, prompt, label, customerName, topic, attachmentContext, allSoft, knownContentGap } = opts;
  const q = `Q${index + 1}`;
  const check = allSoft ? expect.soft : expect;

  // Conversations persist per opportunity/plan/section, so clear rather than assume.
  await coach.ensureConversationEmpty();

  const started = Date.now();
  await coach.askSuggestedQuestion(prompt);

  await expect(coach.userMessages).toHaveCount(1);
  await check(coach.userMessages.first()).toHaveText(prompt);
  await check(coach.questionField).toHaveValue('');

  const answer = await coach.waitForAnswer();
  const seconds = Math.round((Date.now() - started) / 1000);

  await testInfo.attach(`answer-${index + 1}`, {
    body: [attachmentContext, `Q: ${prompt}`, answer].filter(Boolean).join('\n\n'),
    contentType: 'text/plain',
  });
  const mentionsCustomer = new RegExp(customerName.split(' ')[0], 'i').test(answer);
  console.log(
    `[${label} prompt ${index + 1}] ${seconds}s, ${answer.length} chars, mentions customer: ${mentionsCustomer}\n` +
      `   ${answer.replace(/\s+/g, ' ').slice(0, 160)}...`,
  );

  await check(coach.assistantMessages).toHaveCount(1);
  check(answer.length, `${q}: answer was too short to be usable: ${JSON.stringify(answer)}`)
    .toBeGreaterThan(MIN_ANSWER_LENGTH);
  check(answer, `${q}: answer contains a failure marker`).not.toMatch(CoachMeModalPage.FAILURE_MARKERS);
  const contentGap = answer.match(CONTENT_GAP);
  if (contentGap && knownContentGap) {
    // The known defect, not a new one: recorded on the report, not failed.
    annotateKnownIssue(knownContentGap);
    console.log(`[${label} prompt ${index + 1}] known issue observed: "${contentGap[0]}"`);
  } else {
    expect.soft(answer, `${q}: answer reports missing source content`).not.toMatch(CONTENT_GAP);
  }
  expect.soft(answer, `${q}: answer contains an unfilled placeholder`).not.toMatch(UNFILLED_PLACEHOLDER);
  if (topic) {
    expect.soft(answer, `${q}: answer looks off-topic for "${prompt}"`).toMatch(topic);
  }

  await page.waitForTimeout(SETTLE_AFTER_ANSWER_MS);
  await coach.clearChat();
  await expect(coach.body).toContainText(CoachMeModalPage.EMPTY_STATE);

  return answer;
}
