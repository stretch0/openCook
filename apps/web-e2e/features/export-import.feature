Feature: Taking your recipes with you

  Rule: WHEN a cook downloads their recipes, THE SYSTEM SHALL give them one file that another openCook can import, notes included
    @baseline
    Scenario: Moving recipes to another account
      Given a cook "Exporter" with a recipe "Export test soup" and the note "Blend half of it."
      And Exporter has downloaded their recipes
      And I am signed in as a new cook
      When I import Exporter's file
      Then I'm told 1 recipe was imported from an "openCook export"
      And I have the recipe "Export test soup" with the note "Blend half of it."

  Rule: IF a cook imports recipes they already have, THEN THE SYSTEM SHALL skip them
    @baseline
    Scenario: Importing the same file twice
      Given a cook "Exporter" with a recipe "Export test soup" and the note "Blend half of it."
      And Exporter has downloaded their recipes
      And I am signed in as a new cook
      And I've imported Exporter's file
      When I import Exporter's file
      Then I'm told 1 was skipped as I already have it

  Rule: THE SYSTEM SHALL import recipes exported from Paprika
    @baseline
    Scenario: A Paprika export
      Given I am signed in as a new cook
      When I import the sample Paprika export
      Then I'm told 2 recipes were imported from a "Paprika export"
