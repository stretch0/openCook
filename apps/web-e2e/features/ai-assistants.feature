Feature: Connecting AI assistants

  Background:
    Given I am signed in as a new cook

  Rule: THE SYSTEM SHALL give each cook the address to connect an assistant, and say how to add it to an assistant
    @baseline
    Scenario: The connector address
      When I open Settings
      Then I see the assistant address for this openCook
      And I'm told how to add it to an assistant
      And I'm told nothing is connected yet

  Rule: WHEN a cook copies the assistant address, THE SYSTEM SHALL put it on the clipboard
    @baseline
    Scenario: Copying the address on a phone
      Given I'm using a phone
      When I open Settings
      And I copy the assistant address
      Then the assistant address is copied

  Rule: WHEN an assistant asks to connect, THE SYSTEM SHALL let the cook choose what it may do, and give it only that
    @baseline
    Scenario: Allowing all but changing the plan
      Given an assistant "Test AI" asks to read recipes and lists and change the plan
      When I allow it everything except "Plan, move and remove meals"
      Then "Test AI" can read my shopping list
      And "Test AI" can't add to my meal plan

  Rule: WHEN a cook disconnects an assistant, THE SYSTEM SHALL stop listing it as connected
    @baseline
    Scenario: Disconnecting
      Given I've connected an assistant "Test AI"
      When I disconnect "Test AI" in Settings
      Then "Test AI" isn't listed any more

  Rule: WHEN a cook makes an API token, THE SYSTEM SHALL accept it at the assistant address, for what the token allows
    @baseline
    Scenario: A token for scripts
      When I make an API token that can read recipes
      Then the token can search my recipes
