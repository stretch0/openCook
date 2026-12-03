Feature: Finding cooks to follow

  Rule: WHEN a cook searches by name, THE SYSTEM SHALL show the cooks on their own server whose name matches, to open or follow
    @baseline
    Scenario: Finding someone here by their name
      Given a cook called "Danica Lopez" with a public recipe "Mole"
      And I am signed in as a new cook
      When I search for cooks called "lopez dan"
      Then I find "Danica Lopez", with 1 public recipe
      When I follow "Danica Lopez" from what I found
      Then my Following feed has "Mole"

  Rule: WHERE a cook has chosen not to be found, THE SYSTEM SHALL leave them out when others search by name
    @baseline
    Scenario: Someone who'd rather not be found
      Given a cook called "Danica Lopez" with a public recipe "Mole"
      And "Danica Lopez" has turned off letting people find her
      And I am signed in as a new cook
      When I search for cooks called "lopez dan"
      Then I find no one
