// End-to-end tests (課程「自動化測試」: E2E 層). Playwright drives a real browser against the
// real server + built React app, on the TEST database (ticket_system_test), port 3200.
import { defineConfig } from '@playwright/test';

const PORT = 3200;
const BASE_URL = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.js',
  fullyParallel: false,
  workers: 1, // one shared database
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    // Windows already has Edge; CI (Linux) uses Playwright's own Chromium.
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    locale: 'zh-TW',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npm --prefix ../client run build && node ../server/src/index.js',
    url: `${BASE_URL}/login`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NODE_ENV: 'test',
      PORT: String(PORT),
      HOST: '127.0.0.1',
      SERVE_CLIENT: 'true',
      CLIENT_ORIGIN: BASE_URL,
    },
  },
});
