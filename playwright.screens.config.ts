import { defineConfig } from '@playwright/test'

// The signed-in screens on the rebuilt database (tests/screens). Needs PostgreSQL with scripts/db/rebuild.sh done, PostgREST
// (POSTGREST=/path/to/postgrest) and a build made with NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321. See tests/screens/README.md.
const PORT = 3123
// A server left over from an earlier run may have another build, and does not write down what ran: only a quick local run may use it
const reuseExistingServer = !process.env.CI && process.env.MEASURE_REACH !== '1'

export default defineConfig({
  testDir: 'tests/screens',
  timeout: 90_000,
  // four tests share the processors of a small machine: an answer after 5 seconds is slow there, not wrong. What must not take
  // long, or must not appear at all, has its own time in the test.
  expect: { timeout: 15_000 },
  fullyParallel: true, // each test signs in by itself, so they can run side by side
  workers: 4,
  // the map is drawn by the processor on a machine without a graphics card: one map at a time, beside the other screens
  projects: [
    { name: 'screens', grepInvert: /My MAP/ },
    { name: 'map', grep: /My MAP/, workers: 1 },
  ],
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1366, height: 850 },
    trace: 'off',
    // its only work is to download the map of the world in the background, tens of thousands of pictures, which takes the processor
    // from the test; tests/unit/mapServiceWorker.test.ts and mapcache.test.ts look at it
    serviceWorkers: 'block',
    launchOptions: process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {},
  },
  webServer: [
    {
      command: 'node tests/screens/backend.mjs',
      url: 'http://localhost:54321/health',
      reuseExistingServer,
      timeout: 60_000,
    },
    {
      command: `npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}/login`,
      reuseExistingServer,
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
