import { Page, Locator, Request, expect } from '@playwright/test';

/**
 * "AI Coach" (Coach Me) modal, opened from an opportunity card's "Coach Me"
 * button on the customer account page.
 *
 * Layout (verified against staging):
 *   Positioner (fixed overlay)
 *     Panel
 *       Title                -> "AI Coach — <opportunity>" + "Close modal" X
 *       SuggestedPrepSteps   -> a "Suggested Questions" disclosure header (a
 *                               button carrying aria-expanded plus a chevron)
 *                               and one button per prompt
 *       ContextBanner        -> "Session ready · <customer>"
 *       Body                 -> the conversation area
 *       Footer / QuestionInput -> "Ask a custom question:" input + "Ask" button
 *
 * NOTE: the modal has no role="dialog", and the app no longer emits
 * data-sentry-component hooks, so it is anchored on the body-level block that
 * holds its controls and located from there by role, text and structure.
 */
export class CoachMeModalPage {
  readonly page: Page;

  readonly positioner: Locator;
  readonly panel: Locator;
  readonly title: Locator;
  readonly closeModalButton: Locator;

  /** The "Suggested Questions" side panel. */
  readonly suggestedQuestions: Locator;
  /** The "Suggested Questions" header label inside that panel. */
  readonly suggestedQuestionsHeader: Locator;
  /**
   * The panel's own header row, which is a disclosure BUTTON: it carries
   * aria-expanded and a chevron, and its only text is the header label.
   */
  readonly suggestedQuestionsDisclosure: Locator;
  /**
   * Toggle next to the conversation area, which collapses and restores the
   * WHOLE panel. Its label flips with the panel state: "Hide" while open,
   * "Show" once collapsed (both rendered uppercase by CSS).
   *
   * The collapsed label used to be "Suggested Questions"; the app changed it to
   * "Show" in Aug 2026. A locator matching only the old pair finds nothing once
   * the panel is collapsed, so expandSuggestedQuestions() could never click
   * anything and the panel stayed shut.
   */
  readonly suggestedQuestionsToggle: Locator;

  /**
   * The suggested-question prompt buttons, in render order.
   *
   * TWO other buttons live in the panel and must stay out of this list:
   *   - the "Suggested Questions" disclosure header -> has aria-expanded
   *   - the collapse X                              -> has an aria-label
   *
   * Excluding aria-label alone used to be enough. The disclosure header has
   * neither an aria-label nor a data-sentry-component of its own, so once the
   * app made the header row a button it silently joined this list and every
   * toHaveText(EXPECTED_PROMPTS) failed with "Suggested Questions" prepended
   * to the received array. The prompt buttons carry neither attribute.
   */
  readonly prompts: Locator;

  readonly contextBanner: Locator;
  readonly body: Locator;
  readonly footer: Locator;
  readonly questionInput: Locator;
  readonly questionField: Locator;
  readonly askButton: Locator;

  /** Toolbar actions above the conversation. */
  readonly clearChatButton: Locator;
  readonly downloadConversationButton: Locator;
  /** "Attachments (N)" toolbar button — disabled while nothing is attached. */
  readonly attachmentsButton: Locator;
  /** "Upload materials" toolbar button (backed by a hidden file input). */
  readonly uploadMaterialsButton: Locator;
  /** The "Attached:" label above the session-ready banner. */
  readonly attachedLabel: Locator;
  /** The empty-conversation hint shown before any question is asked. */
  readonly emptyState: Locator;

  /** Conversation turns. */
  readonly userMessages: Locator;
  readonly assistantMessages: Locator;

  /**
   * Coach API calls started since tracking began that have not settled yet.
   * Non-null only between startCoachApiTracking() and its disposer; see
   * waitForAnswer().
   */
  private coachApiInFlight: Set<Request> | null = null;
  /** Disposer for the listeners behind `coachApiInFlight`. */
  private stopCoachApiTracking: (() => void) | null = null;

  /** Empty-state copy shown before anything has been asked. */
  static readonly EMPTY_STATE = 'Ask a question or choose a suggested prompt below to get started.';

