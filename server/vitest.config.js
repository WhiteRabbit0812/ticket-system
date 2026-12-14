import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Must be set before src/config.js loads, so the test database (DB_NAME_TEST) is used.
    env: { NODE_ENV: 'test' },
    setupFiles: ['./tests/setup.js'],
    // All test files share one MySQL test database: run them one at a time.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
    // npm run test:report → HTML test report in .vitest/ (like pytest-html) + coverage in reports/coverage/
    coverage: {
      provider: 'v8',
      include: ['src/**/*.js', 'db/**/*.js'],
      exclude: ['src/index.js', 'src/live.js', 'db/seed.js', 'db/seed-live.js'],
      reporter: ['text-summary', 'html'],
      reportsDirectory: './reports/coverage',
    },
  },
});
