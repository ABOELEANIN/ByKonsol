import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

// Unit tests (no browser, no database): `npm test`. Smoke tests in the browser are separate
// (`npm run test:smoke`, Playwright).
export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'node',
    env: { NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'dummy' },
  },
})
