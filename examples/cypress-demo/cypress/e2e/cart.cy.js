const login = () => {
  cy.visit('index.html');
  cy.get('#email').type('ana@lumyn.dev');
  cy.get('#password').type('secret');
  cy.get('#login-btn').click();
};

describe('Shopping cart @checkout', () => {
  beforeEach(login);

  it('adds products to the cart @smoke', () => {
    cy.contains('.product', 'Notebook').find('button').click();
    cy.contains('.product', 'Pen').find('button').click();
    cy.get('#cart-count').should('have.text', '2');
    cy.get('#cart li').should('have.length', 2);
  });

  it('calculates the cart total', () => {
    cy.lumyn({
      severity: 'critical',
      owner: 'Ana Souza',
      description: 'The total must be the sum of every item in the cart.',
      issue: 'https://github.com/laerteneto/lumyn-reporter/issues/1',
      epic: 'Shop',
      feature: 'Cart',
      story: 'Totals',
      parameters: { products: ['Notebook', 'Pen'], expectedTotal: '25.40' },
    });
    cy.contains('.product', 'Notebook').find('button').click();
    cy.contains('.product', 'Pen').find('button').click();
    cy.get('#cart li').then(($items) =>
      cy.lumynAttach('cart', { items: [...$items].map((li) => li.textContent), expectedTotal: '25.40' }),
    );
    cy.get('#cart-total').should('have.text', '25.40');
  });

  it('shows recommended products', () => {
    cy.intercept('GET', 'https://api.lumyn.test/recommendations', ['Mouse', 'Desk lamp']).as('recommendations');
    cy.get('#recommend').click();
    // Waiting for the request, not for a fixed time: the test goes on as soon as the answer comes.
    cy.wait('@recommendations');
    cy.get('#recommendations li').should('have.length', 2);
  });

  describe('Checkout', () => {
    it('warns when the cart is empty', () => {
      // A fixed wait and a selector that depends on position, on purpose: the bad practice detector points them out.
      cy.wait(300);
      cy.get('#checkout').click();
      cy.get('#shop > p:nth-of-type(3)').should('have.text', 'Your cart is empty');
    });

    it('places an order with many items', () => {
      cy.lumyn({ severity: 'blocker', owner: 'Bruno Lima', epic: 'Shop', feature: 'Checkout', story: 'Place order' });
      cy.lumynStep('add every product', () => {
        cy.get('.add').each(($btn) => cy.wrap($btn).click());
      });
      cy.get('#checkout').click();
      cy.get('#checkout-msg').should('have.text', 'Order placed!');
    });
  });
});
