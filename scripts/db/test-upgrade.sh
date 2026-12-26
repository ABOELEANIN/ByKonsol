#!/usr/bin/env bash
# Moves a database of an older release, filled with the rows of its own tests, up to this release, and restores a copy of it:
#   1. nothing that was there is lost or changed, but for the tables in upgrade-expected.txt
#   2. the moved database has the same structure as one that was built from nothing (rebuild.sh first)
#   3. a dump that is restored holds every row
# On throw-away databases of this machine only. Usage: npm run test:upgrade [-- <full id of the commit of the older release> [database built by rebuild.sh]]
set -euo pipefail
cd "$(dirname "$0")/../.."
FROM="${1:-ba149fad3856cd50c58f2913591b9dfbb40c027a}" # the release before the programme V7.2: migration 20261226120000
NEW="${2:-bykonsol_test}"
DB=upgrade_moved
case "${PGHOST:-localhost}" in
  localhost | 127.0.0.1 | ::1 | /*) ;;
  *) echo "Refusing: PGHOST is ${PGHOST}. This script drops and rebuilds databases, on this machine only." >&2; exit 2 ;;
esac
export PGOPTIONS='-c client_min_messages=warning'
run() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
ask() { run -At -F ' | ' "$@"; }
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
FAILED=0
verdict() { if [ "$1" = 0 ]; then echo "PASS: $2"; else echo "FAIL: $2"; FAILED=1; fi; }

git cat-file -e "$FROM^{commit}" 2>/dev/null || git fetch -q --depth 1 origin "$FROM"
git archive "$FROM" supabase scripts/db tests/db/process | tar -x -C "$WORK"
"$WORK/scripts/db/rebuild.sh" "$DB" | tail -1
for f in "$WORK"/tests/db/process/[0-8]*.sql; do run -At -d "$DB" -o /dev/null -f "$f"; done
run -d "$DB" -f scripts/db/upgrade-fixtures.sql
run -d "$DB" -f scripts/db/upgrade-compare.sql
echo "$(ask -d "$DB" -c "select upg.fn_take('before')") rows before, at release $FROM"

for f in supabase/migrations/*.sql; do
  b="$(basename "$f" .sql)"
  [ -e "$WORK/$f" ] && continue
  run -d "$DB" -1 -o /dev/null -f "$f" -c "insert into supabase_migrations.schema_migrations (version, name) values ('${b%%_*}', '${b#*_}')"
  echo "applied $b"
done
echo "$(ask -d "$DB" -c "select upg.fn_take('after')") rows now"
echo "table | before | now | gone | came | changed | columns"
ask -d "$DB" -c "select * from upg.fn_changes('before', 'after') where gone + came + changed > 0 order by 1" | tee "$WORK/changes"
# gone or changed rows are allowed only where a line of upgrade-expected.txt says why
awk -F ' [|] ' '$4 + $6 > 0 { print $1 }' "$WORK/changes" | sort >"$WORK/touched"
sed -E '/^#|^$/d; s/ .*//' scripts/db/upgrade-expected.txt | sort >"$WORK/expected"
comm -23 "$WORK/touched" "$WORK/expected" >"$WORK/unexpected"
cat "$WORK/unexpected"
if [ -s "$WORK/unexpected" ]; then r=1; else r=0; fi
verdict $r 'no row that was there is gone or changed without a reason that is written down'
echo "lines declared before the control of quantities: organization | result | lines"
ask -d "$DB" -c "select o.legal_name_en, b.result, count(*) from cst.declaration_line_before b join core.organizations o on o.organization_id = b.tenant_id group by 1, 2 order by 1, 2"

# A bucket and a job of the tests, and a rule that 49_industrial_development.sql takes away to try an old record
LEFT='[|] (copy-test|t-job|declaration\.declaration_link_when_lodged) [|]'
# Tables, columns, functions, policies, rights: one line each, without what the tests brought in (t) and this script (upg)
structure() { { echo 'set search_path = pg_catalog;'; cat supabase/schema/fingerprint.sql; } | ask -d "$1" | awk -F ' [|] ' '$2 != "t" && $2 != "upg"' | grep -vE "$LEFT" | sort; }
same() { if [ -s "$1" ] && cmp -s "$1" "$2"; then echo 0; else echo 1; fi; }
structure "$DB" >"$WORK/moved"
structure "$NEW" >"$WORK/new"
diff "$WORK/new" "$WORK/moved" | cut -c1-200 | head -40 || true
verdict "$(same "$WORK/new" "$WORK/moved")" "the moved and the new database are the same ($(wc -l <"$WORK/new") tables, columns, functions, policies and rights)"

BIN="${PG_BIN:-$(dirname "$(command -v pg_dump)")}" # the client has to be as new as the server
run -d postgres -c "drop database if exists ${DB}_restored" -c "create database ${DB}_restored"
"$BIN/pg_dump" -Fc -f "$WORK/dump" "$DB"
"$BIN/pg_restore" --exit-on-error -d "${DB}_restored" "$WORK/dump"
echo "$(ask -d "${DB}_restored" -c "select upg.fn_take('restored')") rows restored"
ask -d "${DB}_restored" -c "select * from upg.fn_changes('after', 'restored') where gone + came + changed > 0" | tee "$WORK/lost"
if [ -s "$WORK/lost" ]; then r=1; else r=0; fi
verdict $r 'every row is in the restored copy'
# This check (latitude and longitude of a place) says the same in a copy, but PostgreSQL writes it with one pair of brackets less:
# there only its name is compared, everything else with its definition
by_name() { sed -E 's/^(constraint [|] md [|] unl\.unl_position_check [|]).*/\1 by name/'; }
by_name <"$WORK/moved" >"$WORK/moved_by_name"
structure "${DB}_restored" | by_name >"$WORK/restored"
diff "$WORK/moved_by_name" "$WORK/restored" | cut -c1-200 | head -40 || true
verdict "$(same "$WORK/moved_by_name" "$WORK/restored")" 'the restored copy has the same structure'
exit $FAILED
