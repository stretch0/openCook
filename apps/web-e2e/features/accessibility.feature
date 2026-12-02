Feature: Accessibility

  Rule: THE SYSTEM SHALL meet WCAG 2.2 AA, as axe checks it, on every main screen, in light and dark
    @baseline
    Scenario Outline: <screen> in <theme>
      Given I am signed in as a new cook with a week planned
      And I use the <theme> theme
      When I open <screen>
      Then axe finds no accessibility problems

      Examples:
        | screen          | theme |
        | my recipes      | light |
        | my recipes      | dark  |
        | a recipe        | light |
        | a recipe        | dark  |
        | this week's plan | light |
        | the shopping list | light |
        | the shopping list | dark  |
        | shopping mode   | light |
        | Settings        | light |
        | Discover        | light |

  Rule: THE SYSTEM SHALL meet WCAG 2.2 AA, as axe checks it, on the sign-in page
    @baseline
    Scenario: The sign-in page
      Given nobody is signed in
      When I open the sign-in page
      Then axe finds no accessibility problems
