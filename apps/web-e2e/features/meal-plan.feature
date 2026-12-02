Feature: Planning the week and shopping for it

  Background:
    Given I am signed in as a new cook
    And I have the recipe "Tomato spaghetti" for 2:
      """
      200 g spaghetti
      400 g chopped tomatoes
      Salt, to taste
      """

  Rule: WHEN a cook picks meals from their recipe book, THE SYSTEM SHALL add them to this week's plan
    @baseline
    Scenario: Picking this week's meals
      When I pick "Tomato spaghetti" for this week from my recipe book
      Then this week's plan has "Tomato spaghetti"

  Rule: WHEN a cook shops for the week, THE SYSTEM SHALL put on the list what the meals need, less what they always keep in
    @baseline
    Scenario: Staples are left off
      Given salt is one of my staples
      And "Tomato spaghetti" is planned for this week
      When I shop for this week's meals
      Then "Salt" is under "Probably got", because "You always have this"
      And "Spaghetti" is under "To buy"
      When I add them to the list
      Then the list has "Spaghetti"
      And the list doesn't have "Salt"

  Rule: WHEN a cook marks a planned meal as cooked, THE SYSTEM SHALL show it as cooked
    @baseline
    Scenario: Cooking from the plan
      Given "Tomato spaghetti" is planned for this week
      When I mark "Tomato spaghetti" as cooked from the plan
      Then the plan shows it as cooked
