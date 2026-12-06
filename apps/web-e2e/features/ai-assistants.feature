Feature: Connecting AI assistants

  Background:
    Given I am signed in as a new cook

  Rule: THE SYSTEM SHALL give each cook the address to connect an assistant, and a link that adds it to Claude
    @baseline
    Scenario: The connector address
      When I open Settings
      Then I see the assistant address for this openCook
      And "Add to Claude" opens Claude's add-connector screen with that address
      And I'm told nothing is connected yet

  Rule: WHERE the cook is on a phone, THE SYSTEM SHALL say assistants are added on the web, and copy a link to open there instead of in Claude's app
    @baseline
    Scenario: Adding Claude from a phone
      Given I'm using a phone
      When I open Settings
      Then I'm told to add assistants on the web or a computer
      And copying the link for Claude copies Claude's add-connector screen with the assistant address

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
