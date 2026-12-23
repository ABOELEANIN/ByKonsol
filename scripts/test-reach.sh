#!/usr/bin/env bash
# Which lines of the app the unit tests and the browser tests reach together, written to docs/engineering/TEST_COVERAGE.md.
# Needs what the screen tests need (tests/screens/README.md). About 10 minutes. Usage: npm run test:reach
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf reports/reach
export MEASURE_REACH=1 NEXT_PUBLIC_SUPABASE_URL=http://localhost:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY=dummy
npx vitest run --coverage --coverage.include='src/**/*.{ts,tsx}' --coverage.reporter=json --coverage.reporter=json-summary \
  --coverage.reportsDirectory=reports/reach/unit --coverage.thresholds.lines=0
npm run build
npm run test:screens
node scripts/reach.mjs --write
