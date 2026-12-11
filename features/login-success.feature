# BDD specification for the login-page flows automated in
# tests/login-success.spec.ts. These scenarios document the behaviour in
# Given/When/Then form; the Playwright spec is the executable implementation.
#
# Email/password login is switched off on PropelAuth (staging tenant
# AICOACH-STAGING): every visit to the login page lands on "Sign in with SSO"
# (/en/login_sso). An @insight.com email is handed over (SAML) to Microsoft
# Entra ID, tenant "Insight Single Sign on".
#
# These are logged-out tests and need no credentials. They take the "anonPage"
# fixture rather than the shared authenticated page: a SECOND window in the same
# browser, created only when these scenarios run, with cookies cleared between
# them (tests/support/fixtures.ts).

Feature: Login (SSO)
  As a visitor of the AI Coach app
  I want to be sent to my organization's single sign-on
  So that I sign in with my Insight Microsoft account

  Background:
    Given I am on the AI Coach login page

  Scenario: Redirect a logged-out visitor to the Sign in with SSO page
    Then the URL matches "/login_sso"
    And the "Sign in with SSO" heading is visible
    And the text "Enter your organization email address to sign in." is visible
    And the Email field (type "email") is visible
    And the "Continue" button is visible

  Scenario: Stay on the SSO page when Continue is pressed with no email
    When I press "Continue" with the Email field empty
    Then the URL still matches "/login_sso"
    And the Email field is still visible
    And no "Organization not found" error is shown

  Scenario: Block a malformed email with the browser validation
    When I submit the email "not-an-email"
    Then the URL still matches "/login_sso"
    And the Email field is reported invalid by the browser

  Scenario: Report "Organization not found" for a domain without SSO
    When I submit the email "invalid@test.com"
    Then the error "Organization not found" is visible
    And the Email field is marked aria-invalid
    And the URL still matches "/login_sso"

  Scenario: Hand an @insight.com email over to Microsoft Entra ID
    When I submit the email "sso-routing-check@insight.com"
    Then the URL is the Microsoft Entra ID SAML sign-in (login.microsoftonline.com/<tenant>/saml2)
    And Microsoft's email box is pre-filled with "sso-routing-check@insight.com"

  # Notes:
  #  - The hand-off scenario stops at Microsoft's email box, so it uses an
  #    address that only has to carry the SSO domain; no real account signs in.
  #  - The PropelAuth email field re-renders right after the first keystroke and
  #    can drop the leading characters, so the page object re-fills it until the
  #    value sticks before pressing Continue.
  #  - The credentialed SSO login runs once per run in support/session.ts
  #    (PropelAuth -> Microsoft: passkey, or "Use my password" when a password is
  #    set -> optional MFA -> "Stay signed in?"), and sales-coach.spec.ts asserts
  #    the app is reached without logging in again.
