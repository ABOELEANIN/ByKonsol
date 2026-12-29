#!/usr/bin/env bash
# Business-process tests: orders, shipments, documents, customs, e-mail, WhatsApp and two people at the same time, on a copy
# of the rebuilt database (rebuild.sh first). See tests/db/README.md. Usage: npm run test:process [-- database name]
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${1:-bykonsol_test}"
case "${PGHOST:-localhost}" in
  localhost | 127.0.0.1 | ::1 | /*) ;;
  *) echo "Refusing: PGHOST is ${PGHOST}. This script fills a database with test data, on this machine only." >&2; exit 2 ;;
esac
COPY="${DB}_process"
psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists \"$COPY\"" -c "create database \"$COPY\" template \"$DB\""
# counts which functions the tests really run (coverage)
psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "alter database \"$COPY\" set track_functions = 'all'"
# as on the live database: compiling the large query of My MAP took 18 seconds a call, running it 0.06
psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "alter database \"$COPY\" set jit = off"
for f in tests/db/process/[0-8]*.sql; do
  psql -X -q -At -v ON_ERROR_STOP=1 -d "$COPY" -o /dev/null -f "$f"
done
tests/db/process/concurrent.sh "$COPY"
sleep 1 # the function counters are written when a session ends
psql -X -q -v ON_ERROR_STOP=1 -d "$COPY" -f tests/db/process/99_verdict.sql
