// @ts-check
import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/lumyn-results/**',
      '**/lumyn-report/**',
      'examples/merged-report/**',
      '**/test-results/**',
      '**/playwright-report/**',
      'examples/cypress-demo/cypress/screenshots/**',
      'examples/cypress-demo/cypress/videos/**',
      '.claude/skills/impeccable/**', // installed by `npx impeccable install`
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // Unused variables are errors, except intentionally ignored ones (`_name`).
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrors: 'none' },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      eqeqeq: ['error', 'always', { null: 'ignore' }],
      'no-console': 'off',
    },
  },
  {
    // Node code: core, adapters (Node side), scripts, configs.
    files: [
      'packages/lumyn/**',
      'packages/playwright/**',
      'packages/webdriverio/**',
      'packages/cypress/src/plugin.ts',
      'packages/cypress/src/compose.ts',
      'scripts/**',
      'examples/playwright-demo/**',
      'examples/webdriverio-demo/**',
      'examples/webdriverio-jasmine-demo/**',
      'examples/webdriverio-cucumber-demo/**',
      'examples/vitest-demo/**',
      'examples/jest-demo/**',
      'examples/unit-shop/**',
      '**/*.config.{js,ts,mjs}',
      '**/test/**',
    ],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    // Browser code: Cypress support file and the report UI.
    files: ['packages/cypress/src/support.ts', 'packages/report/**/*.{ts,tsx}', 'examples/shop-app/**'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    files: ['packages/report/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // Adapter and test code talks to loosely typed framework internals.
    files: ['packages/cypress/**', 'packages/playwright/**', '**/test/**'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    // Jest injects its globals (describe, test, expect, jest) into test files.
    files: ['examples/jest-demo/**'],
    languageOptions: { globals: { ...globals.jest } },
  },
  {
    // Mocha, run by WebdriverIO, injects describe, it and the hooks.
    files: ['examples/webdriverio-demo/**'],
    languageOptions: { globals: { ...globals.mocha } },
  },
  {
    files: ['examples/webdriverio-jasmine-demo/**'],
    languageOptions: { globals: { ...globals.jasmine } },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node } },
  },
  {
    files: ['examples/cypress-demo/**'],
    languageOptions: {
      globals: { ...globals.browser, ...globals.mocha, cy: 'readonly', Cypress: 'readonly', expect: 'readonly' },
    },
  },
  prettier,
);
