Feature: The cooks you follow

  Rule: THE SYSTEM SHALL show a cook everyone they follow, even before those cooks have shared a recipe
    @baseline
    Scenario: Following someone with no recipes yet
      Given a cook called "Danica Lopez" with no public recipes
      And I am signed in as a new cook
      When I search for cooks called "lopez dan"
      And I follow "Danica Lopez" from what I found
      Then I see "Danica Lopez" among the cooks I follow
      And my Following feed says there are no recipes yet from the cooks I follow

  Rule: WHEN a cook opens someone they follow, THE SYSTEM SHALL show that cook's public recipes, and let them save one to their own recipes
    @baseline
    Scenario: Saving a recipe from a cook I follow
      Given a cook called "Danica Lopez" with a public recipe "Mole"
      And I am signed in as a new cook
      And I follow "Danica Lopez"
      When I open "Danica Lopez" from the cooks I follow
      And I open their recipe "Mole"
      And I save it to my recipes
      Then my recipes include "Mole", saved from "Danica Lopez"

  Rule: WHEN a cook follows more than five cooks, THE SYSTEM SHALL show the five they followed most recently on the Following tab, and link to a page of everyone they follow that they can filter by name
    @baseline
    Scenario: Finding one cook among many I follow
      Given I am signed in as a new cook
      And I follow six cooks, the first being "Danica Lopez"
      When I open the cooks I follow
      Then I see 5 of the cooks I follow and a link to see all 6
      When I see all the cooks I follow
      And I filter them by "danica"
      Then I see only "Danica Lopez" among the cooks I follow
