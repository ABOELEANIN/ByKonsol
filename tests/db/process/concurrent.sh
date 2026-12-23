#!/usr/bin/env bash
# Two people at the same moment. The first one keeps its transaction open for a second, the second one comes in between.
# Called by scripts/db/test-process.sh with the name of the test database.
set -euo pipefail
DB="$1"
q() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
# together <person 1> <sql 1> <person 2> <sql 2>: prints nothing; errors of either are expected and end up in $ERR
ERR=$(mktemp)
trap 'rm -f "$ERR"' EXIT
as() { printf "select t.as_person('%s'); set role authenticated; begin; %s; select pg_sleep(%s); commit;" "$1" "$2" "$3"; }
together() {
  : >"$ERR"
  psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" >/dev/null 2>>"$ERR" <<<"$(as "$1" "$2" 1)" &
  sleep 0.4
  psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" >/dev/null 2>>"$ERR" <<<"$(as "$3" "$4" 0)" || true
  wait $! || true
}
says() { grep -q "$1" "$ERR" && echo true || echo false; }

# the same order number, twice
order="select public.fn_save_orders('PO', jsonb_build_array(jsonb_build_object('order_no', 'PO-SAME', 'order_date', '2026-12-10', 'stakeholder_id', t.id('DELTA'), 'lines', jsonb_build_array(jsonb_build_object('line_no', 1, 'item_code', 'X', 'description_en', 'X', 'uom', 'KG', 'qty', 1, 'unit_price', 1)))))"
together purchaser "$order" manager "$order"
q "select t.ok('two at once', 'the same order number is saved once', (select count(*) = 1 from public.purchase_orders where order_no = 'PO-SAME'))" >/dev/null

# the same order opened by two people
q "select t.keep('race_order', id) from public.purchase_orders where order_no = 'PO-SAME'" >/dev/null
open="select public.fn_order_edit_open('PO', t.id('race_order'))"
together purchaser "$open" manager "$open"
q "select t.as_person('manager'); select t.ok('two at once', 'the first person who opens an order gets it', (select count(*) = 1 from public.fn_order_editors('PO') e where e.order_id = t.id('race_order')))" >/dev/null

# one step, completed by two people
q "select t.as_person('manager'); select t.ship('RACE-1'); select t.ship('RACE-2')" >/dev/null
step="select public.fn_set_my_step_status(t.ss('RACE-1', 's_docs'), 'COMPLETED')"
together purchaser "$step" manager "$step"
q "select t.ok('two at once', 'a step completed twice moves the shipment on once', t.status('RACE-1', 's_approve') = 'PENDING'
  and (select count(*) = 1 from public.workflow_events e join public.workflow_nodes n on n.id = e.node_id where e.shipment_id = t.id('RACE-1') and e.kind = 'ENTERED' and n.step_id = t.id('s_approve')))" >/dev/null

# yes and no at the same moment
together seller "select public.fn_set_my_step_status(t.ss('RACE-1', 's_approve'), 'COMPLETED', 'YES')" manager "select public.fn_set_my_step_status(t.ss('RACE-1', 's_approve'), 'COMPLETED', 'NO')"
q "select t.ok('two at once', 'the first answer counts, and the step shows that answer', (select ss.outcome = 'YES' from public.shipment_steps ss where ss.id = t.ss('RACE-1', 's_approve')) and t.status('RACE-1', 's_unload') = 'PENDING',
  (select 'the step shows ' || ss.outcome || ', the unloading is ' || t.status('RACE-1', 's_unload') from public.shipment_steps ss where ss.id = t.ss('RACE-1', 's_approve')))" >/dev/null
q "select t.ok('two at once', 'the second person is told so', $(says 'cannot be changed\|already'))" >/dev/null

# form numbers: ten forms at once get ten numbers
for _ in $(seq 10); do
  psql -X -q -At -d "$DB" >/dev/null <<<"$(as purchaser "select public.fn_submit_record(t.ss('RACE-2', 's_docs'), '{}')" 0)" &
done
wait
q "select t.ok('two at once', 'ten forms at once get ten different numbers', (select count(*) = 10 and count(distinct data->>'file_no') = 10 from public.form_records where shipment_step_id = t.ss('RACE-2', 's_docs')))" >/dev/null

# two senders share the e-mail queue
q "insert into public.agent_email_outbox (company_id, mailbox_id, function_id, kind, agent_id, intent, subject, body_html, expires_at)
   select company_id, id, function_id, 'initial', 'a', 'i', 's' || g, 'b', now() + interval '1 day' from public.organization_mailboxes, generate_series(1, 6) g where id = t.id('mailbox')" >/dev/null
take="insert into t.ids select 'job' || id, id from public.fn_agent_email_jobs('test-secret', 4)"
psql -X -q -At -d "$DB" >/dev/null 2>"$ERR" <<<"begin; $take; select pg_sleep(1); commit;" & sleep 0.3
psql -X -q -At -d "$DB" >/dev/null 2>>"$ERR" <<<"$take" || true
wait
q "select t.ok('two at once', 'two senders never take the same e-mail', $([ -s "$ERR" ] && echo false || echo true) and (select count(*) = 6 from t.ids where k like 'job%'))" >/dev/null

# two browsers report new page names while only 50 of the 500 places of the day are left
q "delete from audit.real_speed; insert into audit.real_speed (kind, name, metric, upto) select 'page', '/seen-' || g, 'LCP', 10 from generate_series(1, 450) g" >/dev/null
report() { printf "select public.fn_real_speed_add((select jsonb_agg(jsonb_build_object('kind', 'page', 'name', '/%s-' || g, 'metric', 'LCP', 'value', 1)) from generate_series(1, 40) g))" "$1"; }
together purchaser "$(report one)" manager "$(report two)"
q "select t.ok('two at once', 'the speed measurement stops at 500 names a day', (select count(distinct name) = 500 from audit.real_speed), (select count(distinct name) || ' names' from audit.real_speed))" >/dev/null

# another app sends the same start signal twice at the same moment
hook="set role service_role; insert into t.hooks select public.fn_flow_webhook_start('hook-1', 'K-RACE', '{}')"
q "create table t.hooks (r jsonb); grant all on t.hooks to service_role" >/dev/null
psql -X -q -At -d "$DB" >/dev/null 2>"$ERR" <<<"begin; $hook; select pg_sleep(1); commit;" & sleep 0.3
psql -X -q -At -d "$DB" >/dev/null 2>>"$ERR" <<<"$hook" || true
wait
q "select t.ok('two at once', 'the same start signal starts one run, and one sender is told it was a repeat', $([ -s "$ERR" ] && echo false || echo true) and (select count(*) = 2 and count(distinct r->>'shipment_id') = 1 and count(*) filter (where (r->>'duplicate')::boolean) = 1 from t.hooks))" >/dev/null
