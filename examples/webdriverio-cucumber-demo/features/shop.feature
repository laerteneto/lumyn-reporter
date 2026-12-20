@shop
Feature: Shop

  Background:
    Given I am signed in as "ana@lumyn.dev"

  @smoke
  Scenario: Seeing the welcome message
    Then I see the welcome for "ana@lumyn.dev"

  Scenario: Cart total
    When I add the "Notebook" to the cart
    And I add the "Pen" to the cart
    Then the cart total is "25.40"

  Scenario: Loading the shop eventually
    Then the shop has loaded, on the second look

  Scenario: Paying with a gift card
    When I pay with a gift card
    Then I see the welcome for "ana@lumyn.dev"
