describe('Stability', () => {
  it('loads the shop eventually (flaky on purpose)', () => {
    cy.visit('index.html');
    // Fails on the first attempt, passes on the retry — simulates a race condition.
    cy.get('h1').should('have.text', Cypress.currentRetry === 0 ? 'Lumyn Store' : 'Lumyn Shop');
  });

  describe('Admin area', () => {
    beforeEach(() => {
      cy.visit('index.html');
      cy.get('#admin-panel', { timeout: 1000 }).should('exist');
    });

    it('lists users', () => {
      cy.get('#users').should('exist');
    });

    it('removes a user', () => {
      cy.get('#users li').first().find('button').click();
    });
  });
});
