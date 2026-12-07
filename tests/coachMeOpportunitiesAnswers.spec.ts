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
 * Coach Me — running every suggested question and checking its answer.
 *
 * The per-prompt flow and answer checks live in tests/support/coachMeAnswers.ts.
 * Here the core checks are HARD (one test per prompt); content-gap and
 * placeholder checks are soft.
 *
 * SEPARATE FROM coachMeOpportunities.spec.ts ON PURPOSE. That suite only checks
 * the prompts are displayed and runs in ~20s; this one triggers one real AI
 * run per prompt (seven) at roughly 2-3 minutes each, so a full pass takes 20+ minutes. Keeping
 * them apart means the cheap checks stay cheap.
 */

const CUSTOMER = { id: '0009626222', region: 'EMEA', name: 'Ballyvesey Industries Ltd' };
const OPPORTUNITY = 'Foundation Frontier Assessment';
const PROMPTS = CoachMeModalPage.SUGGESTED_QUESTIONS;

// The known-issue markers still name prompts the app offers.
assertOpportunityPromptKnownIssuesCurrent();

// DISABLED by default on request; opt in with `npm run test:opportunities:answers`
// (sets RUN_OPPORTUNITIES=1). @ai: every case triggers a real AI run.
test.describe(`Coach Me answers — ${CUSTOMER.name} / ${OPPORTUNITY}`, { tag: '@ai' }, () => {
  // DISABLED (Dec 2026): Coach Me on Opportunities is hidden in the product for
  // now, so this overrides RUN_OPPORTUNITIES too. Delete this line to re-enable.
  test.skip(true, 'Coach Me on Opportunities is hidden in the product for now');
  test.skip(!process.env.RUN_OPPORTUNITIES, 'Disabled by default; run with npm run test:opportunities:answers');
  // Default (not serial): each prompt is independent, so one failing prompt must
  // not hide the ones after it. Under serial, a single content gap on prompt 7
  // silently skipped prompt 8 entirely.
  test.describe.configure({ mode: 'default' });

  let account: CustomerAccountPage;
  let coach: CoachMeModalPage;

  // The Opportunities tab lost its Coach Me buttons (Nov 2026); the entry point is the FFA tab card.
  const openCoachMe = async (): Promise<void> => {
    await account.openTab('FFA');
    const button = account.ffaCard(OPPORTUNITY).getByRole('button', { name: 'Coach Me', exact: true });
    await expect(button).toBeEnabled({ timeout: 20000 });
    await button.click();
    await coach.waitForOpen();
  };

  test.beforeAll(async ({ sharedPage }) => {
    if (!hasCredentials()) return; // tests skip below
    test.setTimeout(180000);
    account = new CustomerAccountPage(sharedPage);
    coach = new CoachMeModalPage(sharedPage);
    await account.goto(CUSTOMER.id, CUSTOMER.region);
    await openCoachMe();
  });

  // Self-healing: a prompt that failed mid-answer would otherwise leave the
  // modal closed or the conversation dirty and break every prompt after it.
  test.beforeEach(async () => {
    test.skip(!hasCredentials(), CREDENTIALS_REQUIRED);

    if (!(await coach.panel.isVisible().catch(() => false))) {
      await openCoachMe();
    }
  });

  /**
   * KNOWN PRODUCT ISSUES (tests/support/knownIssues.ts). Same coverage as
   * coachMeFFAAnswers.spec.ts, from the same shared map:
   *  - "How should I engage with Microsoft for this offer?" answers only a
   *    ~140-char "Advisory Motion training content has not been loaded" stub
   *    (trips MIN_ANSWER_LENGTH and FAILURE_MARKERS).
   *  - "What do I need to do to get Microsoft funding...?" ends "please reach out
   *    to TBC" (trips UNFILLED_PLACEHOLDER). This one used to be unmarked here.
   * Both are marked EXPECTED TO FAIL; once fixed they unexpectedly pass and turn
   * red. Remove the entry in OPPORTUNITY_PROMPT_KNOWN_ISSUES then.
   *  - Any prompt may decline for a missing Service Catalogue entry. It is not
   *    deterministic, so it is annotated per answer (`knownContentGap`).
   *
   * Do not "fix" these by lowering MIN_ANSWER_LENGTH or trimming FAILURE_MARKERS,
   * CONTENT_GAP or UNFILLED_PLACEHOLDER, which would hide the gap instead of
   * reporting it.
   */
  for (const [index, promptText] of PROMPTS.entries()) {
    test(`prompt ${index + 1} should return a usable answer: "${promptText}"`, async ({ page }, testInfo) => {
      test.setTimeout(600000); // a single answer has been observed to take ~2.5 min
      const knownIssue = OPPORTUNITY_PROMPT_KNOWN_ISSUES[promptText];
      if (knownIssue) expectFailureFromKnownIssue(knownIssue);

      const httpErrors = watchHttpErrors(page);

      await askAndCheckAnswer(page, coach, testInfo, {
        index,
        prompt: promptText,
        label: 'Opportunities',
        customerName: CUSTOMER.name,
        allSoft: false,
        knownContentGap: KNOWN_ISSUES.serviceCatalogueNotLoaded,
      });

      expect(httpErrors, `Unexpected HTTP errors: ${JSON.stringify(httpErrors, null, 2)}`).toEqual([]);
    });
  }
});