  /**
   * The Coach Me API namespace. A request in flight here means the backend is
   * still producing the answer. Deliberately NOT the whole app host: unrelated
   * polling/telemetry would then hold every answer back.
   */
  static readonly COACH_API_PATH = '/csm/coach-sessions/';

  /** Poll interval of the answer-completion check. */
  static readonly ANSWER_POLL_MS = 2000;

  /**
   * Consecutive unchanged polls before the answer TEXT counts as settled
   * (5 x 2s = 10s). Three polls (6s) was not enough — a streaming answer that
   * stalled mid-sentence for six seconds looked finished, and the truncated
   * text then sailed past the MIN_ANSWER_LENGTH floor as a false PASS.
   */
  static readonly ANSWER_STABLE_POLLS = 5;

  /**
   * How long settled text may be held back waiting for the Coach API to go
   * quiet. A CAP, not a requirement: if a long-lived request never settles the
   * answer is still accepted, so this can only ever delay a pass, never turn a
   * finished answer into a timeout.
   */
  static readonly ANSWER_NETWORK_GRACE_MS = 20000;

  /**
   * Markers of a failed/degraded AI run. Kept deliberately specific: loose
   * words like "error" or "unable to" legitimately occur in coaching prose.
   */
  static readonly FAILURE_MARKERS =
    /something went wrong|an error occurred|failed to generate|please try again|service unavailable|rate limit|internal server error|is not yet available|has not been loaded/i;

  /**
   * The suggested-question prompts offered for an opportunity, in render order.
   * These are the opportunity coaching prompts — they are the same set for
   * every opportunity, not customer-specific.
   *
   * Shared by coachMeFFA, coachMeOpportunities and both answer specs, so a
   * change here applies to all four. Dec 2026: the app dropped the sixth prompt,
   * "Can you help me draft a blue sheet for this opportunity?" (8 -> 7). The two
   * prompts after it moved up from 7/8 to 6/7.
   */
  static readonly SUGGESTED_QUESTIONS = [
    'What are the client outcomes / deliverables from this opportunity?',
    'Why is this opportunity recommended for this client?',
    // NOTE: a curly apostrophe (U+2019) in "we’ve" — not a straight quote.
    'How should I pitch this as a continuation of the roadmap we’ve developed for my client?',
    'How should I write an email to introduce this opportunity?',
    'What objections might the client raise and how should I respond?',
    'How should I engage with Microsoft for this offer?',
    'What do I need to do to get Microsoft funding for this opportunity?',
  ];

  /**
   * The PREVIOUS opportunity prompt set, replaced wholesale by the app in
   * Aug 2026 (7 prompts -> 8 new ones, every one reworded; one of those was
   * later dropped, see above). Kept only as a record of what the suite used to
   * assert — nothing references it.
   *
   *   Can you draft a Pursuit Plan for this opportunity?
   *   Can you draft Deal Plan discovery questions to qualify this opportunity?
   *   How should I position this opportunity in my next conversation?
   *   What objections should I expect and how do I handle them?
   *   What is the best way to move this to the next sales stage?
   *   How do I build urgency around this opportunity?
   *   What proof points or case studies should I bring up?
   */

  /**
   * The suggested questions offered by the "Expansion Coach" modal, opened from
   * a Coach Me button on the Expansion Plan tab, in render order. This is a
   * different (shorter) set than the opportunity prompts above, and is the same
   * for every expansion plan.
   */
  static readonly EXPANSION_QUESTIONS = [
    'Why is this expansion recommended for this client?',
    'How should I pitch this to my client?',
    'How should I write an email to introduce this expansion to my client?',
    'What objections might the client raise and how best should I respond?',
  ];

  /**
   * The suggested questions offered by the "Account Roadmap Coach" modal,
   * opened from the single Coach Me button on the Account Roadmap tab, in
   * render order. A third, longer set — the panel scrolls to fit them.
   */
  static readonly ROADMAP_QUESTIONS = [
    'Can you draft a Pursuit Plan for this account based on the context above?',
    'Can you draft Deal Plan discovery questions for my first customer conversation?',
    'What are the biggest issues or pain points I should be probing for with this client?',
    'What discovery questions should I ask in the first client conversation?',
    'How should I structure the first discovery meeting?',
    'How do I translate what I heard in discovery into actionable recommendations?',
    "What's a good structure for presenting the roadmap back to the client?",
    'How do I handle it when the client pushes back on a recommendation?',
  ];

