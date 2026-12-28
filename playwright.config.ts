import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './qa',
  testMatch: '**/*.spec.ts',
  timeout: 30_000,
  use: {
    baseURL: 'http://127.0.0.1:5173',
    browserName: 'chromium',
    headless: true,
    launchOptions: { executablePath: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' },
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'bun run dev -- --host 127.0.0.1',
    url: 'http://127.0.0.1:5173',
    env: { VITE_VESTROS_API_BASE_URL: 'http://127.0.0.1:5173' },
    timeout: 120_000,
    reuseExistingServer: false,
  },
})
