Feature: Discover recipes and people

  Rule: THE SYSTEM SHALL show a cook who follows them, and let them follow those people back
    @baseline
    Scenario: Following a follower back
      Given a cook called "Danica Lopez" with no public recipes
      And I am signed in as a new cook
      And "Danica Lopez" follows me
      When I open the people I follow and who follow me
      Then I see "Danica Lopez" among my followers
      When I follow "Danica Lopez" back
      Then I see "Danica Lopez" among the cooks I follow

  Rule: WHEN a cook searches recipes in Discover, THE SYSTEM SHALL find other cooks' public recipes, whether or not they follow those cooks
    @baseline
    Scenario: Searching recipes from someone I don't follow
      Given a cook called "Danica Lopez" with a public recipe "Mole"
      And I am signed in as a new cook
      When I search Discover for "Mole"
      Then I see the recipe "Mole" on the page
