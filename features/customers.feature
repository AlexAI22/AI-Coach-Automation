# BDD specification of the Customer Value Portal "Customer List" view
# (https://stage-aicoach.insight.com/customer-value-portal/customers).
#
# The scenarios document the behaviour; tests/customers.spec.ts is the
# executable implementation. Each scenario's @TC-CL-xx tag is also the tag on
# its Playwright test, so one case can be run on its own:
#   npx playwright test customers --grep @TC-CL-09
#
# Page object: pages/CustomerListPage.ts.
#
# Not the same view as features/customer-cvp.feature, which covers the older
# /customer-value-portal list (with a "Success Motion" column) and the account
# detail page.

@customer-list
Feature: Customer Value Portal - Customer List
  As an authenticated AI Coach seller
  I want a list of my Microsoft customers with their channels, revenue and team
  So that I can see who to focus on and open any customer's account

  Preconditions shared by every scenario:
  - The session is authenticated once per run and reused
    (tests/support/fixtures.ts + support/session.ts); no scenario logs in.
  - The base URL is the staging tenant.
  - The "Welcome to AI Coach" modal is dismissed automatically whenever it
    shows up.
  - Demo Mode is enabled, so the list shows the fixed Demo Mode sample set.
    Demo Mode persists across navigation and is shared with My Book (Beta), so
    it is left ON afterwards (the rest of the suite needs it).
  - The "Showing X of Y customers" label renders only once the list endpoint
    has answered, so it is the signal that the page is ready. Reading the Demo
    Mode toggle before that can misreport it as off.
  - READ-ONLY: the account team filter is opened and closed, but no member is
    ever picked.

  Background:
    Given I have an authenticated AI Coach session

  # ---------------------------------------------------------------------------
  Rule: The view is reached from the view switcher and runs in Demo Mode

    @TC-CL-01
    Scenario: Open the Customer List view from the view switcher
      Given I am on the "My Book (Beta)" view
      When I select "Customer List" in the view switcher
      Then the page URL should match "/customer-value-portal/customers"
      And the "Microsoft Customer Insights" heading should be visible
      And the "Customer List" view link should be the current page and link to "/customer-value-portal/customers"
      And the "My Book (Beta)" view link should be visible, not current, and link to "/customer-value-portal/book"
      And no HTTP 4xx or 5xx errors should have occurred while the page loaded

    @TC-CL-02
    Scenario: Enable Demo Mode, or confirm it is already enabled
      Given I am on the Customer List view
      When I make sure Demo Mode is enabled
      Then the "Demo Mode" button should show its active state
      And the button should read "Demo Mode"
      And the sample customers should be listed

    # The button is clicked only when Demo Mode is off - clicking it while it is
    # on would turn it OFF. The report notes which of the two happened.

  # ---------------------------------------------------------------------------
  Rule: The header shows the title and the page controls

    @TC-CL-03
    Scenario: Display the page title and subtitle
      Given I am on the Customer List view with Demo Mode enabled
      Then the heading should read "Microsoft Customer Insights"
      And the subtitle should read "Manage and track your Microsoft customer relationships"

    @TC-CL-04
    Scenario: Offer every display currency
      Given I am on the Customer List view with Demo Mode enabled
      Then the currency selector should be visible
      And it should offer, in order:
        | AUD ($)  |
        | CAD ($)  |
        | CHF      |
        | CNY (¥)  |
        | EUR (€)  |
        | GBP (£)  |
        | HKD ($)  |
        | NZD ($)  |
        | SEK (kr) |
        | SGD ($)  |
        | USD ($)  |
      And the selected currency should read like "GBP (£)" or "CHF"

    @TC-CL-05
    Scenario: Show the search box and the account team filter
      Given I am on the Customer List view with Demo Mode enabled
      Then the search box should be visible, editable and empty
      And its placeholder should read "Search by customer's sold-to, RP, GP, or GGP name or ID number"
      And the account team filter should be visible and enabled
      And it should read "Filter by account team"

    @TC-CL-06
    Scenario: Open and close the account team filter
      Given I am on the Customer List view with Demo Mode enabled
      When I open the account team filter
      Then a search box with the placeholder "Type a name…" should be shown, empty
      And the first option should read "All team members"
      And it should list team members, each with a name and a role
      When I close the account team filter with its toggle
      Then the filter panel should be closed
      And the filter should still read "Filter by account team"

    # The members are the REAL Insight team (~480 people), so none is pinned.
    # Observed: the panel closes on its toggle or a click elsewhere, but NOT on
    # Escape. Not asserted; worth raising with the product team as an
    # accessibility issue.

  # ---------------------------------------------------------------------------
  Rule: The customer table has six documented columns

    @TC-CL-07
    Scenario: Render the six column headers in order
      Given I am on the Customer List view with Demo Mode enabled
      Then the column headers should be, in order:
        | Customer                  |
        | Channel                   |
        | MS L12M Licensing Revenue |
        | MS L12M ACR               |
        | L12M Invoiced Total       |
        | Account Team              |
      And every header should be displayed in upper case
      And every header should have a "More information" icon
      And there should be no "Success Motion" column

    @TC-CL-08
    Scenario Outline: Show the "<column>" tooltip on hover
      Given I am on the Customer List view with Demo Mode enabled
      When I hover the "More information" icon of the "<column>" column
      Then a tooltip should be shown reading "<tooltip>"
      When I move the mouse away
      Then the tooltip should be hidden

      Examples:
        | column                    | tooltip                                                                                                              |
        | Customer                  | Insight SAP GGP - Great Grand Parent account. Used in local SAP instances.                                           |
        | Channel                   | Vendor Sales Channel / Contract form.                                                                                |
        | MS L12M Licensing Revenue | Revenue against Microsoft licensing in the last 12 months across both Direct EA and SAP-billed Microsoft licensing. |
        | MS L12M ACR               | Last 12 months MSFT Azure Consumed revenue.                                                                          |
        | L12M Invoiced Total       | Total Insight invoicing against the customer, inclusive of MSFT Direct Enterprise invoicing                         |
        | Account Team              | Insight RepOwn, Teamed Reps, CSD, and CSM Employees.                                                                 |

    # The tooltips are always in the page, hidden with aria-hidden="true" and
    # opacity 0. Playwright counts opacity 0 as visible, so the automation
    # checks "hidden" through aria-hidden.

  # ---------------------------------------------------------------------------
  Rule: Each customer row shows the customer, channels, amounts and team

    @TC-CL-09
    Scenario: List the Demo Mode customers
      Given I am on the Customer List view with Demo Mode enabled
      And the display currency is "GBP"
      Then exactly 5 customers should be listed, in this order:
        | avatar | customer                          | customer id | channels                                                | licensing revenue | acr   | invoiced total | account team |
        | B      | Ballyvesey Industries Ltd         | 0009626222  | Microsoft CSP                                           | £577K             | £253K | £830K          | DW           |
        | I      | Inflexion Buyout V Investments LP | 0009623781  | Microsoft CSP, Microsoft Enterprise Agreement - Direct  | £2.1M             | £370K | £2.4M          | DW, RT       |
        | S      | Slater & Gordon                   | 0009608953  | Microsoft CSP, Microsoft MPSA                           | £530K             | £96K  | £626K          | JW           |
        | S      | SPORTECH PLC                      | 0009622311  | Microsoft CSP                                           | £191K             | £343K | £534K          | JW           |
        | T      | Tunstall Healthcare               | 0009620780  | Microsoft CAMPUS/SCHOOL/EDUCATIONAL, Microsoft CSP, +2  | £1.5M             | £493K | £2.0M          | DW           |
      And each row should show the ID as "Customer ID: <customer id>"

    # Amounts are converted for display (£577K shows as $773K in USD). If the
    # app moves to live exchange rates, these GBP figures can drift without
    # anything being wrong.

    @TC-CL-10
    Scenario: Format every row consistently
      Given I am on the Customer List view with Demo Mode enabled
      And the display currency is "GBP"
      Then every row's avatar should be the first letter of the customer name
      And every row should show "Customer ID: " followed by 10 digits
      And every row should show 1 or 2 "Microsoft …" channel badges, plus a final "+N" badge when there are more
      And every amount should read like "£577K", "£2.1M" or "£96K"
      And every row should show one or more two-letter account team initials

  # ---------------------------------------------------------------------------
  Rule: The footer counts the customers and pages through them

    @TC-CL-11
    Scenario: Show the count and single-page pagination
      Given I am on the Customer List view with Demo Mode enabled
      Then the label should read "Showing 5 of 5 customers"
      And the number shown should equal the number of rows listed
      And the current page button should read "1"
      And the "First page", "Previous page", "Next page" and "Last page" buttons should be visible and disabled

  # ---------------------------------------------------------------------------
  Rule: Amounts follow the display currency

    @TC-CL-12
    Scenario: Change the currency symbol on every amount
      Given I am on the Customer List view with Demo Mode enabled
      When I select "USD" from the currency selector
      Then the selector should read "USD ($)"
      And all 15 amounts should read like "$773K" or "$1.1M"
      When I select "GBP" from the currency selector
      Then the selector should read "GBP (£)"
      And "Ballyvesey Industries Ltd" should show "£577K", "£253K" and "£830K" again

  # ---------------------------------------------------------------------------
  Rule: A row opens the customer's account

    @TC-CL-13
    Scenario: Open the account page when a row is clicked
      Given I am on the Customer List view with Demo Mode enabled
      When I click the "Ballyvesey Industries Ltd" row
      Then the page URL should be "/customer-value-portal/customer" with id "0009626222", id_type "SourceGGP" and from "customers"
      And the account heading should read "Ballyvesey Industries Ltd"
