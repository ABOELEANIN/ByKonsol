#!/usr/bin/env bash
# Many people at once: fills a copy of the test database with made-up data and lets many people open the main
# screens, each one every 10 seconds on average. Run rebuild.sh and test-process.sh first. See tests/db/README.md.
# Usage: npm run test:load [-- "50 100 250 500 1000 2000" [seconds]]     fails when 1 in 20 of the calls of the first number takes over 1 second
set -euo pipefail
cd "$(dirname "$0")/../.."
PEOPLE="${1:-100 200 500 1000}"
SECONDS_EACH="${2:-15}"
DB="${DB:-bykonsol_test}"
# LOAD_ORDERS=3000: a factory with that many imports, orders and exports in the year instead of 500 (filling takes some minutes more)
case "${PGHOST:-localhost}" in
  localhost | 127.0.0.1 | ::1 | /*) ;;
  *) echo "Refusing: PGHOST is ${PGHOST}. This script fills a database with test data, on this machine only." >&2; exit 2 ;;
esac
psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "set client_min_messages = warning" -c "drop database if exists \"${DB}_load\"" -c "create database \"${DB}_load\" template \"${DB}_process\""
psql -X -q -o /dev/null -d "${DB}_load" -f tests/db/load/01_data.sql
psql -X -q -o /dev/null -v ON_ERROR_STOP=1 -v orders="${LOAD_ORDERS:-500}" -d "${DB}_load" -f tests/db/load/02_customs.sql
psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "alter database \"${DB}_load\" set jit = off" # as on the live site
node tests/db/load/customs.mjs "${DB}_load" # the customs pages and the yearly report, one person alone
LOG="$(mktemp -d)"
trap 'rm -rf "$LOG"' EXIT
FILES=()
for f in tests/db/load/screens/*.sql; do
  weight="${f##*_}"
  FILES+=(-f "$f@${weight%.sql}") # orders_3.sql is opened three times as often as reports_1.sql
done
first=1
for n in $PEOPLE; do
  rm -f "$LOG"/*
  pgbench -n -c 60 -j 2 -T "$SECONDS_EACH" -R "$((n / 10))" -l --log-prefix="$LOG/log" "${FILES[@]}" "${DB}_load" >"$LOG/out" 2>&1 || { cat "$LOG/out"; exit 1; }
  if grep -iE "error|aborted" "$LOG/out"; then exit 1; fi
  node tests/db/load/summary.mjs "$n" "$LOG" "$first"
  first=0
done
