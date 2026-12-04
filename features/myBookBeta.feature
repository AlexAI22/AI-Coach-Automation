# BDD specification of the Customer Value Portal "My Book (Beta)" page
# (https://stage-aicoach.insight.com/customer-value-portal/book).
#
# The scenarios document the behaviour; the Playwright specs are the executable
# implementation:
#
#   Rule                          Spec                                  Cases
#   Header                        tests/myBookBeta.spec.ts              TC-MB-01 … 04
#   Accounts tab                  tests/myBookAccounts.spec.ts          TC-MB-05 … 13
#   Inbox tab                     tests/myBookInbox.spec.ts             TC-MB-14 … 16
#   Dismissed Alerts tab          tests/myBookDismissedAlerts.spec.ts   TC-MB-17 … 18
#   Campaign Announcements tab    tests/myBookCampaigns.spec.ts         TC-MB-19 … 21
#
# Each scenario's @TC-MB-xx tag is also the tag on its Playwright test, so one
# case can be run on its own:
#   npx playwright test myBook --grep @TC-MB-03
#
# Page objects: pages/MyBookBeta.ts (header), MyBookTabs.ts, MyBookAccounts.ts,
# MyBookInbox.ts, MyBookDismissedAlerts.ts, MyBookCampaigns.ts and
# MyBookAlertCard.ts (the alert card shared by Inbox and Dismissed Alerts).