  constructor(page: Page) {
    this.page = page;

    // The modal is a body-level block, not a role="dialog". Inner `has:`
    // locators must be page-rooted: they resolve relative to the outer match.
    const modal = page
      .locator('body > div')
      .filter({ has: page.getByRole('button', { name: 'Close modal' }) })
      .filter({ has: page.getByRole('textbox') })
      .last();

    this.panel = modal
      .locator('div')
      .filter({ has: page.getByRole('button', { name: 'Close modal' }) })
      .filter({ has: page.getByRole('textbox') })
      .last();
    this.positioner = this.panel.locator('xpath=..');
    this.title = this.panel.locator(':scope > div').first();
    this.closeModalButton = this.title.getByRole('button', { name: 'Close modal' });

    // The panel's two columns: the suggested questions, then the conversation.
    const columns = this.panel
      .locator('div')
      .filter({ has: page.locator('button[aria-expanded]') })
      .filter({ has: page.getByRole('textbox') })
      .last();

    this.suggestedQuestions = columns.locator(':scope > div').first();
    // Matched case-insensitively: the DOM text is "Suggested Questions", shown
    // uppercase via CSS.
    this.suggestedQuestionsHeader = this.suggestedQuestions.getByText(/^suggested questions$/i);
    this.suggestedQuestionsToggle = this.panel.getByRole('button', { name: /^(hide|show)$/i });

    this.suggestedQuestionsDisclosure = this.suggestedQuestions.locator('button[aria-expanded]');
    this.prompts = this.suggestedQuestions.locator('button:not([aria-expanded]):not([aria-label])');

    this.contextBanner = this.panel.getByText(/Session ready/).first();
    this.body = columns.locator(':scope > div').nth(1);
    this.questionInput = this.panel
      .locator('div')
      .filter({ has: page.getByRole('textbox') })
      .filter({ has: page.getByRole('button', { name: 'Ask', exact: true }) })
      .last();
    this.footer = this.questionInput.locator('xpath=..');
    this.questionField = this.questionInput.getByRole('textbox');
    this.askButton = this.questionInput.getByRole('button', { name: 'Ask', exact: true });

    this.clearChatButton = this.panel.getByRole('button', { name: /clear chat/i });
    this.downloadConversationButton = this.panel.getByRole('button', { name: /download conversation/i });
    this.attachmentsButton = this.panel.getByRole('button', { name: /^attachments \(\d+\)$/i });
    this.uploadMaterialsButton = this.panel.getByRole('button', { name: 'Upload materials', exact: true });
    this.attachedLabel = this.panel.getByText('Attached:', { exact: true });
    this.emptyState = this.panel.getByText(CoachMeModalPage.EMPTY_STATE, { exact: true });

    // Turns carry no role or hook; the app distinguishes them only by the
    // alignment of the bubble (sent right, received left).
    const conversation = this.body.locator(':scope > div.overflow-y-auto');
    this.userMessages = conversation.locator(':scope > div.justify-end');
    this.assistantMessages = conversation.locator(':scope > div.justify-start');
  }

  /** A single prompt button, located by its exact text. */
  prompt(text: string): Locator {
    return this.suggestedQuestions.getByRole('button', { name: text, exact: true });
  }

  /** The rendered prompt texts, in order. */
  async promptTexts(): Promise<string[]> {
    return (await this.prompts.allInnerTexts()).map((t) => t.trim());
  }

  /** Waits until the modal and its suggested-questions panel are rendered. */
  async waitForOpen(): Promise<void> {
    await expect(this.panel).toBeVisible({ timeout: 30000 });
    await expect(this.suggestedQuestions).toBeVisible({ timeout: 30000 });
  }

  /** Closes the modal via the header X and waits for it to disappear. */
  async close(): Promise<void> {
    await this.closeModalButton.click();
    await expect(this.panel).toBeHidden();
  }

