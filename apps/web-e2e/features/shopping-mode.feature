Feature: Shopping mode

  Background:
    Given I am signed in as a new cook
    And my list has "2 x milk", "sourdough", "apples" and "cherry vine tomatoes"
    And my shop has the bakery first

  Rule: WHILE shopping, THE SYSTEM SHALL show the whole list at once, by section in the order of the shop
    @baseline
    Scenario: Every section, in the shop's order
      When I start shopping
      Then the sections are "Bakery", "Fruit & veg" and "Dairy & eggs", in that order

  Rule: WHILE shopping, THE SYSTEM SHALL let the shopper tick things off in any order, and put back what they ticked
    @baseline
    Scenario: Skipping ahead and putting something back
      When I start shopping
      And I get "Milk"
      And I get "Sourdough"
      And I put "Sourdough" back
      Then "Sourdough" is still to get
      When I get "Sourdough", "Apples" and "Cherry vine tomatoes"
      Then I'm told it's all done
