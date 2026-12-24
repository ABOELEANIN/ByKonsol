#!/usr/bin/env bash
# Tests apply-live.mjs, the script that changes the live database, on a copy of the rebuilt database (rebuild.sh first).
# Usage: npm run test:apply [-- database name]
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${1:-bykonsol_test}"
case "${PGHOST:-localhost}" in
  localhost | 127.0.0.1 | ::1 | /*) ;;
  *) echo "Refusing: PGHOST is ${PGHOST}. This script changes a database, on this machine only." >&2; exit 2 ;;
esac
COPY="${DB}_apply"
psql -X -q -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists \"$COPY\"" -c "create database \"$COPY\" template \"$DB\""

# a second repository with invented migrations
WORK="$(mktemp -d)"
trap 'rm -rf "${WORK:?}"' EXIT
mkdir -p "$WORK/scripts/db" "$WORK/supabase/migrations"
cp scripts/db/apply-live.mjs scripts/db/sql-effect.mjs scripts/db/run-sql.mjs "$WORK/scripts/db/"
file() { cat > "$WORK/supabase/migrations/$1.sql"; }
file 29990101000001_add <<< "create table ops.apply_test (id int primary key, note text); insert into ops.apply_test values (1, 'secret-row'); select note from ops.apply_test;"
printf 'insert into ops.apply_test values (2, null);\n\ninsert into ops.apply_test\nvalues (1, null);\n' | file 29990101000002_fails
file 29990101000003_rewrite <<< "update ops.apply_test set note = 'secret-row 2';"
file 29990101000004_delete <<< "do \$\$ begin delete from ops.apply_test; end \$\$;"
file 29990101000005_commits <<< "insert into ops.apply_test values (5, null); commit;"
file 29990101000006_shell <<< "select 1 \\! touch $WORK/escaped"
file 29990101000007_function <<< "create function ops.apply_test_fn() returns void language sql as \$\$ delete from ops.apply_test \$\$; -- drop table x"
file 29990101000001_same_version <<< "select 1;"

bad=0
sql() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$COPY" -c "$1"; }
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: expected '$3', got '$2'"; bad=1; fi; }
# run <what it shows> <pass|stop> <text expected in the log> <files> [thread] [owner_yes]
run() {
  local out result=pass
  out=$(DB_URL="dbname=$COPY" FILES="$4" THREAD="${5-me}" OWNER_YES="${6-}" node "$WORK/scripts/db/apply-live.mjs" 2>&1) || result=stop
  check "$1" "$result" "$2"
  grep -qF -- "$3" <<< "$out" || { echo "FAIL $1: the log does not say '$3': $out"; bad=1; }
  if grep -q 'secret-row' <<< "$out"; then echo "FAIL $1: the log shows data"; bad=1; fi
}

run 'without the lane nothing happens' stop 'does not hold the DB lane' 29990101000001_add
# the lane is only for a change with a recorded test run, once that rule is in the database
if [ "$(sql "select to_regproc('ops.fn_test_record') is not null")" = t ]; then sql "select ops.fn_test_record('me', 'apply_test', 'invented files')" > /dev/null; fi
sql "select ops.fn_lane_take('DB', 'me', 'Test', 'apply_test: invented files', 10, false)" > /dev/null
run 'nor for another thread' stop 'does not hold the DB lane' 29990101000001_add you
run 'nor for a file that is not merged' stop 'Merge its pull request first' 29990101000009_missing
run 'nor for a path outside the folder' stop 'A name must look like' ../../x
check 'and nothing is there' "$(sql "select to_regclass('ops.apply_test') is null")" t

run 'an addition goes live' pass '29990101000001_add is live' 29990101000001_add
check 'and is recorded with its text' "$(sql "select name || cardinality(statements) || (statements[1] like 'create table ops.apply_test%') from supabase_migrations.schema_migrations where version = '29990101000001'")" 'add1true'
run 'a second time it is skipped' pass 'already live, skipped' 29990101000001_add.sql
run 'a version is used once' stop 'already has the version' 29990101000001_same_version
run 'an error shows its code and line' stop '23505, in the statement that ends on line 4' 29990101000002_fails
check 'and leaves nothing behind' "$(sql "select (select count(*) from ops.apply_test) || '/' || (select count(*) from supabase_migrations.schema_migrations where name = 'fails')")" '1/0'
run 'a file cannot commit by itself' stop 'its own begin, commit or rollback' 29990101000005_commits
run 'a file cannot run a command' stop 'was not applied' 29990101000006_shell
check 'and did not' "$([ -e "$WORK/escaped" ] && echo ran || echo no)" no

run 'rewriting data needs a backup' stop 'no fresh backup' 29990101000003_rewrite
run 'deleting data needs the owner' stop "owner's message" 29990101000004_delete
run 'deleting data needs a backup too' stop 'no fresh backup' 29990101000004_delete me cmsg_1
sql "insert into ops.deploy_backup (thread, started_at, finished_at, ok) values ('me', now(), now(), true)"
# a version of the far future can make every backup look old
sql "update supabase_migrations.schema_migrations set version = '2020' || substr(version, 5)"
run 'with a backup it goes live' pass '29990101000003_rewrite is live' 29990101000003_rewrite
sql "update supabase_migrations.schema_migrations set version = '2020' || substr(version, 5) where version > '2999'"
run 'a function that deletes later is an addition' pass '29990101000007_function: adds only' '29990101000003_rewrite 29990101000007_function'
sql "update supabase_migrations.schema_migrations set version = '2020' || substr(version, 5) where version > '2999'"
run 'with the owner and a backup data is deleted' pass '29990101000004_delete is live' 29990101000004_delete me cmsg_1
check 'and it is gone' "$(sql 'select count(*) from ops.apply_test')" 0
out=$(DB_URL='postgresql://me:secret-word@localhost:1/x' FILES=29990101000001_add THREAD=me node "$WORK/scripts/db/apply-live.mjs" 2>&1) || true
check 'a wrong address is not shown' "$out" '::error::Reading the list of live migrations failed (no connection)'

# run-sql.mjs: the SQL it would send, run here
send() { node "$WORK/scripts/db/run-sql.mjs" "$@" --show 2>&1; }
refuses() { if out=$(send "${@:3}"); then echo "FAIL $1: not refused"; bad=1; else check "$1" "$(grep -cF -- "$2" <<< "$out")" 1; fi; }
echo "delete from ops.apply_test2" > "$WORK/delete.sql"
echo "update ops.apply_test2 set note = 'b' returning note" > "$WORK/rewrite.sql"
echo "select 1; commit; delete from ops.apply_test2" > "$WORK/commits.sql"
sql "create table ops.apply_test2 as select 1 as id, 'a'::text as note"
check 'live without a thread is read only' "$(send live "$WORK/delete.sql" | jq -r .body.read_only)" true
refuses 'live: deleting needs the owner' "owner's message" live "$WORK/delete.sql" --thread me
refuses 'live: no commit inside' 'begin, commit or rollback' live "$WORK/commits.sql" --thread me
refuses 'live: a migration goes through the workflow' 'db-change workflow' live "$WORK/supabase/migrations/29990101000001_add.sql" --migration
refuses 'only test and live are known' 'test or live' other "$WORK/delete.sql"
changes() { sql "$(send live "$WORK/$1.sql" --thread "$2" --owner-yes cmsg_1 | jq -r .body.query)" 2>&1 || true; }
check 'live: not without the lane' "$(changes rewrite you | grep -c ERROR)/$(sql 'select note from ops.apply_test2')" 1/a
check 'live: with lane and backup it changes' "$(changes rewrite me | tail -1)" b
sql "delete from ops.deploy_backup" > /dev/null
check 'live: deleting needs a backup' "$(changes delete me | grep -c 'no fresh backup')/$(sql 'select count(*) from ops.apply_test2')" 1/1
check 'test: anything goes' "$(send test "$WORK/delete.sql" | jq -r '.body.query')" "$(cat "$WORK/delete.sql")"
sql "$(send test "$WORK/supabase/migrations/29990101000007_function.sql" --migration | jq -r .body.query | sed 's/create function/create or replace function/')" > /dev/null
check 'test: a migration is recorded' "$(sql "select count(*) from supabase_migrations.schema_migrations where version = '29990101000007'")" 1
exit "$bad"
