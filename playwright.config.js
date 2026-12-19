// @ts-check
const { defineConfig, devices } = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests',
  timeout: 60000,
  fullyParallel: true,
  reporter: [['list']],
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1440, height: 900 },
    // PW_CHROMIUM_PATH: use a preinstalled Chromium (cloud sessions). Unset = Playwright's own browser.
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'], executablePath: process.env.PW_CHROMIUM_PATH || undefined },
  },
  projects: [{ name: 'chromium' }],
});
