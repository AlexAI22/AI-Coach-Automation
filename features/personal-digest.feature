# BDD specification for the Personal Digest → Daily Digest flows automated in
# tests/personal-digest.spec.ts. These scenarios document the behaviour in
# Given/When/Then form; the Playwright spec is the executable implementation.
#
# Preconditions shared by every scenario:
#  - The session is authenticated ONCE per run and reused
#    (tests/support/fixtures.ts + support/session.ts), so no scenario logs in
#    or out. There is no global-setup any more: the login happens in the single
#    browser window the whole run shares.
#  - The base URL is the staging tenant (https://stage-aicoach.insight.com).
#  - The first-run "Welcome to AI Coach" personalisation modal is dismissed
#    before any interaction, as it overlays the page and intercepts clicks.

Feature: Personal Digest - Daily Digest
  As an authenticated AI Coach user
  I want to view my Daily Digest
  So that I can quickly see relevant news, KPIs and suggested talking points

  Background:
    Given I have an authenticated AI Coach session
    And I open the Daily Digest page

  Scenario: Load the Daily Digest page with header and tabs
    Then the page URL should match "/personal-digest/daily-digest"
    And the "Personal Digest" heading should be visible
    And the digest description should be visible
    And the "Daily Digest" tab should link to "/personal-digest/daily-digest"
    And the "Market Trends" tab should link to "/personal-digest/market-trends"
    And the "About Personal Digest" control should be visible
    And no HTTP 4xx or 5xx errors should have occurred while the page loaded

  Scenario: Show the KPI summary cards
    Then the KPI summary should be visible
    And it should show an "Active Accounts" card
    And it should show a "Tracked Industries" card
    And each KPI card should display a numeric value

  Scenario: Render Featured News with a consistent count and valid links
    Then the Featured News section should be visible
    And the "N articles" counter should equal the number of news items shown
    And exactly one news item should be flagged as the "TOP STORY"
    And every news item should show a relevance badge reading "HIGH", "MEDIUM" or "LOW"
    And every news item title should link to an external source
    And every news link should open in a new tab with rel "noopener"

  Scenario: Render ranked Suggested Talking Points
    Then the Suggested Talking Points section should be visible
    And at least one talking point should be shown
    And each talking point should be ranked in order (#1, #2, ...)
    And each talking point should have a title and a body
    And each talking point should have a "Copy talking point" button

  Scenario: Copy a talking point to the clipboard
    Given I dismiss the "Welcome to AI Coach" modal if it is shown
    When I click the "Copy talking point" button on the first talking point
    Then the clipboard should contain non-empty text

  Scenario: Navigate to Market Trends and back to Daily Digest
    Given I dismiss the "Welcome to AI Coach" modal if it is shown
    When I click the "Market Trends" tab
    Then the page URL should match "/personal-digest/market-trends"
    And the "Personal Digest" heading should still be visible
    When I click the "Daily Digest" tab
    Then the page URL should match "/personal-digest/daily-digest"
    And the Featured News section should be visible

  @slow @ai
  Scenario: Refresh the digest without HTTP errors
    Given I dismiss the "Welcome to AI Coach" modal if it is shown
    And the "Refresh Digest" button is enabled
    When I click "Refresh Digest"
    Then the button should read "Refreshing…" and be disabled while the digest regenerates
    And the digest should regenerate (about 3 minutes on staging) and the button reads "Refresh Digest" and is enabled again
    And the Featured News section should still be visible with at least one item
    And no HTTP 4xx or 5xx errors should have occurred during the refresh

  # Notes:
  #  - Counts are asserted relationally (counter == rendered items) rather than
  #    hard-coded, because the digest content changes over time.
  #  - The staging backend renders sections asynchronously and slowly, so the
  #    automated suite uses a raised (20s) web-first assertion timeout.
  #  - KNOWN PRODUCT ISSUE on staging (tests/support/knownIssues.ts,
  #    personalDigestRefresh504): GET /sc/news_digest/refresh_news runs ~4 min
  #    and the gateway answers HTTP 504. ONLY that 504 is tolerated, and it is
  #    recorded on the report as the known issue. The button, content and every
  #    other HTTP check still fail the scenario. When the 504 stops, the scenario
  #    FAILS with "looks fixed" and the marker is removed then.
  #  - The refresh scenario runs with retries: 0. The 504 is deterministic, so a
  #    retry only repeats a ~4 min request for the same result.
