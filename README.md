# AI Coach Automation

End-to-end UI test automation for the **AI Coach** application (staging), built with
[Playwright](https://playwright.dev/) and TypeScript. The suite covers the SSO
login flow (PropelAuth -> Microsoft Entra ID) and the authenticated app: **Sales Coach** (agents, chat creation, response
download), **Personal Digest**, the **Customer Value Portal** and the account-level
**Coach Me** assistants (FFA, Expansion Plan, Account Roadmap). It uses the Page Object
Model, a single shared browser window, and a reused authentication session.

- **App under test:** `https://stage-aicoach.insight.com` (staging)
- **Auth provider:** PropelAuth (staging tenant `AICOACH-STAGING`), **SSO only**: it hands
  `@insight.com` accounts to Microsoft Entra ID (tenant "Insight Single Sign on")
- **UI framework:** Mantine

---

## Tech stack

| Tool | Purpose |
|------|---------|
| `@playwright/test` | Test runner, browser automation, assertions, HTML reporter |
| `@types/node`, `typescript` | Typed test/page-object code (editor + `npm run typecheck`) |
| `@playwright/mcp` | Playwright MCP server for AI-assisted authoring (see below) |

The browser, headed/headless mode and action pacing are chosen at runtime through
environment variables (see below). Locally the default is real **Google Chrome**,
**headed**, slowed down so you can watch it; on CI it is headless Chromium.

---

## Prerequisites

- **Node.js** 20.x or later (CI runs on Node 24)
- **PowerShell 7 (`pwsh`)** for the `:secure` scripts
- An **Insight (`@insight.com`) Microsoft account** with access to AI Coach staging

---

## Setup

```bash
# 1. Install dependencies
npm install

# 2. Install Playwright browsers
npx playwright install
```

### Credentials & run configuration

The password is **not stored in the repo**. Credentials are read from environment
variables at runtime; no `.env` loader is used.

| Variable | Values | Default |
|----------|--------|---------|
| `AICoach_MICROSOFT_EMAIL` (legacy: `EMAIL`) | Insight SSO email | `DEFAULT_SSO_EMAIL` in [support/credentials.ts](support/credentials.ts) |
| `AICoach_MICROSOFT_PASSWORD` (legacy: `PASSWORD`) | Microsoft password for that account | none: optional locally, **required on CI** |
| `BROWSER` | `chrome` \| `chromium` \| `edge` \| `firefox` \| `webkit` (case-insensitive) | `chrome` |
| `HEADLESS` | `true` \| `false` | `false` locally, `true` on CI |
| `SLOWMO` | ms to pause before each action (Chromium-based browsers) | `250` locally, `0` on CI |
| `RETRIES` | number of retries per failed test | `0` locally, `2` on CI |
| `TRACE` | `on` = record ONE trace for the whole run (contains the login request, so keep it local) | off |
| `PROJECT_NAME` | Sales Coach project used by the download spec | `Tesla - Q4 2026 Account Plan` |
| `MY_BOOK_SCOPE` | expected `"<team>, <region>"` in the My Book (Beta) subtitle for the logged-in account | `Books, EMEA` |

Both credential naming schemes are accepted; the `AICoach_MICROSOFT_*` names win when
both are set. A trailing newline in a secret is trimmed automatically.

#### How the SSO login works

1. PropelAuth "Sign in with SSO": the email is entered and **Continue** is pressed.
2. Microsoft Entra ID (SAML). Which screens appear depends on the account and device:
   - **No password set (local default):** the account's passwordless route. Approve the
     **Windows Hello / passkey** prompt (and MFA, if asked) within 3 minutes. Run headed
     (the local default) so the prompt is in front of you.
   - **Password set:** the passkey prompt is stubbed out (Chromium), Microsoft offers
     **Use my password**, and the password is submitted; then **Stay signed in? → Yes**.
3. The session is saved to `playwright/.auth/user.json`, so later runs skip all of this
   until it expires.

A failure that retrying cannot fix (no SSO organization for the email, rejected
password, MFA on CI, a prompt nobody answered) stops the run: every later test fails
immediately with the same reason instead of repeating the login.

```powershell
# PowerShell: passwordless, approve Windows Hello once
npm run test:sales-coach
# or with the password route
$env:AICoach_MICROSOFT_PASSWORD="your-password"; npm run test:sales-coach
```

```bash
# bash / CI
PASSWORD='your-password' BROWSER=chromium HEADLESS=true npm run test:sales-coach
```

#### Keeping the password off the command line

The `:secure` scripts run [scripts/run-secure.ps1](scripts/run-secure.ps1), which:

1. loads `email` / `password` from a git-ignored `credentials.local.json` in the repo
   root, if present:
   ```json
   { "email": "you@insight.com", "password": "secret" }
   ```
2. otherwise prompts for the email (if not already in `EMAIL`) and the password at a
   **masked** prompt,
3. runs the tests and scrubs `PASSWORD` from the environment afterwards.

```powershell
npm run test:secure                                          # whole suite
npm run test:secure -- -Spec personal-digest.spec.ts -Headed  # one spec, visible browser
npm run test:secure -- -Grep "welcome landing"               # filter by title
```

---

## Running the tests

Each suite has a plain, a `:headed` and (mostly) a `:secure` variant, e.g.
`npm run test:customer-cvp`, `npm run test:customer-cvp:headed`,
`npm run test:customer-cvp:secure`.

| Command | Spec(s) | Description |
|---------|---------|-------------|
| `npm test` | all | Full suite (includes the slow, mutating tests below) |
| `npm run test:headed` | all | Full suite, visible browser |
| `npm run test:login` | `login-success.spec.ts` | SSO login page (logged-out window) |
| `npm run test:sales-coach` | `sales-coach.spec.ts` | Sales Coach landing, welcome modal, **agent chat creation** |
| `npm run test:download-response` | `downloadAgentResponse.spec.ts` | "Download response" `.docx` export for every agent chat in a project |
| `npm run test:personal-digest` | `personal-digest.spec.ts` | Personal Digest → Daily Digest |
| `npm run test:customer-cvp` | `customer-cvp.spec.ts` | Customer Value Portal list, search, currency, pagination, account detail |
| `npm run test:my-book` | `myBook*.spec.ts` (5 specs) | Customer Value Portal → My Book (Beta): header (view switcher, Demo Mode, text, controls), the Accounts tab (tabs, counts, columns, row values, priority order, sorting, row expand, account navigation), the Inbox tab (first 3 alert cards, Upcoming events text), the Dismissed Alerts tab (first 3 dismissed alerts) and the Campaign Announcements tab (filters, summary, first 3 announcements) |
| `npm run test:ffa-coach-me` | `coachMeFFA.spec.ts` | FFA tab + Coach Me prompts (read-only) |
| `npm run test:ffa-coach-me-answers` | `coachMeFFAAnswers.spec.ts` | Runs each FFA prompt and checks the AI answer |
| `npm run test:ffa-coach-me:all` | `coachMeFFA.spec.ts` + `coachMeFFAAnswers.spec.ts` | FFA prompts and answers together |
| `npm run test:expansion-coach-me` | `expansionPlanCoachMe.spec.ts` | Expansion Plan tab + Coach Me prompts (read-only) |
| `npm run test:expansion-coach-me-answers` | `expansionPlanCoachMeAnswers.spec.ts` | Runs each Expansion Plan prompt and checks the AI answer |
| `npm run test:roadmap-coach-me` | `accountRoadmapCoachMe.spec.ts` | Account Roadmap tab + Coach Me prompts (read-only) |
| `npm run test:roadmap-coach-me-answers` | `accountRoadmapCoachMeAnswers.spec.ts` | Runs each Account Roadmap prompt and checks the AI answer |
| `npm run test:coach-me:all` | Opportunities + FFA + Expansion + Roadmap prompts | All read-only Coach Me prompt suites |
| `npm run test:coach-me:answers` | Opportunities + FFA + Expansion + Roadmap answers | All Coach Me answer suites |
| `npm run test:coach-me:everything` | all eight of the above | Prompts and answers together |
| `npm run report` | | Open the last HTML report |
| `npm run typecheck` | | Type-check every spec, page object and support file |

> **Opportunities Coach Me specs are DISABLED (Dec 2026).** Coach Me on Opportunities is
> hidden in the product for now, so `coachMeOpportunities.spec.ts` and
> `coachMeOpportunitiesAnswers.spec.ts` skip every case unconditionally (`test.skip(true, ...)`
> at the top of each describe), on CI too. Delete that line to re-enable them. After that,
> `coachMeOpportunitiesAnswers.spec.ts` (7 real AI runs) is again opt-in LOCALLY: it skips
> unless `RUN_OPPORTUNITIES` is set (`npm run test:opportunities:answers`). CI sets
> `RUN_OPPORTUNITIES=1` for every run, so a bare local `playwright test` is the only thing
> the gate keeps from triggering the AI runs.

The Coach Me answer specs share their per-prompt flow and answer checks
(`MIN_ANSWER_LENGTH`, content-gap/placeholder/topic checks, attachment, clear chat) in
[tests/support/coachMeAnswers.ts](tests/support/coachMeAnswers.ts).

### Test categories and cost

| Category | Tag | Cost |
|----------|-----|------|
| Read-only UI checks | _(none)_ | seconds per test |
| AI answer suites | `@ai` | one real AI run per prompt (≈15 s to 3 min each) |
| Mutating chat creation | `@mutating` | creates a real chat in the **Automation Project** and runs the agent (minutes each) |

#### Test tags

CI picks its suites by **tag**, so **tag every new test that triggers AI answers
(`@ai`) or creates data (`@mutating`)**. An untagged test is treated as a cheap
read-only check and runs on every push. Tag a whole spec on its `describe`, or a
single test:

```ts
test.describe('Coach Me answers — ...', { tag: '@ai' }, () => { /* ... */ });
test('should create a ... chat', { tag: '@mutating' }, async ({ page }) => { /* ... */ });
```

Select by tag locally with `--grep` / `--grep-invert`, or use the shortcuts:

```bash
npm run test:smoke      # no @ai, no @mutating (what every push runs)
npm run test:nightly    # everything except @mutating
npm run test:ai         # only @ai
npx playwright test --list --grep @ai   # see what a tag selects
```

#### Known product issues

Tests that fail because of a known **product** bug on staging are marked expected to
fail, so the run stays green and a new regression stands out. The issues are listed in
[tests/support/knownIssues.ts](tests/support/knownIssues.ts); the HTML report shows a
`known issue` annotation on each affected test. Once the bug is fixed, the test
**passes unexpectedly and turns red**. Delete its marker then. Expected failures are not
retried.

- `expectFailureFromKnownIssue(issue)`: the whole test is expected to fail. Use it when
  the test checks only the affected behaviour, e.g. one test per prompt.
- `expectKnownIssueStillPresent(issue, observed)`: tolerates only the specific symptom
  and keeps every other check hard. Use it in a test that checks several things, e.g.
  the Personal Digest refresh test, which tolerates only the known 504 from
  `refresh_news`. If the symptom is not observed, the test fails with "looks fixed".
- `knownContentGap` (an option of `askAndCheckAnswer` in
  [tests/support/coachMeAnswers.ts](tests/support/coachMeAnswers.ts)): for a symptom that
  is **not deterministic**, such as the FFA "Service Catalogue entry not loaded" decline,
  which appears on different prompts and in different words from run to run. An answer
  matching `CONTENT_GAP` is annotated with the issue instead of failing; an answer that
  doesn't match records nothing. Every other check stays hard. **There is no automatic
  "looks fixed" signal**: once the bug is fixed the annotation simply stops appearing, so
  check the report for it before deleting the entry.

Per-prompt markers for the FFA/Opportunities answer specs live in
`OPPORTUNITY_PROMPT_KNOWN_ISSUES` (also in `coachMeAnswers.ts`). They are keyed by prompt
**text**, so adding or removing a prompt cannot shift a marker onto the wrong question,
and a marker whose prompt no longer exists stops the spec from loading.

#### Failure screenshots

The shared window means Playwright's own `screenshot: 'only-on-failure'` never fires, so
an automatic fixture in [tests/support/fixtures.ts](tests/support/fixtures.ts) attaches
a **screenshot**, the **URL** and an **ARIA snapshot** (a text tree of the page) of each
open window to every failing test in the HTML report. Set `FAILURE_ARTIFACTS=off` to
disable them.

The staging backend is slow and all credentialed tests share one account, so the
whole suite runs single-worker (`workers: 1`, `fullyParallel: false`). Don't override
it with `--workers`.

### One browser window per run

A run opens the browser **once** and every test drives that same window: handy when
watching a headed run, and much lighter on the shared staging account. This is done
with worker-scoped `context`/`page` fixtures in
[tests/support/fixtures.ts](tests/support/fixtures.ts); the login happens in that same
window, so there is no `globalSetup`.

- The SSO login-page specs need a logged-out page, so they take `anonPage` instead of
  `page`. That is a second window in the **same** browser, created only when those
  specs run.
- Playwright discards a worker after a test failure, so a failing run reopens the
  window for the remaining tests (the saved session is reused, no second login).
- The AI answer suites run all prompts of a modal in **one** test (one step per
  prompt), so a failing prompt doesn't relaunch the browser for every remaining one.

### Timeouts

The default test timeout is **120 s** and the `expect` timeout **20 s**, to absorb the
slow staging backend. Long flows raise their own limit with `test.setTimeout()` (agent
chat creation allows up to 8 minutes).

### Type-checking

```bash
npm run typecheck
```

Playwright strips TypeScript types without checking them, so CI runs this before the
tests.

---

## Continuous Integration (GitHub Actions)

CI is defined in [.github/workflows/playwright.yml](.github/workflows/playwright.yml).
It runs on Ubuntu with bundled **Chromium**, headless, Node 24, single worker, and a
90-minute job timeout.

| Trigger | Suite | What runs |
|---------|-------|-----------|
| push / PR to `main` | **smoke** | Everything except AI answer suites and mutating tests (~10 min) |
| nightly, `7 21 * * *` UTC (23:07 Romania winter time) | **nightly** | Everything non-mutating, AI answer suites included (`--max-failures=20`) |
| manual (`workflow_dispatch`) | choose one | `smoke` \| `answers` \| `nightly` \| `full` \| `coach-me` |

- `answers` runs only the AI answer suites (`--max-failures=10`); `full` runs
  everything, including the mutating chat-creation tests; `coach-me` runs
  `npm run test:coach-me:everything`.
- Retries are 2 for smoke/full and 1 for nightly/answers, since a failing AI-answer
  attempt costs minutes.
- The run type-checks the code (`npm run typecheck`) before installing the browser.
- The run **fails immediately** if the credential secrets are missing, instead of
  passing with every test skipped.
- Reporters on CI: `github` (inline annotations), `list` (failures streamed live, so a
  cancelled run still shows what broke) and `html`.
- The HTML report is always uploaded as an artifact (`playwright-report-<run_id>`,
  kept 14 days), even on timeout.
- Only one run per ref at a time; a newer push cancels the older run.

GitHub cron is always UTC. Switch the schedule to `7 20 * * *` at the March clock
change to stay on 23:07 Romania time, and back to `7 21 * * *` in October. The minute
is deliberately not `:00`: GitHub's scheduler is busiest at the top of the hour, and
the old `0 20` slot started 3-6 hours late.

### Required repository secrets

Add these under **Settings → Secrets and variables → Actions**:

| Secret | Value |
|--------|-------|
| `AICOACH_EMAIL` | optional: `@insight.com` SSO account (defaults to `DEFAULT_SSO_EMAIL`) |
| `AICOACH_PASSWORD` | **required**: that account's Microsoft password |

They are mapped to the `EMAIL` / `PASSWORD` environment variables the suite reads;
the password is never stored in the repository. A runner cannot answer a passkey or
MFA prompt: if Entra ID demands MFA for the account, the run stops at login with an
`AuthBlockedError` that says so. Unattended runs need an account excluded from MFA.

---

## Project structure

```
.
├── pages/                              # Page Object Model
│   ├── LoginPage.ts                    # PropelAuth "Sign in with SSO" screen + full SSO login
│   ├── MicrosoftLoginPage.ts           # Microsoft Entra ID sign-in screens (passkey, password, MFA, stay signed in)
│   ├── SalesCoachPage.ts               # Authenticated app shell + Sales Coach page, sidebar projects/chats
│   ├── DraftChatPage.ts                # Project view (agent cards) and the draft-chat form
│   ├── PersonalDigestPage.ts           # Personal Digest → Daily Digest / Market Trends
│   ├── CustomerValuePortalPage.ts      # Customer list, search, Demo Mode, currency, pagination
│   ├── MyBookBeta.ts                   # My Book (Beta) view: header, view switcher, Demo Mode
│   ├── MyBookTabs.ts                   # My Book (Beta) tab strip: Accounts / Inbox / Dismissed Alerts / Campaign Announcements
│   ├── MyBookAccounts.ts               # My Book (Beta) Accounts tab: "Accounts by priority" table
│   ├── MyBookInbox.ts                  # My Book (Beta) Inbox tab: Alerts & Actions cards, Upcoming events
│   ├── MyBookDismissedAlerts.ts        # My Book (Beta) Dismissed Alerts tab
│   ├── MyBookCampaigns.ts              # My Book (Beta) Campaign Announcements tab
│   ├── MyBookAlertCard.ts              # Alert card reader shared by the Inbox and Dismissed Alerts tabs
│   ├── CustomerAccountPage.ts          # Account detail: KPIs, tabs (Expansion Plan, Opportunities, Account Roadmap, Deep Dive, FFA, …)
│   └── CoachMeModalPage.ts             # Coach Me modal: suggested questions, Ask, answers, Clear chat
├── tests/
│   ├── login-success.spec.ts           # SSO login page (logged-out `anonPage`)
│   ├── sales-coach.spec.ts             # Sales Coach landing + agent chat creation (mutating)
│   ├── downloadAgentResponse.spec.ts   # .docx export of every agent chat in a project
│   ├── personal-digest.spec.ts         # Daily Digest
│   ├── customer-cvp.spec.ts            # Customer Value Portal + account detail
│   ├── myBookBeta.spec.ts              # My Book (Beta) header (cases in features/myBookBeta.feature)
│   ├── myBookAccounts.spec.ts          # My Book (Beta) Accounts tab (same feature file)
│   ├── myBookInbox.spec.ts             # My Book (Beta) Inbox tab (same feature file)
│   ├── myBookDismissedAlerts.spec.ts   # My Book (Beta) Dismissed Alerts tab (same feature file)
│   ├── myBookCampaigns.spec.ts         # My Book (Beta) Campaign Announcements tab (same feature file)
│   ├── coachMeFFA.spec.ts              # FFA Coach Me prompts (read-only)
│   ├── coachMeFFAAnswers.spec.ts       # FFA Coach Me AI answers
│   ├── expansionPlanCoachMe.spec.ts    # Expansion Plan Coach Me prompts (read-only)
│   ├── expansionPlanCoachMeAnswers.spec.ts
│   ├── accountRoadmapCoachMe.spec.ts   # Account Roadmap Coach Me prompts (read-only)
│   ├── accountRoadmapCoachMeAnswers.spec.ts
│   ├── coachMeOpportunities*.spec.ts   # Opportunities Coach Me (answers gated behind RUN_OPPORTUNITIES)
│   ├── fixtures/transcript.txt         # Upload for the Upsell & Cross Sell agent
│   └── support/
│       ├── fixtures.ts                 # ONE browser/window for the whole run, shared `page`, `anonPage`
│       ├── coachMeAnswers.ts           # Shared ask-and-check flow for the Coach Me answer specs
│       └── httpErrors.ts               # watchHttpErrors(): fail on app 4xx/5xx responses
├── support/
│   ├── credentials.ts                  # Credentials read from the environment
│   ├── session.ts                      # Logs in ONCE in the shared window, saves the session
│   └── routes.ts                       # App paths navigated to directly
├── scripts/
│   ├── run-secure.ps1                  # Any spec with a hidden password prompt / credentials.local.json
│   ├── run-sales-coach.ps1             # Sales Coach with a hidden password prompt
│   └── run-personal-digest.ps1         # Personal Digest with a hidden password prompt
├── features/                           # BDD (Gherkin) specification of the flows, one per area
├── playwright.config.ts                # Base URL, env-driven browser/headless/slowMo, single worker, reporters
├── tsconfig.json                       # Type-checking config (Node16, strict)
├── .github/workflows/playwright.yml    # CI
├── .github/agents/                     # AI agent definitions (see below)
├── .mcp.json / .vscode/mcp.json        # Playwright MCP server for Claude Code / VS Code
└── README.md
```

Spec files prefixed with `_` (e.g. `_scratch.spec.ts`) are ignored by the config, so
they can be used for local reconnaissance without ever running in CI.

---

## Architecture & conventions

### Page Object Model
UI structure and locators live in `pages/`; specs stay focused on behavior and
assertions. The app no longer emits `data-sentry-component` hooks, so locators are
anchored on accessible roles, labels, text and structure (`getByRole`, `getByText`,
`getByTestId` where available) rather than brittle CSS. The Microsoft sign-in screens are
the exception: their stable `name` attributes (`loginfmt`, `passwd`) are used.

### Session reuse (log in once)
`support/session.ts` signs in through SSO a single time (in the run's shared window, on
the first test that needs it) and saves the authenticated session to
`playwright/.auth/user.json`. Later runs load that file, so they skip the login
entirely; if the saved session has expired (staging redirects to PropelAuth), it signs in
again and refreshes the file. Credentialed specs therefore start **already
authenticated** and never re-login per test.

### Routes
Direct-navigation paths live in [support/routes.ts](support/routes.ts). The app does
**not** 404 on a stale path; it silently renders the Customer Value Portal list instead,
so a renamed route only shows up as "expected content never appeared". Update the path
there in one place.

### HTTP error watching
Flows that matter call `watchHttpErrors(page)` from
[tests/support/httpErrors.ts](tests/support/httpErrors.ts) and assert the collected list
is empty at the end, so any 4xx/5xx from the AI Coach host fails the test even if the
UI looks fine. Known transient errors can be tolerated (and logged) via `allow`.

### AI answer checks
Answers are non-deterministic prose, so the answer suites assert properties every valid
answer must have: the run completes, the question is echoed verbatim, there is exactly
one answer of substantial length, and no failure marker appears. After each prompt the
chat is cleared so the next one starts from an empty conversation.

### Credential safety in traces
Tracing is **off** (`trace: 'off'`). A Playwright trace captures network request bodies
and DOM snapshots, both of which contain real credentials on the login request and
account data afterwards, so no `trace.zip` / HTML-report artifact can embed them. Set
`TRACE=on` when you need to debug locally: it records one trace for the whole run
(login included). Treat that file as a secret and delete it. The session file
(`playwright/.auth/`) and `credentials.local.json` are gitignored.

### Headed Chrome on Windows
Chromium-based browsers launch with `--disable-gpu` and Windows occlusion detection
turned off. This fixes a headed window that renders **black** on some machines even
though the page is painted. Don't add `--disable-software-rasterizer`; it brings the
blank window back.

---

## AI agents

`.github/agents/` contains three QA-focused agent definitions used for AI-assisted test
work:

- **Agent Generator** generates Playwright specs / page objects from natural-language scenarios
- **Agent Healer** diagnoses failures and fixes flaky tests and broken locators
- **Agent Planner** plans test suites/tiers and CI/CD integration

`.mcp.json` (Claude Code) and `.vscode/mcp.json` (VS Code) wire up the Playwright MCP
server for browser-driven authoring.

---

## Reports

Test runs produce an HTML report in `playwright-report/`:

```bash
npm run report
```

On CI, download the `playwright-report-<run_id>` artifact from the workflow run.

---

## Troubleshooting

| Symptom | Cause / fix |
|---------|-------------|
| `Organization not found` / `PropelAuth has no SSO organization` | The email's domain has no SSO organization. Use an `@insight.com` account (check `AICOACH_EMAIL` on CI). |
| `Microsoft rejected the password` | Wrong `AICoach_MICROSOFT_PASSWORD` / `AICOACH_PASSWORD`. Fix it before re-running; repeated attempts can lock the account. |
| `Microsoft requires multi-factor authentication` (CI) | Entra ID asks for MFA, which a runner cannot answer. Use an account excluded from MFA for unattended runs. |
| `did not return to the app ... waiting for a person` | Nobody approved the Windows Hello / passkey / MFA prompt within 3 minutes. Re-run headed and approve it, or set the password. |
| `Login already failed earlier in this run` | Follows one of the errors above; the first failing test has the real reason. |
| CI fails at "Verify credentials are configured" | The `AICOACH_PASSWORD` repository secret is missing. |
| `page.goto` timeout | Staging responding slowly; navigation uses `waitUntil: 'domcontentloaded'`, and re-running usually clears it. |
| Page loads but expected content never appears | Possibly a renamed route: the app falls back to the portal list instead of 404. Check [support/routes.ts](support/routes.ts). |
| Flaky failures when running in parallel | Shared staging account + slow backend. The config pins the run to one worker; don't override it with `--workers`. |
| A second browser window appears mid-run | Playwright discards the worker after a test failure and reopens the window; the login-form specs also use their own logged-out window. |
| Headed Chrome window is black | GPU/occlusion issue on Windows; the config's launch flags handle it. Make sure you haven't added `--disable-software-rasterizer`. |
| Run is too slow to watch / too slow overall | Tune `SLOWMO` (e.g. `SLOWMO=0`), or run `HEADLESS=true`. |
| `coachMeOpportunitiesAnswers.spec.ts` reports every test as skipped | It is gated behind `RUN_OPPORTUNITIES`; use `npm run test:opportunities:answers`. CI sets it automatically, so on CI this means something else. |
| An answer is reported as usable but is clearly cut off | `waitForAnswer()` infers completion from settled text + an idle Coach API. If the log warns that calls were still in flight, raise `ANSWER_NETWORK_GRACE_MS` / `ANSWER_STABLE_POLLS` in [pages/CoachMeModalPage.ts](pages/CoachMeModalPage.ts). |
