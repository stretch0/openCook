Feature: Private and shared lists

  Rule: WHEN a cook makes a new list, THE SYSTEM SHALL show it only to them until they share it with their household
    @baseline
    Scenario: A new list stays private until it's shared
      Given I am signed in as a new cook
      And I've invited Sam into my household, who joined from the link
      When I make a new list "BBQ"
      Then Sam doesn't see the list "BBQ"
      When I share the list "BBQ" with my household
      Then Sam sees the list "BBQ"

  Rule: THE SYSTEM SHALL keep the household's shopping list shared with everyone in it
    @baseline
    Scenario: The shopping list can't be made private
      Given I am signed in as a new cook
      Then the shopping list can't be made private
