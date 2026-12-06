Feature: Cooking from a recipe

  Background:
    Given I am signed in as a new cook
    And I have the recipe "Weeknight dal" for 2:
      """
      200 g red lentils
      2 cloves garlic, crushed
      ---
      Rinse the lentils.
      Fry the garlic, then simmer for 20 minutes.
      """
    And I open the recipe "Weeknight dal"

  Rule: WHERE the device can keep its screen on, THE SYSTEM SHALL let the cook turn that on, and leave it off until they do
    @baseline
    Scenario: Keeping the screen on
      Then "Keep screen on" is off
      When I turn on "Keep screen on"
      Then "Keep screen on" is on

  Rule: WHEN a cook ticks off ingredients and steps, THE SYSTEM SHALL keep the ticks after a reload until they're cleared
    @baseline
    Scenario: Ticks survive a reload
      When I tick off the ingredient "red lentils"
      And I tick off step 1
      Then the method shows "1/2 done"
      When I reload the page
      Then the ingredient "red lentils" is ticked off
      And step 1 is ticked off
      When I clear the ticks
      Then step 1 is not ticked off

  Rule: WHEN a step mentions a length of time, THE SYSTEM SHALL offer a timer for it
    @baseline
    Scenario: Starting a step's timer
      When I start the "20 minutes" timer
      Then a timer for step 2 is running

  Rule: WHILE a timer runs, THE SYSTEM SHALL offer to ring it by notification, so it's heard with the screen locked
    @baseline
    Scenario: Offering to ring when locked
      Given I haven't been asked about notifications
      When I start the "20 minutes" timer
      Then I'm offered to have it ring when the screen is locked

  Rule: WHERE the cook is on an Android phone, THE SYSTEM SHALL also offer to set a step's timer on the phone's clock
    @baseline
    Scenario: A step's timer on the phone's clock
      Given I'm on an Android phone
      Then step 2 offers a 20 minute timer on the phone's clock, named after the recipe
