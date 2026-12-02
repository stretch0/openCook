Feature: Finding a recipe

  Background:
    Given I am signed in as a new cook
    And I have a recipe "Weeknight dal" tagged "vegan" with ingredients "200 g red lentils"
    And I have a recipe "Chicken fajitas" with ingredients "2 chicken breasts"

  Rule: WHEN a cook searches, THE SYSTEM SHALL find recipes by name, tag or ingredient
    @baseline
    Scenario: Searching by ingredient
      When I search my recipes for "lentil"
      Then I see the recipe "Weeknight dal" in the list
      And I don't see the recipe "Chicken fajitas" in the list

  Rule: WHEN a cook picks filters, THE SYSTEM SHALL show only recipes that match every group, and any choice within a group
    @baseline
    Scenario: Filtering by diet and main ingredient
      When I filter by "Vegan" under "Diet" and "Beans & pulses" under "Main ingredient"
      Then I see "1 recipe"
      And I see the recipe "Weeknight dal" in the list
      And I don't see the recipe "Chicken fajitas" in the list

  Rule: WHILE filters are on, THE SYSTEM SHALL show them, each one removable
    @baseline
    Scenario: Seeing and removing a filter
      When I filter by "Vegan" under "Diet"
      Then the Filter button says "1 selected"
      When I remove the filter "Vegan"
      Then I see the recipe "Chicken fajitas" in the list
