import { test, expect } from './support/fixtures';
import { CustomerAccountPage } from '../pages/CustomerAccountPage';
import { CoachMeModalPage } from '../pages/CoachMeModalPage';
import { watchHttpErrors } from './support/httpErrors';
import { hasCredentials } from '../support/credentials';
import {
  askAndCheckAnswer,
  assertOpportunityPromptKnownIssuesCurrent,
  CREDENTIALS_REQUIRED,
  OPPORTUNITY_PROMPT_KNOWN_ISSUES,
} from './support/coachMeAnswers';
import { expectFailureFromKnownIssue, KNOWN_ISSUES } from './support/knownIssues';

/**
 * Coach Me — FFA: run every suggested question and check the agent's answer.
 *
 * Flow per prompt and the answer checks live in tests/support/coachMeAnswers.ts.
 * Here the core checks are HARD (one test per prompt); content-gap, placeholder
 * and topic checks are soft.
 *
 * Separate from coachMeFFA.spec.ts on purpose: that suite is read-only and runs
 * in seconds; this one triggers one real AI run per prompt (~2-3 min each).
 */

const CUSTOMER = { id: '0009623781', region: 'EMEA', name: 'Inflexion Buyout V Investments LP' };
const OPPORTUNITY = 'Foundation Frontier Assessment';
const PROMPTS = CoachMeModalPage.SUGGESTED_QUESTIONS;

/**
 * What an on-topic answer to each prompt is expected to talk about, keyed by
 * prompt TEXT. It used to be keyed by position (PROMPTS[5], ...), so when the
 * app dropped a prompt every later topic would have shifted onto the wrong
 * question.
 */
const EXPECTED_TOPIC: Record<string, RegExp> = {
  'What are the client outcomes / deliverables from this opportunity?': /outcome|deliverable/i,
  'Why is this opportunity recommended for this client?': /recommend|because|priorit|fit/i,
  'How should I pitch this as a continuation of the roadmap we’ve developed for my client?': /roadmap/i,
  'How should I write an email to introduce this opportunity?': /subject|dear|hi\b|hello|regards/i,
  'What objections might the client raise and how should I respond?': /objection|concern|respon/i,
  'How should I engage with Microsoft for this offer?': /microsoft/i,
  'What do I need to do to get Microsoft funding for this opportunity?': /fund/i,
};

// The known-issue markers still name prompts the app offers.
assertOpportunityPromptKnownIssuesCurrent();

// Every prompt has a topic, and every topic belongs to a prompt, so a reworded,
// added or dropped prompt fails here instead of silently skipping its check.
{
  const keys = Object.keys(EXPECTED_TOPIC);
  const missing = PROMPTS.filter((p) => !keys.includes(p));
  const stale = keys.filter((k) => !PROMPTS.includes(k));
  if (missing.length || stale.length) {
    throw new Error(
      `EXPECTED_TOPIC is out of sync with CoachMeModalPage.SUGGESTED_QUESTIONS. ` +
        `No topic for: ${JSON.stringify(missing)}. No such prompt: ${JSON.stringify(stale)}.`,
    );
  }
}

/*
 * KNOWN PRODUCT ISSUES (tests/support/knownIssues.ts), shared with
 * coachMeOpportunitiesAnswers.spec.ts so both specs carry identical coverage:
 *  - Deterministic, per prompt (OPPORTUNITY_PROMPT_KNOWN_ISSUES, keyed by prompt
 *    text): the Advisory Motion stub and the "TBC" funding reply. Those cases are
 *    marked expected-to-fail. When the content is fixed they unexpectedly pass
 *    and turn red. Delete the entry then.
 *  - Non-deterministic, any prompt: the missing Service Catalogue entry. Passed
 *    as `knownContentGap`, so a CONTENT_GAP match is annotated, not failed.
 * Do not loosen the checks to make these pass.
 */

// @ai: every case triggers a real AI run, so CI keeps it out of the per-push smoke.
test.describe(`Coach Me answers — FFA — ${CUSTOMER.name}`, { tag: '@ai' }, () => {
  // Not serial: one failing prompt must not skip the prompts after it.
  test.describe.configure({ mode: 'default' });

  let account: CustomerAccountPage;
  let coach: CoachMeModalPage;

  const openFfaCoachMe = async (): Promise<void> => {
    await account.openTab('FFA');
    const coachMeButton = account.ffaCard(OPPORTUNITY).getByRole('button', { name: 'Coach Me', exact: true });
    await expect(coachMeButton).toBeEnabled({ timeout: 20000 });
    await coachMeButton.click();
    await coach.waitForOpen();
  };

  test.beforeAll(async ({ sharedPage }) => {
    if (!hasCredentials()) return; // tests skip below
    test.setTimeout(180000);
    account = new CustomerAccountPage(sharedPage);
    coach = new CoachMeModalPage(sharedPage);
    await account.goto(CUSTOMER.id, CUSTOMER.region);
    await openFfaCoachMe();
  });

  // Self-healing: a prompt that failed mid-answer may leave the modal closed.
  test.beforeEach(async () => {
    test.skip(!hasCredentials(), CREDENTIALS_REQUIRED);
    if (!(await coach.panel.isVisible().catch(() => false))) {
      await openFfaCoachMe();
    }
  });

  for (const [index, promptText] of PROMPTS.entries()) {
    test(`prompt ${index + 1} should return a usable answer: "${promptText}"`, async ({ page }, testInfo) => {
      test.setTimeout(600000);
      const knownIssue = OPPORTUNITY_PROMPT_KNOWN_ISSUES[promptText];
      if (knownIssue) expectFailureFromKnownIssue(knownIssue);

      const httpErrors = watchHttpErrors(page);

      await askAndCheckAnswer(page, coach, testInfo, {
        index,
        prompt: promptText,
        label: 'FFA',
        customerName: CUSTOMER.name,
        topic: EXPECTED_TOPIC[promptText],
        allSoft: false,
        knownContentGap: KNOWN_ISSUES.serviceCatalogueNotLoaded,
      });

      expect(httpErrors, `Unexpected HTTP errors: ${JSON.stringify(httpErrors, null, 2)}`).toEqual([]);
    });
  }
});
