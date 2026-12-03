Feature: Sending a shopping list in a message

  Rule: WHEN a cook shares a shopping list, THE SYSTEM SHALL hand it to their messaging apps as a list, one line per thing
    @baseline
    Scenario: Sending the list to a friend
      Given I am signed in as a new cook
      And my list has "2 x milk", "500 g mince" and "butter"
      When I send the list to a friend
      Then the message reads:
        """
        Shopping list
        - 2 x milk
        - 500 g mince
        - butter
        """

  Rule: WHERE a browser can't open the share menu, THE SYSTEM SHALL copy the list so it can be pasted into a message
    @baseline
    Scenario: Sharing on a computer
      Given I am signed in as a new cook
      And my list has "2 x milk"
      And my browser has no share menu
      When I send the list to a friend
      Then I'm told the list was copied
      And what's copied reads:
        """
        Shopping list
        - 2 x milk
        """
