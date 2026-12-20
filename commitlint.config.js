// Conventional Commits: https://www.conventionalcommits.org
// Examples: `feat(cypress): add cy.lumynStep`, `fix(report): keep filters on reload`, `docs: update README`.
export default {
  extends: ['@commitlint/config-conventional'],
  // The release commit is written by release-please: its body is the CHANGELOG, with lines longer than the limit.
  ignores: [(message) => /^chore(\([\w-]+\))?: release /.test(message)],
  rules: {
    // Suggested scopes (warning only, so cross-cutting changes can omit or combine them).
    'scope-enum': [
      1,
      'always',
      ['lumyn', 'cypress', 'playwright', 'webdriverio', 'report', 'schema', 'demo', 'ci', 'deps', 'release'],
    ],
  },
};