  /**
   * Collapses the whole suggested-questions panel via the Hide toggle.
   *
   * This used to click a "Close suggested questions" X inside the panel. The
   * app removed that button in Aug 2026, so the Hide/Show toggle beside the
   * conversation is the only control left that collapses the panel.
   *
   * MEASURED: the panel collapses to ZERO WIDTH but keeps its height, so the
   * container reports hidden while its children still have a box and still
   * count as "visible" to Playwright. Assert on the container, never on the
   * individual prompt buttons.
   */
  async collapseSuggestedQuestions(): Promise<void> {
    await this.suggestedQuestionsToggle.click();
    await expect(this.suggestedQuestions).toBeHidden();
  }

  /** Re-opens the collapsed panel via the same toggle, now reading "Show". */
  async expandSuggestedQuestions(): Promise<void> {
    await this.suggestedQuestionsToggle.click();
    await expect(this.suggestedQuestions).toBeVisible();
  }

  /**
   * Collapses just the PROMPT LIST via the panel's disclosure header, leaving
   * the panel itself on screen: the prompt count drops to 0 and aria-expanded
   * flips to "false". Reversible by calling it again.
   */
  async togglePromptList(): Promise<void> {
    await this.suggestedQuestionsDisclosure.click();
  }

  /**
   * Submits a suggested question.
   *
   * Clicking a prompt does NOT ask it — it only populates the custom-question
   * input (which is what enables "Ask"). The question is sent by pressing Ask.
   */
  async askSuggestedQuestion(text: string): Promise<void> {
    // After "Clear chat" a new session is created; a prompt clicked before it
    // is ready is ignored, so retry the click until the input is populated.
    await expect(async () => {
      await this.prompt(text).click();
      // The click's whole visible effect: the prompt lands in the input verbatim.
      await expect(this.questionField).toHaveValue(text, { timeout: 3000 });
    }).toPass({ timeout: 30000 });
    await expect(this.askButton).toBeEnabled();
    // Start watching the Coach API BEFORE submitting: the request that produces
    // the answer is the one waitForAnswer() most needs to see, and a listener
    // attached after the click would miss it entirely.
    this.startCoachApiTracking();
    await this.askButton.click();
  }

  /**
   * Begins recording in-flight Coach API calls, for waitForAnswer().
   *
   * Any previous tracker is disposed first, so a flow that is abandoned between
   * asking and waiting (a failure mid-test) leaks at most ONE pair of listeners
   * per page object, replaced on the next ask rather than accumulating on the
   * run's long-lived shared page.
   */
  private startCoachApiTracking(): void {
    this.stopCoachApiTracking?.();

    const inFlight = new Set<Request>();
    const onRequest = (req: Request) => {
      if (req.url().includes(CoachMeModalPage.COACH_API_PATH)) inFlight.add(req);
    };
    const onSettled = (req: Request) => {
      inFlight.delete(req);
    };
    this.page.on('request', onRequest);
    this.page.on('requestfinished', onSettled);
    this.page.on('requestfailed', onSettled);

    this.coachApiInFlight = inFlight;
    this.stopCoachApiTracking = () => {
      this.page.off('request', onRequest);
      this.page.off('requestfinished', onSettled);
      this.page.off('requestfailed', onSettled);
      this.coachApiInFlight = null;
      this.stopCoachApiTracking = null;
    };
  }

