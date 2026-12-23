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
      // The code where a mistake costs an order or opens a door. Screens are covered by the browser tests, business rules in
      // the database by tests/db/process. Raise a limit when the coverage grows; never lower one.
      include: [
        'src/features/orders/lib/**',
        'src/features/signup/lib/**',
        'src/infra/http/**',
        'src/shared/lib/{format,password,cssSafe}.ts',
        'src/features/admin/lib/**',
        'src/features/flows/lib/**',
        'src/features/work/lib/**',
        'src/middleware.ts',
      ],
      thresholds: {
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
