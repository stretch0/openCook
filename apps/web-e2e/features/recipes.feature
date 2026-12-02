Feature: Writing and scaling recipes

  Background:
    Given I am signed in as a new cook

  Rule: WHEN a cook writes ingredients as lines of text, THE SYSTEM SHALL read each one's amount, unit and preparation
    @baseline
    Scenario: A recipe written as plain lines
      When I write a recipe "Weeknight dal" for 2 with ingredients:
        """
        200 g red lentils
        1 tbsp oil
        2 cloves garlic, crushed
        Salt, to taste
        """
      And the method:
        """
        Rinse 200 g lentils.
        Fry the garlic in 1 tbsp oil, then simmer for 20 minutes.
        """
      And I save the recipe
      Then I see the recipe "Weeknight dal"
      And the ingredients show "200 g"

  Rule: IF a recipe has no photo, THEN THE SYSTEM SHALL show a drawing that suits the dish
    @baseline
    Scenario: A stew gets a drawing of a stew
      Given I have a recipe "Weeknight dal" with ingredients "200 g red lentils"
      When I open the recipe "Weeknight dal"
      Then I see a drawing of a stew

  Rule: WHEN the servings change, THE SYSTEM SHALL scale every amount, in the ingredients and in the method
    @baseline
    Scenario: Doubling a recipe
      Given I have the recipe "Weeknight dal" for 2:
        """
        200 g red lentils
        1 tbsp oil
        2 cloves garlic, crushed
        ---
        Rinse 200 g lentils.
        Fry the garlic in 1 tbsp oil, then simmer for 20 minutes.
        """
      When I open the recipe "Weeknight dal"
      And I make it for 4
      Then the ingredients show "400 g"
      And the ingredients show "4 cloves"
      And the method says "Rinse 400 g lentils."
      And the method shows "2 tbsp"

  Rule: WHEN a cook edits a recipe, THE SYSTEM SHALL start from what they wrote before
    @baseline
    Scenario: Renaming a recipe
      Given I have a recipe "Weeknight dal" with ingredients "2 cloves garlic, crushed"
      When I open the recipe "Weeknight dal"
      And I choose "Edit" from the recipe's actions
      Then the ingredients still say "2 cloves garlic, crushed"
      When I rename it to "Weeknight red lentil dal" and save
      Then I see the recipe "Weeknight red lentil dal"

  Rule: THE SYSTEM SHALL keep a cook's private notes on a recipe
    @baseline
    Scenario: Adding a note
      Given I have a recipe "Weeknight dal" with ingredients "200 g red lentils"
      When I open the recipe "Weeknight dal"
      And I add the note "Add a squeeze of lime"
      Then I see the note "Add a squeeze of lime"