  /**
   * Waits for the assistant's answer and returns its text.
   *
   * The bubble is created as soon as the question is sent and shows a loading
   * indicator, so its mere presence proves nothing. "Ask" is NOT a completion
   * signal either: it goes back to disabled because submitting clears the input.
   *
   * COMPLETION IS TWO CONDITIONS, not one:
   *   1. the rendered text stops changing (ANSWER_STABLE_POLLS unchanged polls), and
   *   2. the Coach API has no request in flight.
   *
   * Text stability ALONE is not sufficient and was producing false passes: a
   * streaming answer that stalls for the stability window reads as finished,
   * and the truncated text is long enough to clear MIN_ANSWER_LENGTH, so the
   * suite reports a usable answer for a half-rendered one. That is the worst
   * failure mode for a suite whose whole job is judging AI output.
   *
   * Condition 2 is capped by ANSWER_NETWORK_GRACE_MS so it can only ever delay
   * a pass, never create a timeout that did not exist before.
   *
   * NOTE: the app exposes no explicit "generating" state (no aria-busy, no
   * stop-generating control). If one is ever added, assert on it instead — it
   * would be exact where this is inferential.
   */
  async waitForAnswer(timeout = 420000): Promise<string> {
    const answer = this.assistantMessages.last();
    await answer.waitFor({ state: 'visible', timeout });

    // askSuggestedQuestion() normally starts this before submitting. Cover the
    // caller that waits without having asked through it.
    if (!this.coachApiInFlight) this.startCoachApiTracking();
    const inFlight = this.coachApiInFlight!;

    try {
      const deadline = Date.now() + timeout;
      let previous = -1;
      let stable = 0;
      let settledAt = 0;

      for (;;) {
        if (Date.now() > deadline) {
          throw new Error(
            `The assistant answer did not finish rendering within ${timeout}ms ` +
              `(last observed length: ${previous}, unchanged polls: ${stable}/` +
              `${CoachMeModalPage.ANSWER_STABLE_POLLS}, Coach API calls still in ` +
              `flight: ${inFlight.size}).`,
          );
        }
        await this.page.waitForTimeout(CoachMeModalPage.ANSWER_POLL_MS);

        const length = (await answer.innerText()).trim().length;
        if (length > 0 && length === previous) {
          stable += 1;
        } else {
          stable = 0;
          settledAt = 0;
        }
        previous = length;

        if (stable < CoachMeModalPage.ANSWER_STABLE_POLLS) continue;

        // The text has settled. Accept it once the backend is idle too.
        if (!settledAt) settledAt = Date.now();
        if (inFlight.size === 0) break;

        if (Date.now() - settledAt >= CoachMeModalPage.ANSWER_NETWORK_GRACE_MS) {
          console.warn(
            `[CoachMeModalPage] Answer text settled but ${inFlight.size} Coach API ` +
              `call(s) were still in flight after ${CoachMeModalPage.ANSWER_NETWORK_GRACE_MS}ms — ` +
              'accepting the answer as complete.',
          );
          break;
        }
      }

      return (await answer.innerText()).trim();
    } finally {
      this.stopCoachApiTracking?.();
    }
  }

  /**
   * Guarantees an empty conversation, clearing one if it is already there.
   *
   * Conversations PERSIST per opportunity/expansion plan: reopening a Coach Me
   * modal restores whatever was last asked, so a run that failed mid-question
   * leaves that plan dirty for every later run. Asserting "starts empty" is
   * therefore wrong — the suite has to clear rather than assume.
   */
  async ensureConversationEmpty(): Promise<void> {
    const stale =
      (await this.userMessages.count()) > 0 || (await this.assistantMessages.count()) > 0;
    if (stale) {
      await this.clearChat();
    }
    await expect(this.body).toContainText(CoachMeModalPage.EMPTY_STATE);
  }

  /** Empties the conversation so the next question starts from a clean slate. */
  async clearChat(): Promise<void> {
    await this.clearChatButton.click();

    // Some builds ask for confirmation; accept it if a dialog appears.
    //
    // SCOPED TO A DIALOG ON PURPOSE. This used to be a page-wide
    // `getByRole('button', { name: /^(clear|confirm|yes)\b/i })`, which also
    // matches the accessible name of the "Clear chat" TRIGGER above — so the
    // branch fired on every call and clicked the toolbar button a second time,
    // on a shared staging session. The Coach Me modal itself carries no
    // role="dialog" (see the class comment), so this cannot resolve back into
    // the modal and re-find that button.
    const confirm = this.page
      .getByRole('alertdialog')
      .or(this.page.getByRole('dialog'))
      .getByRole('button', { name: /^(clear|confirm|yes|ok)\b/i })
      .first();
    if (await confirm.isVisible().catch(() => false)) {
      await confirm.click();
    }

    await expect(this.userMessages).toHaveCount(0, { timeout: 30000 });
    await expect(this.assistantMessages).toHaveCount(0, { timeout: 30000 });
  }
}
