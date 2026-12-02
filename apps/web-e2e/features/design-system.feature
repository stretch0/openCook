Feature: The design system page

  Rule: THE SYSTEM SHALL show every design token and component, in light and dark, at /design
    @baseline
    Scenario: Opening the design system from Settings
      Given I am signed in as a new cook
      When I open the design system from Settings
      Then I see the palette, the roles and the components
      And each component is shown in light and in dark
      And a sheet opens and closes from it
