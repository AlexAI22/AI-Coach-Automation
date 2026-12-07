# BDD specification of the Opportunities tab of the customer account page
# (https://stage-aicoach.insight.com/customer-value-portal/customer
# ?id=0009623781&id_type=SourceGGP&id_region=EMEA&from=customers).
#
# The scenarios document the behaviour; tests/opportunitiesTab.spec.ts is the
# executable implementation. Each scenario's @TC-OPP-xx tag is also the tag on
# its Playwright test, so one case can be run on its own:
#   npx playwright test opportunitiesTab --grep @TC-OPP-03
#
# Page objects: pages/OpportunitiesTab.ts and pages/CustomerAccountPage.ts.

@opportunities-tab
Feature: Customer Value Portal - Opportunities tab
  As an authenticated AI Coach seller
  I want to review a customer's opportunities on its account page
  So that I can see the Microsoft Success Engine roadmap and all open pipeline

  Preconditions shared by every scenario:
  - The session is authenticated once per run and reused; no scenario logs in.
  - The account page is opened by deep link, with Demo Mode on and GBP.
  - The "Welcome to AI Coach" modal is dismissed automatically.
  - Values are a SNAPSHOT of staging on 7 Dec 2026. Opportunities move between
    horizons as their close dates pass, so a data-only mismatch means the
    snapshot needs refreshing.
  - Which view is active on load is not fixed; scenarios pick their view.
  - READ-ONLY: "Edit in Salesforce" is never clicked (only its link is
    checked). Every card that is expanded is collapsed again.

  Background:
    Given I have an authenticated AI Coach session
    And I open the account page of "Inflexion Buyout V Investments LP" by deep link
    And I open the "Opportunities" tab

  @TC-OPP-01
  Scenario: Open the Opportunities tab with both views in the switcher
    Then the URL should carry id "0009623781", id_type "SourceGGP", id_region "EMEA" and from "customers"
    And the "Opportunities" tab should be active
    And the switcher should read "Microsoft Success Engine - Roadmap Opportunities", "All Opportunities"
    And exactly one of the two views should be active
    And no HTTP 4xx or 5xx errors should have occurred

  @TC-OPP-02
  Scenario: Show the Microsoft Success Engine - Roadmap Opportunities view text
    When I select "Microsoft Success Engine - Roadmap Opportunities"
    Then "All Opportunities" should not be active
    And the label should read "Showing opportunities as of <d Mon yyyy>"
    And "Next best actions" should read "No next best actions for this customer right now."
    And the sections should be "Now" and "Completed", each with a "Collapse" button
    And "Now" should read "1 opportunity · in pursuit this quarter"
    And its only card should read "ICAT - Security Consultation following CSAT", "Stage: Proposal", "Close: 25 Feb 2027", collapsed
    And "Completed" should read "0 opportunities · closed" and "No completed opportunities yet."

  @TC-OPP-03
  Scenario: Show the details of the Microsoft Success Engine "Now" opportunity
    Given the "Microsoft Success Engine - Roadmap Opportunities" view is selected
    When I expand "ICAT - Security Consultation following CSAT"
    Then the details should read, in order:
      | Opportunity ID: 006TP00000PL0hmYAD |
      | Campaign: 2026_Project Paddington  |
      | Forecast Category: Best Case       |
      | Sales Cycle: Unknown               |
      | Probability: In Process            |
      | Date Modified: 19 Nov 2026         |
      | Estimated Revenue: £5,000          |
      | Estimated GP: £2,500               |
    And "Latest note" should read "11/23 - E5 commercials now shared, Looking to book time in with BES ..."
    And "Priority:" should be "Resilience"
    And "Tasks · Read only" should read "No tasks for this opportunity."
    And "Edit in Salesforce" should link to the opportunity in Salesforce, in a new tab
    And "Edit in Qorus" and "View Offer Collateral" should be disabled
    And "Recent activity" "From Salesforce" should list 2 "BES x Insight Sync" emails with an "<n>d ago" age and the full email body
    And the card is collapsed again afterwards

  @TC-OPP-04
  Scenario: Show the first "Now" opportunity on All Opportunities
    When I select "All Opportunities"
    Then the first "Now" card should read "CSP fees q4", "Stage: Closing", "Close: 31 Dec 2026", collapsed
    When I expand it
    Then the details should read, in order:
      | Opportunity ID: 006TP00000QdOQ5YAN |
      | Forecast Category: Commit          |
      | Sales Cycle: Sales Generated       |
      | Probability: In Process            |
      | Date Modified: 01 Dec 2026         |
      | Estimated Revenue: £95,000         |
      | Estimated GP: £11,400              |
    And "Latest note" should read "PO in."
    And "Priority:" should be "Resilience"
    And "Tasks · Read only" should read "No tasks for this opportunity."
    And "Edit in Salesforce" should link to the opportunity in Salesforce, in a new tab
    And "Edit in Qorus" and "View Offer Collateral" should be disabled
    And "Recent activity" should read "No recent activity for this opportunity."
    And the card is collapsed again afterwards
