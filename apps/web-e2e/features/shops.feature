Feature: Sections and shops

  Background:
    Given I am signed in as a new cook
    And my list has "tahini", "2 x milk" and "sourdough"

  Rule: WHEN a cook adds a section of their own, THE SYSTEM SHALL let them put it anywhere in the order and put items in it
    @baseline
    Scenario: A deli counter first
      When I add the section "Deli counter" at the start of my order
      And I move "Tahini" to "Deli counter"
      Then the first section on my list is "Deli counter"

  Rule: WHERE a household has more than one shop, THE SYSTEM SHALL keep a section order for each, and follow the one picked
    @baseline
    Scenario: A corner shop laid out differently
      Given I have the section "Deli counter" at the start of my order, with "Tahini" in it
      When I add the shop "Corner shop"
      And I put "Bakery" first in its order
      Then the first section on my list is "Bakery"
      When I pick the shop "Usual order"
      Then the first section on my list is "Deli counter"
      When I pick the shop "Corner shop" and start shopping
      Then the first section is "Bakery"

  Rule: WHEN a cook removes a section of their own, THE SYSTEM SHALL move its items back to where they'd usually go
    @baseline
    Scenario: Removing the deli counter
      Given I have the section "Deli counter" at the start of my order, with "Tahini" in it
      When I remove the section "Deli counter"
      Then "Tahini" is under "Cupboard"
      And my list has no "Deli counter" section
