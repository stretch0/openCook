Feature: The fediverse

  Background:
    Given I am signed in as a new cook called "Fern Ivy"
    And I have a public recipe "Wild garlic pesto"

  Rule: WHEN a cook turns on the fediverse, THE SYSTEM SHALL give them a handle that other servers can find, and a public profile of their public recipes
    @baseline
    Scenario: Turning it on
      When I turn on the fediverse
      Then I'm told my handle
      And other servers can find me by my handle
      And my public profile lists "Wild garlic pesto" to anyone

  Rule: WHEN a cook turns off the fediverse, THE SYSTEM SHALL take their handle and profile down
    @baseline
    Scenario: Turning it off
      Given I've turned on the fediverse
      When I turn off the fediverse
      Then my public profile is gone

  Rule: IF nobody has the handle a cook looks up, THEN THE SYSTEM SHALL say so
    @baseline
    Scenario: Looking up a handle that doesn't exist
      When I look up the cook "@nobody@example.invalid" on another server
      Then I'm told no one was found by that name
