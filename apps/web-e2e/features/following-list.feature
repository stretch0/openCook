Feature: Seeing who you follow

  Rule: THE SYSTEM SHALL show a cook everyone they follow, even before those cooks have shared a recipe
    @baseline
    Scenario: Following someone with no recipes yet
      Given a cook called "Danica Lopez" with no public recipes
      And I am signed in as a new cook
      When I search for cooks called "lopez dan"
      And I follow "Danica Lopez" from what I found
      Then I see "Danica Lopez" among the cooks I follow
      And my Following feed says there are no recipes yet from the cooks I follow
