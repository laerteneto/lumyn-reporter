describe('Login @auth', () => {
  beforeEach(() => {
    cy.visit('index.html');
  });

  it('signs in with valid credentials @smoke', () => {
    cy.lumyn({
      severity: 'critical',
      tms: 'https://example.com/test-cases/LOGIN-1',
      epic: 'Accounts',
      feature: 'Login',
      parameters: { user: 'ana@lumyn.dev' },
    });
    cy.get('#email').type('ana@lumyn.dev');
    cy.get('#password').type('secret');
    cy.get('#login-btn').click();
    cy.get('#welcome').should('have.text', 'Welcome, ana@lumyn.dev');
  });

  it('shows an error with a wrong password', () => {
    cy.get('#email').type('ana@lumyn.dev');
    cy.get('#password').type('wrong');
    cy.get('#login-btn').click();
    cy.get('#login-error').should('be.visible');
  });

  it.skip('supports single sign-on (not implemented yet)', () => {});
});
