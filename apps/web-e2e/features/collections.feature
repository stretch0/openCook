Feature: Collections

  Background:
    Given I am signed in as a new cook
    And I have recipes "Fish pie", "Lentil soup" and "Chilli"

  Rule: WHEN a cook puts recipes in a collection, THE SYSTEM SHALL show it as a shelf on their recipes, with how many recipes it holds
    @baseline
    Scenario: Starting a collection from a recipe
      Given I have no collections
      Then my recipes have no shelves
      When I add "Fish pie" to a new collection "Weeknight"
      And I add "Lentil soup" and "Chilli" to "Weeknight"
      Then my recipes have a shelf "Weeknight" with "3 recipes"

  Rule: THE SYSTEM SHALL keep a collection's recipes in the order the cook chooses
    @baseline
    Scenario: Reordering and taking one out
      Given a collection "Weeknight" with "Fish pie", "Lentil soup" and "Chilli"
      When I open the collection "Weeknight"
      And I move "Chilli" up
      Then the collection lists "Fish pie", "Chilli" and "Lentil soup"
      When I take "Lentil soup" out
      And I reload the page
      Then the collection lists "Fish pie" and "Chilli"

  Rule: WHEN a cook renames a collection, THE SYSTEM SHALL show the new name
    @baseline
    Scenario: Renaming
      Given a collection "Weeknight" with "Fish pie"
      When I open the collection "Weeknight"
      And I rename it to "Quick suppers"
      Then I see the collection "Quick suppers"

  Rule: WHEN a cook deletes a collection, THE SYSTEM SHALL keep the recipes that were in it
    @baseline
    Scenario: Deleting a collection
      Given a collection "Weeknight" with "Fish pie" and "Lentil soup"
      When I open the collection "Weeknight"
      And I delete the collection
      Then my recipes have no shelves
      And I see the recipe "Fish pie" in the list
      And I see the recipe "Lentil soup" in the list
