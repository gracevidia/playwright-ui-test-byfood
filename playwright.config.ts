import { defineConfig, devices } from '@playwright/test';

/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
// import dotenv from 'dotenv';
// import path from 'path';
// dotenv.config({ path: path.resolve(__dirname, '.env') });

const useMockServer = process.env.USE_MOCK_SERVER === '1' || process.env.USE_MOCK_SERVER === 'true';
const mockServerPort = process.env.MOCK_SERVER_PORT ?? '4173';
const webServerEnv: Record<string, string> = {
  ...Object.fromEntries(
    Object.entries(process.env).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  ),
  MOCK_SERVER_PORT: mockServerPort,
};

const extraHTTPHeaders: Record<string, string> = {};
if (process.env.CF_ACCESS_CLIENT_ID && process.env.CF_ACCESS_CLIENT_SECRET) {
  extraHTTPHeaders['CF-Access-Client-Id'] = process.env.CF_ACCESS_CLIENT_ID;
  extraHTTPHeaders['CF-Access-Client-Secret'] = process.env.CF_ACCESS_CLIENT_SECRET;
}
if (process.env.CF_WAF_BYPASS_HEADER_NAME && process.env.CF_WAF_BYPASS_HEADER_VALUE) {
  extraHTTPHeaders[process.env.CF_WAF_BYPASS_HEADER_NAME] =
    process.env.CF_WAF_BYPASS_HEADER_VALUE;
}

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  /* Allow sufficient headroom for multi-step staging booking flows across browsers */
  timeout: 60_000,
  /* Run tests in files in parallel */
  fullyParallel: true,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: process.env.CI ? 1 : undefined,
  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'html',
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('/experiences/...')`. */
    baseURL:
      process.env.BASE_URL ??
      (useMockServer ? `http://127.0.0.1:${mockServerPort}` : 'https://test.byfood.com'),

    /* Pin locale and timezone to match byFood English labels and JST calendar dates across local & CI */
    locale: 'en-US',
    timezoneId: 'Asia/Tokyo',

    /* Optional team-issued staging headers (e.g., Cloudflare Access / WAF Skip rule header) */
    ...(Object.keys(extraHTTPHeaders).length > 0 ? { extraHTTPHeaders } : {}),

    /* Retain traces on failure locally and on first retry in CI for diagnostics */
    trace: process.env.CI ? 'on-first-retry' : 'retain-on-failure',
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },

    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },

    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    // },
  ],

  /* Run the local mock replica server before starting tests when USE_MOCK_SERVER=1 */
  ...(useMockServer
    ? {
        webServer: {
          command: 'node mock-server/server.mjs',
          url: `http://127.0.0.1:${mockServerPort}/healthz`,
          reuseExistingServer: !process.env.CI,
          env: webServerEnv,
        },
      }
    : {}),
});
