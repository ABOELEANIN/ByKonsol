#!/usr/bin/env bash
# Rights inside one organization: seven kinds of people, everything they may and may not do. Works on copies of the rebuilt
# database (rebuild.sh first). See tests/db/README.md.
#   rights: read, add, change, delete in every table and every function that changes something, compared with rights.txt
#   duties: the daily work through the functions of the screens, allowed and refused (duties.sql)
# Usage: npm run test:roles [-- --update] [database name]     --update writes rights.txt again
set -euo pipefail
cd "$(dirname "$0")/../.."
UPDATE=0
[ "${1:-}" = --update ] && UPDATE=1 && shift
DB="${1:-bykonsol_test}"
case "${PGHOST:-localhost}" in
  localhost | 127.0.0.1 | ::1 | /*) ;;
  *) echo "Refusing: PGHOST is ${PGHOST}. This script fills a database with test data, on this machine only." >&2; exit 2 ;;
esac
run() { psql -X -q -v ON_ERROR_STOP=1 -v update="$UPDATE" "$@"; }
copy() { run -d postgres -c "set client_min_messages = warning" -c "drop database if exists \"$1\"" -c "create database \"$1\" template \"$DB\""; }
result=0

copy "${DB}_rights"
for f in tests/db/tenant/01_fixture.sql tests/db/roles/0[1245]_*.sql; do
  run -d "${DB}_rights" -f "$f" || { result=1; break; }
done

copy "${DB}_duties"
for f in tests/db/process/0[123]_*.sql tests/db/roles/03_duties.sql; do
  run -At -o /dev/null -d "${DB}_duties" -f "$f" || { result=1; break; }
done
run -d "${DB}_duties" -f tests/db/roles/06_duties_verdict.sql || result=1
node scripts/db/app-rights.mjs "$DB" || result=1
exit $result
