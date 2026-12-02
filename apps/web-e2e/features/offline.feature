Feature: Working offline

  Rule: WHILE offline, THE SYSTEM SHALL keep a cook's shopping-list changes, through a restart, and send each once when back online
    @baseline
    Scenario: Changes made without signal
      Given I am signed in as a new cook
      And my list has "bread", "butter" and "jam"
      And I've opened the list once, so the app is kept for offline use
      When I lose signal
      And I add "2 x milk", tick off "Bread", note "salted" on "Butter" and remove "Jam"
      Then I'm told "4 changes waiting to sync"
      When I reload the page
      Then the list still shows my changes
      And the server hasn't had them yet
      When I'm back online
      Then the server has each change once
      And the list shows "Milk" once

  Rule: IF a household member buys something while a cook's untick is still waiting, THEN THE SYSTEM SHALL keep it bought
    @baseline
    Scenario: A tick and untick made offline cancel out
      Given I am signed in as a new cook
      And my list has "eggs"
      And I've opened the list once, so the app is kept for offline use
      When I lose signal
      And I tick off "Eggs" and put it back
      And someone else in my household buys "Eggs"
      And I'm back online
      Then the server has "Eggs" as bought

  Rule: WHEN the app opens, THE SYSTEM SHALL show what it showed last time straight away, then update it from the server
    @baseline
    Scenario: Opening on the last copy
      Given I am signed in as a new cook
      And I have a recipe "Weeknight dal" with ingredients "1 onion"
      And I've seen my recipes, so they're kept on the device
      And meanwhile I add a recipe "Pea soup" elsewhere
      When I open openCook while the server is slow to answer
      Then I see the recipe "Weeknight dal" in the list straight away
      And I don't see the recipe "Pea soup" in the list
      When the server answers
      Then I see the recipe "Pea soup" in the list

  Rule: WHEN a cook signs out, THE SYSTEM SHALL leave nothing of theirs on the device
    @baseline
    Scenario: Signing out
      Given I am signed in as a new cook
      When I sign out
      Then nothing of mine is kept on the device
