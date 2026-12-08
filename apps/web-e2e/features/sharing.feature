Feature: Sharing a recipe by link

  Background:
    Given I am signed in as a new cook
    And I have a recipe "Weeknight dal" for 2 with ingredients "200 g red lentils"

  Rule: WHEN a cook shares a recipe by link, THE SYSTEM SHALL show it to anyone with the link, scaled as they choose
    @baseline
    Scenario: Someone without an account opens the link
      When I share "Weeknight dal" with anyone who has the link
      And someone without an account opens the link
      Then they see the recipe "Weeknight dal" with "200 g"
      When they make it for 3
      Then they see "300 g"

  Rule: WHEN a cook stops sharing, THE SYSTEM SHALL stop showing the recipe to people with the link
    @baseline
    Scenario: Taking a link back
      Given I've shared "Weeknight dal" with anyone who has the link
      When I stop sharing it
      And someone without an account opens the link
      Then they're told the recipe wasn't found

  Rule: WHEN a cook makes a new recipe, THE SYSTEM SHALL show it to anyone, unless they've chosen otherwise in Settings
    @baseline
    Scenario: A new recipe is public
      When I write a recipe "Tomato soup" for 2 with ingredients:
        """
        400 g tomatoes
        """
      And I save the recipe
      And someone without an account opens its link
      Then they see the recipe "Tomato soup" with "400 g"

    @baseline
    Scenario: Keeping new recipes to myself
      Given I've chosen "Only me" for new recipes in Settings
      When I write a recipe "Tomato soup" for 2 with ingredients:
        """
        400 g tomatoes
        """
      And I save the recipe
      And someone without an account opens its link
      Then they're told the recipe wasn't found

  Rule: THE SYSTEM SHALL give a recipe one address, for the app and for sharing
    @baseline
    Scenario: The shared link is the recipe's address
      When I share "Weeknight dal" with anyone who has the link
      Then the link is the address of the recipe in the app

  Rule: WHEN a link to a recipe is pasted into a chat, THE SYSTEM SHALL preview it as that recipe if anyone with the link may see it, and show nothing of it otherwise
    @baseline
    Scenario: A shared recipe's link
      When I share "Weeknight dal" with anyone who has the link
      Then its link previews as "Weeknight dal"

    @baseline
    Scenario: A private recipe's link
      Given I've shared "Weeknight dal" with anyone who has the link
      When I stop sharing it
      Then its link previews without "Weeknight dal"
