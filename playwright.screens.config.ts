import { defineConfig } from '@playwright/test'

// The signed-in screens on the rebuilt database (tests/screens). Needs PostgreSQL with scripts/db/rebuild.sh done, PostgREST
// (POSTGREST=/path/to/postgrest) and a build made with NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321. See tests/screens/README.md.
const PORT = 3123

export default defineConfig({
  testDir: 'tests/screens',
  timeout: 60_000,
  fullyParallel: true, // each test signs in by itself, so they can run side by side
  workers: 4,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1366, height: 850 },
    trace: 'off',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: [
    {
      command: 'node tests/screens/backend.mjs',
      url: 'http://localhost:54321/health',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: `npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: {
        NEXT_PUBLIC_SUPABASE_URL: 'http://localhost:54321',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'dummy',
        SUPABASE_SECRET_KEY: 'screen-tests', // tests/screens/backend.mjs gives it the rights of the server
        ...(process.env.MEASURE_REACH === '1' && { NODE_V8_COVERAGE: 'reports/reach/server' }),
      },
      gracefulShutdown: { signal: 'SIGTERM', timeout: 20_000 }, // time to write down what ran, with MEASURE_REACH
    },
  ],
})
