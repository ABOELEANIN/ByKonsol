#!/usr/bin/env bash
# Tenant access test: can anybody reach another organization? Works on a copy of the rebuilt database (rebuild.sh first).
# Every kind of user tries to read, change, delete and add in every table, and calls every function, with the ids of an
# organization that is not theirs. See tests/db/README.md. Usage: npm run test:tenant [-- database name]
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${1:-bykonsol_test}"
case "${PGHOST:-localhost}" in
  localhost | 127.0.0.1 | ::1 | /*) ;;
  *) echo "Refusing: PGHOST is ${PGHOST}. This script fills a database with test data, on this machine only." >&2; exit 2 ;;
esac
COPY="${DB}_tenant"
# Two passes: rows with every column filled, then rows whose optional links are empty (nobody assigned, no approver, ...)
result=0
for empty in off on; do
  psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists \"$COPY\"" -c "create database \"$COPY\" template \"$DB\"" \
    -c "alter database \"$COPY\" set test.empty_links = '$empty'"
  [ "$empty" = off ] && echo "All columns filled:" || echo "Optional links empty:"
  for f in tests/db/tenant/*.sql; do
    psql -X -q -v ON_ERROR_STOP=1 -d "$COPY" -f "$f" || { result=1; break; }
  done
done
exit $result
