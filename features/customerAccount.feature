# BDD specification of the customer account page, reached from the Customer
# List (https://stage-aicoach.insight.com/customer-value-portal/customer
# ?id=0009623781&id_type=SourceGGP&id_region=EMEA&from=customers).
#
# The scenarios document the behaviour; tests/customerAccount.spec.ts is the
# executable implementation. Each scenario's @TC-CA-xx tag is also the tag on
# its Playwright test, so one case can be run on its own:
#   npx playwright test customerAccount --grep @TC-CA-05
#
# Page objects: pages/CustomerAccountPage.ts, pages/CustomerListPage.ts and
# pages/infoTooltip.ts (the "More information" tooltips shared by both pages).
#
# Related: features/customers.feature (the Customer List itself) and
# features/customer-cvp.feature (the account TABS, reached by deep link).

@customer-account
Feature: Customer Value Portal - Customer account page
  As an authenticated AI Coach seller
  I want to open a customer from my Customer List
  So that I can review its revenue, sales channels, team and expansion plans

  Preconditions shared by every scenario:
  - The session is authenticated once per run and reused; no scenario logs in.
  - The page is reached the way a user reaches it: Customer List, Demo Mode
    on, display currency GBP, then a click on "Inflexion Buyout V Investments LP".
  - The "Welcome to AI Coach" modal is dismissed automatically whenever it
    shows up.
  - Values are a SNAPSHOT of staging on 4 Dec 2026. Amounts, MoM/YoY trends and
    renewal dates are time-dependent, so each value scenario also checks the
    FORMAT, which holds whatever the figures are.
  - READ-ONLY: "Coach Me", "Send to Salesforce as a Lead", "Connect to
    Salesforce", "Upload Materials" and the other entities in the switcher are
    never clicked. Every section that is expanded or collapsed is put back.

  Background:
    Given I have an authenticated AI Coach session
    And I open "Inflexion Buyout V Investments LP" from the Customer List with Demo Mode on, in GBP

  # ---------------------------------------------------------------------------
  Rule: The header identifies the customer

    @TC-CA-01
    Scenario: Open the account page from the Customer List
      Then the page URL should be "/customer-value-portal/customer"
      And it should carry id "0009623781", id_type "SourceGGP", id_region "EMEA" and from "customers"
      And the account heading should read "Inflexion Buyout V Investments LP"
      And no HTTP 4xx or 5xx errors should have occurred

    @TC-CA-02
    Scenario: Show the breadcrumb, avatar, name and GGP ID
      Then the breadcrumb should read "Customers" > "Inflexion Buyout V Investments LP"
      And the "Customers" crumb should link to "/customer-value-portal/customers"
      And the avatar should show "I"
      And the heading should read "Inflexion Buyout V Investments LP"
      And the ID line should read "GGP ID: 0009623781"

    @TC-CA-03
    Scenario: Show the entity switcher and the currency selector
      Then the entity switcher should show the "GGP" badge and "Inflexion Buyout V Investments LP"
      And the currency selector should offer AUD ($), CAD ($), CHF, CNY (¥), EUR (€), GBP (£), HKD ($), NZD ($), SEK (kr), SGD ($) and USD ($), in that order
      And "GBP (£)" should be selected

    @TC-CA-04
    Scenario: List the account hierarchy in the entity switcher
      When I open the entity switcher
      Then it should list, in order:
        | level   | entity                             | id         |
        | GGP     | Inflexion Buyout V Investments LP  | 0009623781 |
        | GP      | Inflexion Buyout V Investments LP  | 0009623782 |
        | RP      | Inflexion Buyout V Investments LP  | 0009623783 |
        | Sold To | XEIAD Ltd                          | 0010103593 |
        | Sold To | BRITISH ENGINEERING SERVICES       | 0010070003 |
        | Sold To | British Engineering Services Asset | 0010106787 |
      And only the GGP "Inflexion Buyout V Investments LP" (0009623781) should be ticked
      When I close the entity switcher
      Then the switcher should still show the GGP and the URL should still carry id "0009623781"

  # ---------------------------------------------------------------------------
  Rule: The KPI cards summarise the account across all sales channels

    @TC-CA-05
    Scenario Outline: Render the "<kpi>" KPI card
      Then the "<kpi>" card should be shown, in position <position>
      And it should read "Across all sales channels" and have an info icon
      And it should show "<line 1>" and "<line 2>"

      Examples:
        | position | kpi                                            | line 1                          | line 2               |
        | 1        | Total L12M ACR                                 | £269K                           | +15.1% MoM           |
        | 2        | Annual Microsoft Licensing Revenue             | £2.1M                           | +370.6% YoY          |
        | 3        | L12M Booked Insight-Delivered Services Revenue | £11K                            |                      |
        | 4        | Renewal Dates                                  | Majority seat: Mar 2030 (£1.3M) | Next: Dec 2026 (£79) |

    # Formats checked whatever the figures: an amount like "£269K"/"£2.1M", a
    # trend like "+15.1% MoM"/"-3.0% YoY", and renewals like "Mar 2030 (£1.3M)".

    @TC-CA-06
    Scenario Outline: Show the "<icon>" tooltip
      When I hover the "More information" icon of "<icon>"
      Then a tooltip should be shown reading "<tooltip>"
      When I move the mouse away
      Then the tooltip should be hidden

      Examples:
        | icon                                           | tooltip                                                                                                                                                                |
        | Total L12M ACR                                 | 12 calendar months. Total metered usage irrespective of Rebate recognition programs.                                                                                   |
        | Annual Microsoft Licensing Revenue             | Microsoft Spend by a customer in the trailing 12 calendar months. Contains all non-azure spend across both SAP and Direct EA cost.                                     |
        | L12M Booked Insight-Delivered Services Revenue | Total Invoiced Revenue in the last 12 calendar months for manufacturer Insight and material line of business services.                                                |
        | Renewal Dates                                  | Upcoming renewal dates across all sales channels. Majority seat shows the largest renewal by value.                                                                    |
        | Sales Channel Overview                         | Lists out all sales channels for Microsoft with key revenue and renewal metrics. ACR is out of scope for renewals, the renewal value contains the total value up for renewal. |
        | ACR (Sales Channel Overview column)            | Azure Consumed Revenue - total metered usage in the trailing 12 months for the sales channel.                                                                          |

    # The page has exactly these six info icons; the automation also checks no
    # other icon exists untested.

  # ---------------------------------------------------------------------------
  Rule: The Sales Channel Overview breaks the account down by channel

    @TC-CA-07
    Scenario: Render the Sales Channel Overview table
      Then the "Sales Channel Overview" section should be shown
      And its columns should be "Sales Channel", "ACR", "Licensing Rev", "Next Renewal Date" and "Majority Seat Renewal", displayed in upper case
      And the "ACR" column should have an info icon
      And it should list exactly these channels:
        | sales channel                           | acr   | licensing rev | next renewal date | majority seat renewal |
        | Microsoft CSP                           | £370K | £781K         | Dec 2026 (£79)    | Mar 2027 (£532K)      |
        | Microsoft Enterprise Agreement - Direct | £0    | £1.3M         | Mar 2030 (£1.3M)  | Mar 2030 (£1.3M)      |

    @TC-CA-08
    Scenario: Collapse and expand the Sales Channel Overview
      Given the Sales Channel Overview is expanded
      When I click the "Sales Channel Overview" header
      Then the table should collapse to zero height
      When I click the header again
      Then the table should be expanded again with its rows

  # ---------------------------------------------------------------------------
  Rule: The people around the account are listed

    @TC-CA-09
    Scenario: List the Insight Account Team
      Then the "Insight Account Team" card should list exactly:
        | initials | name             | role                     |
        | DF       | David Fitzgerald | Account Owner            |
        | RT       | Rebecca Taylor   | Customer Success Manager |
        | JP       | Joanne Pook      | Customer Success Manager |
      And each member's initials should be the first letters of their first and last name

    @TC-CA-10
    Scenario: Expand and collapse Key Customer Contacts
      Given the "Key Customer Contacts" card is collapsed and shows no content
      When I click its header
      Then it should show its contacts, or "No members available" when there are none
      When I click its header again
      Then it should be collapsed again

    # Inflexion currently shows "No members available".

  # ---------------------------------------------------------------------------
  Rule: The tabs open on the Expansion Plan

    @TC-CA-11
    Scenario: Show the tab strip with Expansion Plan active
      Then the tabs should be, in order:
        | Expansion Plan           |
        | Opportunities            |
        | Account Roadmap          |
        | Renewal Management       |
        | Microsoft Deep Dive      |
        | Microsoft Success Motion |
        | FFA                      |
        | Submission Tracker       |
        | Campaign Announcements   |
      And only "Expansion Plan" should be active
      And an enabled "Upload Materials" button should be shown

    @TC-CA-12
    Scenario: Show the Expansion Plan intro and Salesforce connection state
      Then the intro should read "Plans are automatically generated based on this account's invoiced spend, open pipeline, and AI-driven upsell signals. Each plan is tailored to the account's profile (e.g. cloud-heavy, device-centric, security-focused) and highlights 3–5 strategic growth actions across Microsoft Copilot, AI, Security, and Device as a Service."
      And an enabled Salesforce button should be shown
      And when it reads "Connect to Salesforce" the status should read "Salesforce not connected"
      And when it reads "Disconnect Salesforce" the status should read "Salesforce connected"

    @TC-CA-13
    Scenario: List the Expansion Plan cards
      Then between 3 and 5 plan cards should be listed, as the intro promises
      And every card should have a title
      And an "AI" badge titled "AI-suggested"
      And a "Last updated: DD Mon YYYY" date that is not in the future
      And a description
      And enabled "Send to Salesforce as a Lead", "Coach Me" and "Show AI catalogue mapping" buttons

    # The plans are AI-generated, so their titles and wording are not pinned.
    # KNOWN ISSUE (tests/support/knownIssues.ts, expansionPlanLiteralNewline):
    # every description ends with a literal "\n" shown to the user, e.g.
    # "...worth 55000 USD in vendor funding.\n". The automation tolerates only
    # that symptom and fails once it disappears, so the marker gets removed.

    @TC-CA-14
    Scenario: Show and hide the AI catalogue mapping of a plan
      When I click "Show AI catalogue mapping" on the first plan
      Then the button should read "Hide AI catalogue mapping"
      And the mapping should be titled "AI catalogue mapping" "· matched from Microsoft & Insight offer catalogue"
      And it should list at least one matched offer, each with a "NN% confidence" badge (at most 100%) and a "Rationale:"
      And it should end with "Catalogue match generated by AI based on account signals, consumption data, and Microsoft offer eligibility rules. Review before submitting."
      When I click "Hide AI catalogue mapping"
      Then the mapping should be hidden and the button should read "Show AI catalogue mapping"

  # ---------------------------------------------------------------------------
  Rule: The breadcrumb leads back to the list

    @TC-CA-15
    Scenario: Return to the Customer List via the breadcrumb
      When I click the "Customers" breadcrumb
      Then the page URL should be "/customer-value-portal/customers"
      And the "Customer List" view should be the current view
      And "Inflexion Buyout V Investments LP" should be listed

  # ---------------------------------------------------------------------------
  # OPEN QUESTIONS for the product team (observed Dec 2026, not asserted):
  #  - Total L12M ACR reads £269K, but the Sales Channel Overview ACRs add up
  #    to £370K (£370K + £0), and the Customer List shows MS L12M ACR £370K.
  #    The tooltips differ ("12 calendar months" vs "trailing 12 months"), so
  #    this may be intended; if not, it is a data bug.
  #  - The Customer List shows account team "DW, RT" for this customer; this
  #    page lists DF, RT and JP.
