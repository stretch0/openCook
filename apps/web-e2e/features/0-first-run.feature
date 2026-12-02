Feature: Setting up a new openCook

  Rule: WHEN the first person opens a new openCook, THE SYSTEM SHALL ask them to create the admin account
    @baseline
    Scenario: The first account becomes the admin
      Given nobody has an account yet
      When I open openCook
      Then I'm asked to set up openCook
      When I create the admin account
      Then I see my empty recipe book