@my-book
Feature: Customer Value Portal - My Book (Beta)
  As an authenticated AI Coach seller
  I want one page showing my book of accounts with their alerts and campaigns
  So that I know which accounts need attention and what to do next

  Preconditions shared by every scenario:
  - The session is authenticated once per run and reused
    (tests/support/fixtures.ts + support/session.ts); no scenario logs in.
  - The base URL is the staging tenant.
  - The "Welcome to AI Coach" modal can appear anywhere from ~2s to ~16s after
    load, so it is dismissed automatically whenever it shows up.
  - Demo Mode persists across navigation and is shared with the Customer List,
    so it is left ON afterwards (the rest of the suite needs it).
  - READ-ONLY: nothing that changes data is ever clicked - "Dismiss",
    "Restore to inbox", "Re-open", "Add comment" / "Comments" - nor "Coach Me",
    which starts an AI session.
  - The Inbox, Dismissed Alerts and Campaign Announcements feeds are LIVE data,
    so only their first three items are checked, and only for being displayed
    in the expected format, never for their content.

  Background:
    Given I have an authenticated AI Coach session

  # ---------------------------------------------------------------------------
  Rule: The header identifies the user, the book and its controls

    # The book scope "Books, EMEA" belongs to the staging account; the spec
    # reads it from MY_BOOK_SCOPE when run with a different account.

    @TC-MB-01
    Scenario: Open the My Book (Beta) view from the view switcher
      When I open "/customer-value-portal/book"
      And I select "My Book (Beta)" in the view switcher
      Then the page URL should match "/customer-value-portal/book"
      And the "My Book (Beta)" heading should be visible
      And the "My Book (Beta)" view link should be the current page and link to "/customer-value-portal/book"
      And the "Customer List" view link should be visible, not current, and link to "/customer-value-portal/customers"
      And no HTTP 4xx or 5xx errors should have occurred while the page loaded

    @TC-MB-02
    Scenario: Enable Demo Mode, or confirm it is already enabled
      Given I am on the My Book (Beta) view
      When I make sure Demo Mode is enabled
      Then the "Demo Mode" button should show its active state
      And the button should read "Demo Mode"

    # The button is clicked only when Demo Mode is off - clicking it while it is
    # on would turn it OFF. The report notes which of the two happened.

    @TC-MB-03
    Scenario: Display the title, owner, scope, GGP count and data-level note
      Given I am on the My Book (Beta) view with Demo Mode enabled
      Then the heading should read "My Book (Beta)"
      And the subtitle should consist of three parts separated by "·"
      And the first part should be the logged-in user's email
      And the second part should be the book scope "Books, EMEA"
      And the third part should read "GGPs in your book" preceded by a positive whole number
      And the GGP count should be shown in bold
      And the note "All data displayed at GGP-level" should be visible

    # The GGP count is not pinned (5 on the staging account today): "Customize
    # book" adds and removes accounts, so it changes legitimately. The value
    # seen is recorded in the HTML report.

    @TC-MB-04
    Scenario: Display the header controls with their labels
      Given I am on the My Book (Beta) view with Demo Mode enabled
      Then the "Display currency" selector should be visible with a currency selected
      And it should offer "GBP", "USD" and "EUR"
      And the "Demo Mode" button should be visible
      And the "Customize book" button should be visible and enabled
      And the hint "Add or remove accounts from your view" should be visible

  # ---------------------------------------------------------------------------
  Rule: The Accounts tab lists the book's accounts by priority

    # - Every scenario starts from a fresh load of the page.
    # - The table shows loading placeholder rows for ~5-15s; "loaded" means real
    #   account rows (with a name button) have replaced them.

    Background:
      Given I am on the My Book (Beta) view with Demo Mode enabled
      And the accounts table has loaded

    @TC-MB-05
    Scenario: Show the four tabs with Accounts selected by default
      Then the tabs "Accounts", "Inbox", "Dismissed Alerts" and "Campaign Announcements" should be shown in that order
      And only "Accounts" should be selected
      And the selected tab should be drawn in the accent colour "rgb(212, 14, 140)"
      And any tab count badge that is shown should be a whole number labelled "N alerts"

    # Badges load after the tabs and are absent when there is nothing to count,
    # so only the badges that are present are checked.

    @TC-MB-06
    Scenario: Show "Accounts by priority" with counts matching the rows and the book
      Then the "Accounts by priority" heading should be visible
      And the "N shown" label should equal the number of account rows
      And in the "Showing X of Y customers" label X should equal the number of account rows
      And Y should equal the GGP count in the page header
      And the current page should be "1" with "First page" and "Previous page" disabled
      And when every account fits on one page "Next page" and "Last page" should be disabled
      And no HTTP 4xx or 5xx errors should have occurred

    @TC-MB-07
    Scenario: Show all ten sortable column headers, unsorted
      Then the table should show these columns in this order:
        | column                    |
        | Account                   |
        | Motion                    |
        | Escalations               |
        | Unread Alerts             |
        | Next Cadence Call         |
        | Last Contact              |
        | Sales Channel(s)          |
        | CloudCare Renewal         |
        | Annual MSFT Licensing Rev |
        | Total L12M ACR            |
      And every column header should have a sort button
      And no column should be sorted

    @TC-MB-08
    Scenario: Render every account row with well-formed values
      Then every account row should have 10 cells
      And every account row should show these values:
        | column                    | expected                                                       |
        | Account                   | a name, a 10-digit ID, and a red badge equal to Unread Alerts  |
        | Motion                    | not empty                                                      |
        | Escalations               | a whole number                                                 |
        | Unread Alerts             | a whole number                                                 |
        | Next Cadence Call         | not empty                                                      |
        | Last Contact              | not empty ("—" when there is no value)                         |
        | Sales Channel(s)          | at least one channel                                           |
        | CloudCare Renewal         | not empty ("—" when there is no value)                         |
        | Annual MSFT Licensing Rev | "—" or an amount in the selected currency, e.g. "£1.5M"        |
        | Total L12M ACR            | "—" or an amount in the selected currency, e.g. "£577K"        |
      And each red badge should be labelled "N unread alerts" for screen readers

    @TC-MB-09
    Scenario: List accounts by priority
      Then the accounts should be ordered by escalations, then by unread alerts, highest first

    # ASSUMPTION to confirm with product: "priority" = most escalations first,
    # then most unread alerts. Every account has 0 escalations today, so this
    # effectively checks the Unread Alerts order (38, 26, 23, 20, 20).

    @TC-MB-10
    Scenario Outline: Sort by <column> and reverse on the second click
      When I click the "<column>" column header
      Then the "<column>" column should be sorted <first click> and the rows ordered accordingly
      And every other column should be unsorted
      And the same accounts should still be listed
      When I click the "<column>" column header again
      Then the "<column>" column should be sorted <second click> and the rows ordered accordingly

      Examples:
        | column                    | first click | second click |
        | Account                   | ascending   | descending   |
        | Unread Alerts             | descending  | ascending    |
        | Annual MSFT Licensing Rev | descending  | ascending    |
        | Total L12M ACR            | descending  | ascending    |

    # Measured: names sort case-insensitively (a mixed-case name sorts among
    # upper-case ones by letter, not by character code), money sorts by value
    # (£2.08M > £1.5M > £577K, not as text), and tied rows keep their relative
    # order.

    @TC-MB-11
    Scenario: Expand and collapse an account row on click
      When I click a plain cell of the first account row
      Then the row should be expanded
      And the page should not navigate away
      And an "Open alerts for" panel for that account should load with an "N open alerts" heading
      And an "Upcoming events for" panel for that account should load
      When I click the row again
      Then the row should be collapsed
      And both panels should be removed

    # "Open" and "unread" are different counts (e.g. 27 open vs 26 unread for
    # one account), so both are recorded in the report rather than compared.

    @TC-MB-12
    Scenario: Expand with Enter and collapse with Space from the keyboard
      Given the first account row has keyboard focus
      When I press "Enter"
      Then the row should be expanded
      When I press "Space"
      Then the row should be collapsed

    @TC-MB-13
    Scenario: Open the account page from the account name and return via the breadcrumb
      When I click the first account's name
      Then I should be on "/customer-value-portal/customer"
      And the URL should carry the account's ID as "id", "id_type" "SourceGGP", an "id_region" and "from" "book"
      And the account page heading should be the account name
      And the account page should show "GGP ID:" followed by the account's ID
      And the breadcrumb should start with "My Book" linking to "/customer-value-portal/book"
      When I click the "My Book" breadcrumb
      Then I should be back on My Book (Beta) with the account listed

    # Reached from the book, the breadcrumb reads "My Book › account" - not the
    # "Customers" breadcrumb shown when the page is reached from the customer list.

  # ---------------------------------------------------------------------------
  Rule: The Inbox tab shows the alerts and upcoming events for the book

    # - The alert cards take ~20s to load after the tab is opened (a spinner
    #   holds their place); the Inbox count badge appears only once they have.
    # - Live data: only the first three alert cards are checked, for format.

    Background:
      Given I am on the My Book (Beta) view with Demo Mode enabled

    @TC-MB-14
    Scenario: Switch to the Inbox tab
      When I click the "Inbox" tab
      Then "Inbox" should be the only selected tab, drawn in the accent colour
      And the URL should still be "/customer-value-portal/book"
      And the "Accounts by priority" table should no longer be shown
      And the "Alerts & Actions" and "Upcoming events" sections should be shown

    @TC-MB-15
    Scenario: Display the first 3 Alerts & Actions cards
      Given I am on the Inbox tab
      When the alerts have loaded
      Then the heading should read "Alerts & Actions" followed by a count badge
      And each of the first 3 alert cards should be displayed with:
        | part                      | expected                                       |
        | account name              | not empty                                      |
        | category pill             | not empty                                      |
        | severity                  | Critical, High, Medium or Low                  |
        | age                       | "· N<unit> ago", e.g. "· 12h ago"              |
        | tag                       | optional; reads "New" when present             |
        | alert label               | "Alert:"                                       |
        | action pill               | not empty                                      |
        | Open customer detail page | an enabled button                              |
        | Dismiss                   | an enabled button (never clicked)              |
        | comment toggle            | "Add comment" or "N comment(s)", collapsed     |

    # KNOWN PRODUCT ISSUE (tests/support/knownIssues.ts: inboxAlertEmptyDescription):
    # some alerts show "Alert:" with no description (seen Dec 2026 on an
    # "Account Context" alert with the action "AWS Lifecycle - Churn Risk
    # Mitigation").
    # The feed is live, so such a card is not always among the first three; it
    # is recorded in the report whenever seen instead of failing the run.

    @TC-MB-16
    Scenario: Display the Upcoming events texts
      Given I am on the Inbox tab
      When the Upcoming events panel has loaded
      Then the heading should read "Upcoming events"
      And the subtitle should read "Your activities logged in Salesforce"
      And the "Events to show" filter should show "My events" as selected
      And when there are no events the panel should read "No upcoming events"
      And it should read "Your Salesforce activities will appear here."

  # ---------------------------------------------------------------------------
  Rule: The Dismissed Alerts tab shows the alerts that were dismissed

    # - The heading and the cards appear together ~18s after the tab is clicked.
    # - Live data: only the first three dismissed alerts are checked (fewer if
    #   fewer are listed), for format.

    Background:
      Given I am on the My Book (Beta) view with Demo Mode enabled

    @TC-MB-17
    Scenario: Switch to the Dismissed Alerts tab
      When I click the "Dismissed Alerts" tab
      Then "Dismissed Alerts" should be the only selected tab, drawn in the accent colour
      And the URL should still be "/customer-value-portal/book"
      And the "Dismissed alerts" heading should be shown
      And neither the "Accounts by priority" table nor the "Upcoming events" section should be shown

    # The heading reads "Dismissed alerts" (lower-case "a") while the tab reads
    # "Dismissed Alerts". Asserted as it is today; worth aligning in the UI copy.

    @TC-MB-18
    Scenario: Display the first 3 dismissed alerts
      Given I am on the Dismissed Alerts tab
      When the dismissed alerts have loaded
      Then at least one dismissed alert should be listed
      And each of the first 3 dismissed alerts should be displayed with:
        | part             | expected                                              |
        | account name     | not empty                                             |
        | category pill    | not empty                                             |
        | severity         | Critical, High, Medium or Low                         |
        | age              | "· N<unit> ago", e.g. "· 13h ago"                     |
        | tag              | "Dismissed"                                           |
        | alert label      | "Alert:"                                              |
        | appearance       | dimmed (opacity 0.8)                                  |
        | Restore to inbox | an enabled button, the card's only control (never clicked) |

  # ---------------------------------------------------------------------------
  Rule: The Campaign Announcements tab shows the campaigns for the book

    # - The heading and filters render at once; the cards follow ~9s later.
    # - Live data: only the text is checked - the fixed toolbar labels and the
    #   first three cards' parts, for format. The filters are not clicked.

    Background:
      Given I am on the My Book (Beta) view with Demo Mode enabled

    @TC-MB-19
    Scenario: Switch to the Campaign Announcements tab
      When I click the "Campaign Announcements" tab
      Then "Campaign Announcements" should be the only selected tab, drawn in the accent colour
      And the URL should still be "/customer-value-portal/book"
      And the "Campaign Announcements" heading should be shown
      And the "Accounts by priority" table should no longer be shown

    @TC-MB-20
    Scenario: Display the announcements heading, filters and summary
      Given I am on the Campaign Announcements tab
      When the announcements have loaded
      Then the heading should read "Campaign Announcements"
      And the "Filter announcements" group should show "All", "Active" and "Dismissed"
      And only "All" should be selected
      And a "Refresh" button should be shown
      And the summary should read "Newest first · Showing X of Y" with X no more than Y

    # Observed Dec 2026: the tab badge read 55 while the list said "of 56" -
    # most likely 56 in total, 55 of them active (one is dismissed). Not
    # asserted (display-only scope); worth confirming what the badge counts.

    @TC-MB-21
    Scenario: Display the text of the first 3 announcements
      Given I am on the Campaign Announcements tab
      When the announcements have loaded
      Then each of the first 3 announcement cards should display:
        | part           | expected                                                        |
        | account        | a level-3 heading, not empty                                    |
        | region         | not empty, e.g. "EMEA"                                          |
        | published date | "· Published" and a date, e.g. "· Published 12/4/2026"          |
        | tag            | optional; reads "Dismissed" when present                        |
        | sold-to        | "Sold-to:", a name and a 10-digit ID in brackets                |
        | campaign       | not empty                                                       |
        | buttons        | "Coach Me", "Dismiss" (or "Re-open" when dismissed), "Comments" |
        | comments       | collapsed                                                       |

    # The published date follows the browser locale (12/4/2026 in en-US,
    # 04/12/2026 in en-GB), so either order is accepted.

# Not covered yet: the My Book Summary tiles (and filtering by a tile), the
# announcement filters and Refresh, paging and counts on the alert tabs,
# currency switching, the Customize book dialog, and the Customer List view.
