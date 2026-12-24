import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// The people who use the app are ahead of UTC, so a date taken in UTC by mistake shows in the tests.
process.env.TZ = 'Africa/Cairo'

// Unit tests (no browser, no database): `npm test`. Smoke tests in the browser are separate
// (`npm run test:smoke`, Playwright).
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  oxc: { jsx: { runtime: 'automatic' } }, // tsconfig leaves JSX to Next.js
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      // All code. The goal is 90% of lines and 85% of branches (docs/engineering/TEST_COVERAGE.md); the limits stand a little
      // below what is reached, so that one new screen does not stop everybody. Raise a limit when the coverage grows; never lower one.
      include: ['src/**/*.{ts,tsx}'],
      thresholds: {
        lines: 89,
        branches: 83,
        'src/features/orders/lib/**': { lines: 80, functions: 80 },
        'src/features/signup/lib/**': { lines: 65, functions: 75 },
        'src/features/flows/lib/**': { lines: 80, functions: 80 },
        'src/features/work/lib/**': { lines: 80, functions: 80 },
        'src/infra/http/**': { lines: 80, functions: 75 },
      },
    },
    env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'dummy' },
  },
})
