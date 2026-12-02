Feature: The shared shopping list

  Rule: WHEN someone in a household changes the list, THE SYSTEM SHALL show the change to everyone in it without a reload
    @baseline
    Scenario: Two people see each other's changes
      Given I am signed in as a new cook
      And I've invited Sam into my household, who joined from the link
      When I add "2 x milk" to the list
      Then Sam sees "Milk" on the list
      When Sam ticks off "Milk"
      Then I no longer see "Milk" on the list
      And I see "2 Milk" under recently bought

  Rule: WHEN someone adds an item already on the list under another spelling, THE SYSTEM SHALL keep one line for it
    @baseline
    Scenario: The same thing, written two ways
      Given I am signed in as a new cook
      When I add "mouth wash" to the list
      And I add "Mouthwash" to the list
      Then the list has one line for mouthwash

  Rule: WHEN a cook adds a recipe to the list, THE SYSTEM SHALL add its ingredients, noting which recipe wanted them, and leave "to taste" ones out unless chosen
    @baseline
    Scenario: Adding a recipe's ingredients
      Given I am signed in as a new cook
      And I have the recipe "Weeknight dal" for 2:
        """
        200 g red lentils
        Salt, to taste
        """
      When I open the recipe "Weeknight dal"
      And I start adding it to the shopping list
      Then "Salt" isn't ticked to add
      When I add the ticked items and view the list
      Then the list shows items "for Weeknight dal"

  Rule: WHEN a recipe needs the same thing in more than one place, THE SYSTEM SHALL offer it as one line, in an amount the shop sells
    @baseline
    Scenario: Garlic in two sections is one bulb
      Given I am signed in as a new cook
      And I have the recipe "Beans on toast" for 2:
        """
        2 cloves garlic, sliced
        1 can butter beans
        1 clove garlic, halved
        """
      When I open the recipe "Beans on toast"
      And I start adding it to the shopping list
      Then it offers "1 bulb garlic (3 cloves)" once

  Rule: WHEN a cook adds a recipe to the list, THE SYSTEM SHALL leave out what they probably have, and say why
    @baseline
    Scenario: Salt and oil start unticked
      Given I am signed in as a new cook
      And I have the recipe "Tomato pasta" for 2:
        """
        200 g spaghetti
        1 tbsp olive oil
        """
      When I open the recipe "Tomato pasta"
      And I start adding it to the shopping list
      Then "olive oil" isn't ticked to add, because "Most kitchens have this"
      And "spaghetti" is ticked to add
