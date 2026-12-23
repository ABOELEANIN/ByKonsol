import { defineConfig } from '@playwright/test'

// Smoke tests: start the production build with placeholder Supabase settings and check that the
// main screens load. No real database is used. Run with `npm run test:smoke` after `npm run build`.
const PORT = 3123

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts', // tests/unit is Vitest (npm test)
  testIgnore: ['screens/**', 'pictures/**'], // playwright.screens.config.ts, playwright.pictures.config.ts
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'off',
    // Lets a machine with its own Chromium run the tests (PW_CHROMIUM=/path/to/chromium).
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://example.supabase.co',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'dummy',
    },
  },
})
