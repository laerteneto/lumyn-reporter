/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/tests/**/*.test.{ts,js}'],
  // ts-jest compiles TypeScript tests and the shared ES-module demo code (../unit-shop) to CommonJS.
  transform: {
    '^.+\\.[tj]s$': [
      'ts-jest',
      { tsconfig: { allowJs: true, module: 'commonjs', esModuleInterop: true, rootDir: '..' } },
    ],
  },
  // Shows the line of each test in the report.
  testLocationInResults: true,
  // Retries failing tests twice (see jest.setup.js), so flaky tests are detected.
  setupFilesAfterEnv: ['<rootDir>/jest.setup.js'],
  reporters: [
    'default',
    [
      'jest-lumyn-reporter',
      { reportTitle: 'Lumyn Shop — Jest', environment: { 'App version': '1.0.0', 'Test suite': 'unit' } },
    ],
  ],
};
