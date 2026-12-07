import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.{ts,js}'],
    retry: 2,
    reporters: [
      'default',
      [
        'vitest-lumyn-reporter',
        { reportTitle: 'Lumyn Shop — Vitest', environment: { 'App version': '1.0.0', 'Test suite': 'unit' } },
      ],
    ],
  },
});
