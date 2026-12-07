// Conventional Commits: https://www.conventionalcommits.org
// Examples: `feat(cypress): add cy.lumynStep`, `fix(report): keep filters on reload`, `docs: update README`.
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    // Suggested scopes (warning only, so cross-cutting changes can omit or combine them).
    'scope-enum': [
      1,
      'always',
      ['lumyn', 'cypress', 'playwright', 'report', 'schema', 'demo', 'ci', 'deps', 'release'],
    ],
  },
};
