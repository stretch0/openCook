Feature: Using openCook as a guest

  Rule: WHEN someone who isn't signed in first saves something, THE SYSTEM SHALL keep it for them as a guest, and keep it in the account they then sign up for
    @baseline
    Scenario: Trying openCook, then signing up
      Given nobody is signed in
      When I open openCook
      Then I see my empty recipe book
      And I see a way to sign in
      When I open the shopping list
      Then I see the empty shopping list
      When I add "2 x milk" to the list
      Then I'm using openCook as a guest
      And the list has "Milk"
      When I write a recipe "Guest dal" for 2 with ingredients:
        """
        200 g red lentils
        """
      And I save the recipe
      Then I see the recipe "Guest dal"
      When I sign up as "Robin"
      Then I'm no longer a guest
      And I see the recipe "Guest dal" in my recipe book
      And the list has "Milk"

  Rule: WHEN a guest signs in to an account they already have, THE SYSTEM SHALL add what they saved as a guest to that account
    @baseline
    Scenario: A guest signs in to their account
      Given I have an account with the recipe "Sunday roast"
      And I'm a guest with the recipe "Guest soup"
      When I sign in to my account
      Then I see the recipe "Sunday roast" in my recipe book
      And I see the recipe "Guest soup" in my recipe book

  Rule: IF a guest tries to connect an AI assistant, THEN THE SYSTEM SHALL ask them to sign up first
    @baseline
    Scenario: A guest is asked to sign up to connect an assistant
      Given I'm a guest with the recipe "Guest soup"
      When an assistant asks to connect to my openCook
      Then I'm asked to sign up to connect it
      And the assistant can't use my openCook
