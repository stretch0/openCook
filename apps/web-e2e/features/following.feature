Feature: Following other cooks

  Background:
    Given a cook "Imogen" with a public recipe "Rye loaf", a link-only recipe "Scones" and a private recipe "Secret soup"
    And I am signed in as a new cook

  Rule: THE SYSTEM SHALL show only a cook's public recipes on their profile and in Discover
    @baseline
    Scenario: Finding a cook through Discover
      When I search Discover for "Rye loaf"
      And I open the profile of the cook who wrote it
      Then I see the cook "Imogen"
      And I see the recipe "Rye loaf" on the page
      And I don't see "Scones" or "Secret soup"

  Rule: WHEN a cook follows another, THE SYSTEM SHALL put that cook's public recipes in their Following feed, and nothing else of theirs
    @baseline
    Scenario: Following a cook
      When I follow "Imogen"
      Then Imogen's profile says "1 follower"
      And my Following feed has "Rye loaf"
      And my Following feed doesn't have "Scones" or "Secret soup"

  Rule: WHEN a cook unfollows another, THE SYSTEM SHALL take that cook's recipes out of their feed
    @baseline
    Scenario: Unfollowing
      Given I follow "Imogen"
      When I unfollow "Imogen"
      Then my Following feed is empty

  Rule: THE SYSTEM SHALL let a cook see who follows them, and not let anyone follow themselves
    @baseline
    Scenario: Seeing a follower
      Given I follow "Imogen"
      Then Imogen sees me among her followers
      And my own profile has no Follow button
