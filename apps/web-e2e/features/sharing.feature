Feature: Sharing a recipe by link

  Background:
    Given I am signed in as a new cook
    And I have a recipe "Weeknight dal" for 2 with ingredients "200 g red lentils"

  Rule: WHEN a cook shares a recipe by link, THE SYSTEM SHALL show it to anyone with the link, scaled as they choose
    @baseline
    Scenario: Someone without an account opens the link
      When I share "Weeknight dal" with anyone who has the link
      And someone without an account opens the link
      Then they see the recipe "Weeknight dal" with "200 g"
      When they make it for 3
      Then they see "300 g"

  Rule: WHEN a cook stops sharing, THE SYSTEM SHALL stop showing the recipe to people with the link
    @baseline
    Scenario: Taking a link back
      Given I've shared "Weeknight dal" with anyone who has the link
      When I stop sharing it
      And someone without an account opens the link
      Then they're told the recipe wasn't found
