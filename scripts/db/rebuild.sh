#!/usr/bin/env bash
# Builds the app's database from nothing in an empty, throw-away PostgreSQL 17:
#   platform.sql (stand-in for Supabase) -> baseline.sql -> supabase/migrations/*.sql in order.
# Stops at the first error. Uses the usual PG* variables (PGHOST, PGPORT, PGUSER, PGPASSWORD).
# Usage: scripts/db/rebuild.sh [database name, default bykonsol_test]
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${1:-bykonsol_test}"
case "${PGHOST:-localhost}" in
  localhost | 127.0.0.1 | ::1 | /*) ;;
  *) echo "Refusing: PGHOST is ${PGHOST}. This script drops and rebuilds a database, on this machine only." >&2; exit 2 ;;
esac
run() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }

run -d postgres -c "drop database if exists \"$DB\"" -c "create database \"$DB\""
run -d "$DB" -f supabase/schema/platform.sql
run -d "$DB" -f supabase/schema/baseline.sql >/dev/null
run -d "$DB" -f supabase/schema/outside.sql >/dev/null
echo "baseline loaded"

shopt -s nullglob
for f in supabase/migrations/*.sql; do
  b="$(basename "$f" .sql)"
  # one transaction per file, the way Supabase applies a migration
  run -d "$DB" -1 -f "$f" -c "insert into supabase_migrations.schema_migrations (version, name) values ('${b%%_*}', '${b#*_}')" >/dev/null
  echo "applied $b"
done
