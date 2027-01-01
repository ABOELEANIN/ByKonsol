#!/usr/bin/env bash
# Two people at the same moment. The first one keeps its transaction open for a second, the second one comes in between.
# Called by scripts/db/test-process.sh with the name of the test database.
set -euo pipefail
DB="$1"
q() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" -c "$1"; }
# together <person 1> <sql 1> <person 2> <sql 2>: prints nothing; errors of either are expected and end up in $ERR
ERR=$(mktemp)
trap 'rm -f "$ERR" "$ERR.one" "$ERR.two"' EXIT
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

# twenty questions to the website assistant at the same moment, five are allowed
for _ in $(seq 20); do psql -X -q -At -d "$DB" -c "insert into t.ids select 'asked' || gen_random_uuid(), gen_random_uuid() where public.fn_auth_rate_ok('assistant:test', 5, 60)" & done
wait
q "select t.ok('two at once', 'a limit of five lets five of twenty questions through', (select count(*) = 5 from t.ids where k like 'asked%'))" >/dev/null
# the same request of an AI box, delivered twice
q "select t.agent('ai_box'); update public.workflow_nodes set config = '{\"tools\": [{\"type\": \"email\", \"approval\": false}]}' where id = t.id('ai_box')" >/dev/null
for run in one two; do
  psql -X -q -At -v ON_ERROR_STOP=1 -d "$DB" >/dev/null <<<"begin; select t.ai('ai_box', 'send_email', jsonb_build_object('to', 'race@log.example', 'subject', 's', 'body', '$run', '_run', '$run')); select pg_sleep(0.5); commit;" &
done
wait
q "select t.ok('two at once', 'an AI box that runs twice sends one e-mail', t.sent('race@log.example') = 1)" >/dev/null

# two senders share the e-mail queue
q "insert into public.agent_email_outbox (organization_id, mailbox_id, function_id, kind, agent_id, intent, subject, body_html, expires_at)
   select organization_id, id, function_id, 'initial', 'a', 'i', 's' || g, 'b', now() + interval '1 day' from public.organization_mailboxes, generate_series(1, 6) g where id = t.id('mailbox')" >/dev/null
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
hook="set role service_role; insert into t.hooks select public.fn_flow_webhook_start('hook-1', 'K-RACE', '{\"order_no\": \"PO-UP\", \"lines\": [{\"line_no\": 1, \"qty\": 1}]}')"
q "create table t.hooks (r jsonb); grant all on t.hooks to service_role" >/dev/null
psql -X -q -At -d "$DB" >/dev/null 2>"$ERR" <<<"begin; $hook; select pg_sleep(1); commit;" & sleep 0.3
psql -X -q -At -d "$DB" >/dev/null 2>>"$ERR" <<<"$hook" || true
wait
q "select t.ok('two at once', 'the same start signal starts one run, and one sender is told it was a repeat', $([ -s "$ERR" ] && echo false || echo true) and (select count(*) = 2 and count(distinct r->>'shipment_id') = 1 and count(*) filter (where (r->>'duplicate')::boolean) = 1 from t.hooks))" >/dev/null

# the other operations of matrix.txt, each by two people at the same moment
order_m="t.id('po_m1')"
together purchaser "select public.fn_set_order_cancelled('PO', $order_m, true)" manager "do \$\$ begin execute replace(t.order_sql('PO', 'PO-M1', 'DELTA'), '\"order_no\"', '\"id\": \"' || $order_m || '\", \"order_no\"'); end \$\$"
q "select t.ok('two at once', 'an order that is being cancelled is not changed', (select status = 'cancelled' and updated_by = t.id('purchaser') from public.purchase_orders where id = $order_m) and $(says 'not found or cancelled'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
q "delete from public.order_links; select t.as_person('purchaser'); select public.fn_set_order_cancelled('PO', $order_m, false)" >/dev/null
link="select public.fn_order_link('PO', $order_m, t.id('so_m1'))"
together delta_manager "$link" delta_manager "$link"
q "select t.ok('two at once', 'two orders linked twice have one link', (select count(*) = 1 from public.order_links where other_order = $order_m) and $([ -s "$ERR" ] && echo false || echo true))" >/dev/null
q "update public.tenant_stakeholders set approval_status = 'pending' where stakeholder_id = t.id('vendor_m')" >/dev/null
together manager "select public.fn_decide_stakeholder(t.id('vendor_m'), false)" manager "select public.fn_decide_stakeholder(t.id('vendor_m'), true)"
q "select t.ok('two at once', 'yes and no to an external organization: the last answer stays, both are in the history', (select approval_status = 'approved' from public.tenant_stakeholders where stakeholder_id = t.id('vendor_m'))
  and (select count(*) = 2 from (select new_values->>'approval_status' s from audit.change_log where table_name = 'core.organization_partners' and actor = t.id('manager') order by id desc limit 2) x where s in ('approved', 'rejected')))" >/dev/null
q "insert into public.shipments (id, tenant_id, template_id, module_id, reference, incoterm) values (t.keep('RACE-3', gen_random_uuid()), t.id('NILE'), t.id('template'), t.id('module'), 'RACE-3', 'FOB')" >/dev/null
q "select t.goods('RACE-3')" >/dev/null
start="select public.fn_shipment_start(t.id('RACE-3'))"
together purchaser "$start" manager "$start"
q "select t.ok('two at once', 'a shipment started twice runs once', (select count(*) = 1 from public.workflow_events where shipment_id = t.id('RACE-3') and kind = 'RUN_STARTED') and (select count(*) = 3 from public.shipment_steps where shipment_id = t.id('RACE-3')))" >/dev/null
together purchaser "select public.fn_set_my_step_status(t.ss('RACE-3', 's_docs'), 'COMPLETED')" manager "select public.fn_run_cancel(t.id('RACE-3'), 'x')"
q "select t.ok('two at once', 'cancelled while a step is completed: nothing stays open', (select flow_status = 'CANCELLED' from public.shipments where id = t.id('RACE-3')) and not exists (select 1 from public.shipment_steps where shipment_id = t.id('RACE-3') and status::text in ('BLOCKED', 'PENDING', 'IN_PROGRESS')), (select string_agg(status::text, ' ') from public.shipment_steps where shipment_id = t.id('RACE-3')) || ' $(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
q "select t.as_person('manager'); select t.ship('RACE-4')" >/dev/null
together manager "select public.fn_run_cancel(t.id('RACE-4'), 'x')" purchaser "select public.fn_set_my_step_status(t.ss('RACE-4', 's_docs'), 'COMPLETED')"
q "select t.ok('two at once', 'a step completed while the shipment is cancelled: nothing stays open', (select flow_status = 'CANCELLED' from public.shipments where id = t.id('RACE-4')) and not exists (select 1 from public.shipment_steps where shipment_id = t.id('RACE-4') and status::text in ('BLOCKED', 'PENDING', 'IN_PROGRESS')), (select string_agg(status::text, ' ') from public.shipment_steps where shipment_id = t.id('RACE-4')) || ' $(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
invoice="do \$\$ begin execute t.invoice_sql('INV-RACE'); end \$\$"
together purchaser "$invoice" manager "$invoice"
q "select t.ok('two at once', 'the same invoice is saved once', (select count(*) = 1 from ops.commercial_invoice where invoice_no = 'INV-RACE') and $(says 'already have an invoice'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
declaration="do \$\$ begin execute t.declaration_sql('D-RACE'); end \$\$"
together purchaser "$declaration" manager "$declaration"
q "select t.ok('two at once', 'the same declaration is saved once', (select count(*) = 1 from cst.declaration where declaration_no = 'D-RACE') and $(says 'duplicate key'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
q "insert into auth.users (id, email, email_confirmed_at, aud, role) values (t.keep('reg_race', gen_random_uuid()), 'reg_race@example.com', now(), 'authenticated', 'authenticated')" >/dev/null
q "select t.register('reg_race', 'Race Trading', '700000022')" >/dev/null
together reg_admin "select public.fn_signup_decide(t.signup('reg_race'), 'LM')" reg_admin "select public.fn_signup_decide(t.signup('reg_race'), 'REJECT', 'no')"
q "select t.ok('two at once', 'a registration is decided once', t.role_of('reg_race') = 'logistics_manager' and (select is_active from public.users where id = t.id('reg_race')) and $(says 'already handled'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
good="do \$\$ begin execute t.good_sql('M-RACE'); end \$\$"
together manager "$good" manager "$good"
q "select t.ok('two at once', 'the same goods code is saved once', (select count(*) = 1 from goods_services.goods_services where item_code = 'M-RACE') and $(says 'already exists\|duplicate key'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
q "select t.as_person('manager'); select public.fn_itemx_stock_post(t.id('NILE'), '{\"item_code\": \"OIL-1\", \"site_code\": \"CAIRO\", \"bin_code\": \"RACE\", \"move_type\": \"RECEIPT\", \"qty\": 10}')" >/dev/null
issue="select public.fn_itemx_stock_post(t.id('NILE'), '{\"item_code\": \"OIL-1\", \"site_code\": \"CAIRO\", \"bin_code\": \"RACE\", \"move_type\": \"ISSUE\", \"qty\": 7}')"
together manager "$issue" manager "$issue"
q "select t.ok('two at once', 'the last goods leave once', (select sum(qty) = 3 from goods_services.stock_move where bin_code = 'RACE') and $(says 'Not enough stock'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
q "select t.as_person('manager'); do \$\$ begin execute t.recipe_sql(3); end \$\$; update goods_services.recipe set effective_from = current_date + 1 where status = 'DRAFT'" >/dev/null
recipe="do \$\$ begin execute t.approve_sql(); end \$\$"
together manager "$recipe" manager "$recipe"
q "select t.ok('two at once', 'a recipe is approved once, and the version before it ends', (select count(*) = 2 and count(*) filter (where effective_to is null) = 1 from goods_services.recipe where item_code = 'M-BREAD' and status = 'APPROVED') and $(says 'Only a DRAFT'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
receive="do \$\$ begin execute t.receive_sql('custody_race'); end \$\$"
together manager "$receive" manager "$receive"
q "select t.ok('two at once', 'an import comes into custody once', (select sum(qty) = 10 from goods_services.lot where lot_no like 'D-M3/%') and $(says 'already in custody\|duplicate key'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
together manager "do \$\$ begin execute t.doc_sql('APPROVED'); end \$\$" manager "do \$\$ begin execute t.doc_sql('REJECTED'); end \$\$"
q "select t.ok('two at once', 'yes and no to a document: the last answer stays, and it is in the history', (select status = 'REJECTED' from public.documents where id = t.id('doc_m'))
  and exists (select 1 from audit.change_log where table_name = 'public.documents' and actor = t.id('manager') and new_values->>'status' = 'REJECTED'))" >/dev/null
q "delete from public.shipment_parties where shipment_id = t.id('SHIP-M2') and organization_id = t.id('DELTA')" >/dev/null
share="do \$\$ begin execute t.share_sql('DELTA'); end \$\$"
together manager "$share" manager "$share"
q "select t.ok('two at once', 'a shipment shared twice is shared once', (select count(*) = 1 from public.shipment_parties where shipment_id = t.id('SHIP-M2') and organization_id = t.id('DELTA')) and $([ -s "$ERR" ] && echo false || echo true))" >/dev/null
# ten AI questions of one organization at the same moment, each may cost one dollar, the limit is five
q "select t.as_person('platform'); select public.fn_ai_limit_set(t.id('NILE'), 5)" >/dev/null
for _ in $(seq 10); do psql -X -q -At -d "$DB" -c "select public.fn_ai_start(t.id('NILE'), 'race', 'm', 1)" >/dev/null & done
wait
q "select t.ok('two at once', 'ten AI questions never pass the limit together', (select count(*) = 5 from public.ai_usage where feature = 'race') and (select count(*) = 1 from public.workflow_notifications where title ~ '^AI stopped' and tenant_id = t.id('NILE') and message ~ 'of .5.00'))" >/dev/null
# guarantees and claims: what is left goes to one of two
q "select t.as_person('manager'); do \$\$ begin perform t.do(t.rcv('guarantee', jsonb_build_object('guarantee_no', 'G-RACE', 'kind', 'BANK', 'currency', 'EGP', 'amount', 100, 'issued_on', current_date))); end \$\$" >/dev/null
use="do \$\$ begin execute t.gmove('G-RACE', 'USE', '{\"amount\": 70}'); end \$\$"
together manager "$use" approver "$use"
q "select t.ok('two at once', 'a guarantee is not used above its amount', (select sum(amount) = 70 from cst.guarantee_move where guarantee_id = t.gid('G-RACE')) and $(says 'Only 30.00 of this guarantee'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
together manager "do \$\$ begin execute t.drw('RACE-A', 'P-1', 50000); end \$\$" approver "do \$\$ begin execute t.drw('RACE-B', 'P-1', 50000); end \$\$"
q "select t.ok('two at once', 'the last of the paid duty is claimed once', (select count(*) = 1 from cst.claim where claim_no like 'RACE-%') and $(says 'would ask for'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
q "select t.as_person('manager'); do \$\$ begin perform t.do(t.edf('RACE-C', 'X-2', 1000000, 10)); perform t.do(t.step('RACE-C', 'REVIEW')); perform t.as_person('approver'); perform t.do(t.step('RACE-C', 'APPROVE', '{\"note\": \"x\"}')); perform t.allow(t.claim_id('RACE-C')); perform t.do(t.step('RACE-C', 'SUBMIT', '{\"reference\": \"x\"}')); perform t.do(t.step('RACE-C', 'DECIDE', '{\"amount\": 100000, \"reference\": \"x\"}')); end \$\$" >/dev/null
money="do \$\$ begin execute t.step('RACE-C', 'RECEIVE', '{\"amount\": 60000, \"reference\": \"x\"}'); end \$\$"
together manager "$money" approver "$money"
q "select t.ok('two at once', 'the money of a claim is received once', (select sum(amount) = 60000 from cst.claim_event where claim_id = t.claim_id('RACE-C') and action = 'RECEIVE') and $(says 'is still to be received'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
q "select t.as_person('manager'); select t.import('P-RACE', 10, 100, '{\"status\": \"LODGED\"}')" >/dev/null
together manager "do \$\$ begin execute t.paid_sql('P-RACE', 100); end \$\$" approver "do \$\$ begin execute t.paid_sql('P-RACE', 200); end \$\$"
q "select t.ok('two at once', 'two people record the duty paid: the last answer stays', (select paid_amount = 200 from cst.declaration_tax where line_id = t.dline('P-RACE') and tax_type = 'DUTY') and (select status = 'PAID' from cst.declaration where id = t.decl('P-RACE')) and $([ -s "$ERR" ] && echo false || echo true))" >/dev/null
# free zone and economic zone. A period is closed, opened and counted by one of two; a product leaves the zone once
q "select t.as_person('manager'); do \$\$ begin perform t.do(t.zone('period_save', jsonb_build_object('id', t.period('FREE_ZONE', current_date - 30), 'lines', (select jsonb_agg(x || jsonb_build_object('counted', x -> 'book')) from jsonb_array_elements(public.fn_zone_period_lines(t.period('FREE_ZONE', current_date - 30))) x)))); end \$\$" >/dev/null
count() { echo "do \$\$ begin execute t.count_sql(current_date - 30, 'FZ-1/1', $1, 'race'); end \$\$"; }
together manager "$(count 699)" manager "$(count 698)"
q "select t.ok('two at once', 'two people count a lot: the last answer stays', (select counted = 698 from cst.custody_count where period_id = t.period('FREE_ZONE', current_date - 30) and lot_no = 'FZ-1/1') and $([ -s "$ERR" ] && echo false || echo true))" >/dev/null
closing="do \$\$ begin execute t.close_sql(current_date - 30); end \$\$"
together approver "$closing" approver "$closing"
q "select t.ok('two at once', 'a period is closed once', (select status = 'CLOSED' from cst.custody_period where id = t.period('FREE_ZONE', current_date - 30)) and $(says 'is closed'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
opening="do \$\$ begin perform public.fn_zone_period_reopen(t.period('FREE_ZONE', current_date - 30), 'race'); end \$\$"
together manager "$opening" approver "$opening"
q "select t.ok('two at once', 'a period is opened again once', (select status = 'OPEN' from cst.custody_period where id = t.period('FREE_ZONE', current_date - 30)) and $(says 'is open'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
certificate="do \$\$ begin execute t.cert('CC-RACE'); end \$\$"
together manager "$certificate" approver "$certificate"
q "select t.ok('two at once', 'the same certificate number is saved once', (select count(*) = 1 from cst.ez_certificate where certificate_no = 'CC-RACE') and $(says 'already have a certificate'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
q "select t.as_person('manager'); do \$\$ begin perform t.do(t.cert('CC-RACE', jsonb_build_object('id', t.cert_id('CC-RACE')))); perform t.as_person('approver'); perform t.do(t.cert_step('CC-RACE', 'APPROVE', '{\"note\": \"x\"}')); perform t.allow(t.cert_id('CC-RACE')); end \$\$" >/dev/null
letgo="do \$\$ begin execute t.cert_step('CC-RACE', 'RELEASE', '{\"reference\": \"x\"}'); end \$\$"
together manager "$letgo" approver "$letgo"
q "select t.ok('two at once', 'a certificate is released once', (select sum(qty) = 100 from goods_services.custody_release where note = 'CC-RACE') and $(says 'not possible now'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
rule="do \$\$ begin execute t.rule('{\"effective_from\": \"2019-01-01\"}'); end \$\$"
together platform "$rule" platform "$rule"
q "select t.ok('two at once', 'two valuation rules never start on the same day', (select count(*) = 1 from cst.ez_valuation_rule where effective_from = '2019-01-01') and $(says 'already a rule'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
agreed="do \$\$ begin perform t.do(t.origin_rule('T-BOTH', 'CLOTH', '{\"copy\": true, \"rule_code\": \"RACE\"}')); end \$\$"
together platform "$agreed" platform "$agreed"
q "select t.ok('two at once', 'a rule of an agreement is added once', (select count(*) = 1 from goods_services.origin_rule where rule_code = 'RACE') and $(says 'holds on some of these days'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
ending() { echo "do \$\$ begin perform public.fn_ez_rule_end((select id from cst.ez_valuation_rule where effective_from = '2019-01-01'), current_date + $1); end \$\$"; }
together platform "$(ending 1)" platform "$(ending 2)"
q "select t.ok('two at once', 'two people end a rule: the last answer stays', (select effective_to = current_date + 2 from cst.ez_valuation_rule where effective_from = '2019-01-01') and $([ -s "$ERR" ] && echo false || echo true))" >/dev/null

# proofs of origin. The same exported goods are named once per agreement, and a proof is confirmed once
proof() { echo "do \$\$ begin execute t.proof('$1', jsonb_build_object('scheme_code', '', 'lines', jsonb_build_array(jsonb_build_object('consumption_id', t.used_by('O-X2'), 'quantity', 60)))); end \$\$"; }
together manager "$(proof PR-RACE-1)" approver "$(proof PR-RACE-2)"
q "select t.ok('two at once', 'the same exported goods get one proof of origin', (select count(*) = 1 from cst.origin_proof where proof_no like 'PR-RACE-%') and $(says 'only 40 of this export'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
confirming="do \$\$ begin execute t.proof_step('PR-RACE-1', 'CONFIRM'); end \$\$"
together approver "$confirming" approver "$confirming"
q "select t.ok('two at once', 'a proof of origin is confirmed once', (select status = 'CONFIRMED' from cst.origin_proof where proof_no = 'PR-RACE-1') and $(says 'not possible now'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null

# landed cost. An invoice counts once, a cost is taken back once, and a container is in its shipment once
spending="do \$\$ begin execute t.cost('L-1', 'PORT', 77, '{\"invoice_ref\": \"INV-RACE\"}'); end \$\$"
together manager "$spending" approver "$spending"
q "select t.ok('two at once', 'the same invoice becomes a cost once', (select count(*) = 1 from goods_services.landed_charge where invoice_ref = 'INV-RACE') and $(says 'already entered'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
taking="do \$\$ begin execute t.back_sql(t.cost_id('L-1', 'PORT')); end \$\$"
together manager "$taking" approver "$taking"
q "select t.ok('two at once', 'a cost is taken back once', (select count(*) = 2 and sum(amount) = 0 from goods_services.landed_charge where invoice_ref = 'INV-RACE') and $(says 'already taken back'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null
boxing="do \$\$ begin execute t.box('SHIP-L1', 'MSCU1004007', 6); end \$\$"
together manager "$boxing" approver "$boxing"
q "select t.ok('two at once', 'a container is in its shipment once', (select count(*) = 1 from ops.consignment_unit where container_no = 'MSCU1004007') and $(says 'already in the shipment'), '$(tr -d "'" <"$ERR" | head -c 200)')" >/dev/null

# qualified zones. A factory, a period and an invoice are kept once, a rule holds once on a day, and a period is closed once
err() { tr -d "'" <"$ERR" | head -c 200; }
twice() { # twice <person 1> <person 2> <sql that gives the statement>
  together "$1" "do \$\$ begin execute $3; end \$\$" "$2" "do \$\$ begin execute $3; end \$\$"
}
twice manager approver "t.factory('Race mill')"
q "select t.ok('two at once', 'a factory exists once', (select count(*) = 1 from cst.qiz_facility where name = 'Race mill') and $(says 'already have a factory\|already'), '$(err)')" >/dev/null
twice manager approver "t.qperiod('Race mill', -50, -40)"
q "select t.ok('two at once', 'a factory has one period on a day', (select count(*) = 1 from cst.qiz_period where facility_id = t.factory_id('Race mill')) and $(says 'already has a period'), '$(err)')" >/dev/null
twice manager approver "t.qentry(-100, 'INPUT', 'RACE-9', 5)"
q "select t.ok('two at once', 'the same invoice counts once in a period', (select count(*) = 1 from cst.qiz_entry where document_ref = 'RACE-9') and $(says 'already counted'), '$(err)')" >/dev/null
twice platform platform "t.qrule('T_RACE', '{US}', 1, -5)"
q "select t.ok('two at once', 'two rules of the zones with one code: one is kept', (select count(*) = 1 from cst.qiz_rule where rule_code = 'T_RACE') and $(says 'holds on some of these days'), '$(err)')" >/dev/null
twice approver approver "format('select public.fn_qiz_period_close(%L, null)', t.qpid(-200))"
q "select t.ok('two at once', 'a period of a factory is closed once', (select status = 'CLOSED' from cst.qiz_period where id = t.qpid(-200)) and $(says 'is closed'), '$(err)')" >/dev/null

# two admins answer the same pair
together platform "do \$\$ begin execute t.pair('EDF', 'QIZ', 'EXCLUSIVE'); end \$\$" platform "do \$\$ begin execute t.pair('EDF', 'QIZ', 'REVIEW'); end \$\$"
q "select t.ok('two at once', 'two admins answer a pair: the last answer stays', (select count(*) = 1 and bool_and(answer = 'REVIEW') from cst.regime_pair where module_a = 'EDF' and module_b = 'QIZ'), '$(err)')" >/dev/null

# production in a zone. An order is kept, finished and taken back once, and two orders never take more than the store has
twice manager approver "t.order_sql('O-RACE')"
q "select t.ok('two at once', 'two people write the same production order: one is kept', (select count(*) = 1 from cst.ez_order where order_no = 'O-RACE') and $(says 'already have an order'), '$(err)')" >/dev/null
taking="do \$\$ begin execute t.move('O-RACE', 'ISSUE', 500, jsonb_build_object('moved_on', current_date)); end \$\$"
together manager "$taking" approver "$taking"
q "select t.ok('two at once', 'two orders never take more than the store has', (select sum(qty) = 500 from cst.ez_move where order_id = t.order_id('O-RACE')) and $(says 'Only 380 of M-1/1'), '$(err)')" >/dev/null
back="do \$\$ begin perform public.fn_ez_move_undo((select id from cst.ez_move where order_id = t.order_id('O-RACE') and reverses_id is null), 'race'); end \$\$"
together manager "$back" approver "$back"
q "select t.ok('two at once', 'a movement is taken back once', (select count(*) = 1 from cst.ez_move where order_id = t.order_id('O-RACE') and reverses_id is not null) and $(says 'already taken back'), '$(err)')" >/dev/null
q "select t.as_person('manager'); do \$\$ begin perform t.do(t.move('O-RACE', 'ISSUE', 10, jsonb_build_object('moved_on', current_date))); end \$\$" >/dev/null
ready="do \$\$ begin execute t.order_step('O-RACE', 'FINISH', '{\"produced\": 9}'); end \$\$"
together manager "$ready" approver "$ready"
q "select t.ok('two at once', 'an order is finished once', (select status = 'FINISHED' and produced = 9 from cst.ez_order where order_no = 'O-RACE') and $(says 'not possible now'), '$(err)')" >/dev/null

# two people deliver a part of one order at once: each part has its own material, never more than is in work
part="do \$\$ begin execute format('select public.fn_ez_order_part(%L)', jsonb_build_object('id', t.order_id('O-PARTS'), 'produced', 50, 'day', current_date, 'materials', '[{\"item_code\": \"C-MAT\", \"lot_no\": \"M-1/1\", \"qty\": 60}]'::jsonb)); end \$\$"
q "select t.as_person('manager'); do \$\$ begin perform t.do(t.order_sql('O-PARTS')); perform t.do(t.move('O-PARTS', 'ISSUE', 100, jsonb_build_object('moved_on', current_date))); end \$\$" >/dev/null
together manager "$part" approver "$part"
q "select t.ok('two at once', 'two people deliver a part: the material goes into one', (select count(*) = 1 from cst.ez_order where part_of = t.order_id('O-PARTS')) and $(says 'Only 40 of M-1/1'), '$(err)')" >/dev/null

# a programme and a licence of a zone are kept once under one name, and two claims never go above a limit together
twice platform platform "t.programme('Race')"
q "select t.ok('two at once', 'two admins write the same programme: one is kept', (select count(*) = 1 from cst.support_programme where name = 'Race') and $(says 'already a programme'), '$(err)')" >/dev/null
twice manager approver "t.licence('L-RACE')"
q "select t.ok('two at once', 'two people write the same zone licence: one is kept', (select count(*) = 1 from cst.zone_licence where licence_no = 'L-RACE') and $(says 'already have a licence'), '$(err)')" >/dev/null
race_claim() { echo "do \$\$ begin execute t.edf('P-RACE-$1', '$2', 10000, 5, '{\"programme\": \"Race\"}'); end \$\$"; }
together manager "$(race_claim 1 P-X1)" approver "$(race_claim 2 P-X2)"
q "select t.ok('two at once', 'two claims never go above the limit of a programme', (select count(*) = 1 from cst.claim where claim_no like 'P-RACE-%') and $(says 'the limit of the programme is'), '$(err)')" >/dev/null

# the messages of a day are sent once, also when two jobs run at the same moment
q "select t.licence_ends('LD-2', 5)" >/dev/null
q "select t.tell()" >"$ERR.one" & q "select t.tell()" >"$ERR.two" & wait
q "select t.ok('two at once', 'the messages of a day are sent once', least($(cat "$ERR.one"), $(cat "$ERR.two")) = 0 and greatest($(cat "$ERR.one"), $(cat "$ERR.two")) > 0, '$(cat "$ERR.one" "$ERR.two" | tr '\n' ' ')')" >/dev/null
twice manager approver "t.days_sql('{20,2}')"
q "select t.ok('two at once', 'two managers choose the days: one row stays', (select count(*) = 1 and bool_and(notice_days = '{20,2}') from cst.compliance_setting where tenant_id = t.id('NILE')), '$(err)')" >/dev/null

# landed cost: packing, container days and prices of a contract are kept once, whoever is first
twice manager approver "t.pack('W-1/2', '{\"packages\": 7, \"order_ref\": \"PO-1\", \"containers\": [{\"container_no\": \"MSCU1001008\", \"feet\": 40, \"qty\": 10}]}')"
q "select t.ok('two at once', 'two people save the packing: one of them stays', (select count(*) = 1 and max(packages) = 7 from goods_services.lot_packing where lot_no = 'W-1/2') and (select count(*) = 1 from goods_services.lot_container where lot_no = 'W-1/2'), '$(err)')" >/dev/null
q "select t.as_person('manager'); do \$\$ begin perform t.do(t.back_sql(t.cost_id('W-1', 'BOXDAYS'))); perform t.do(t.back_sql(c.id)) from goods_services.landed_charge c where c.consignment_ref = 'W-1' and c.charge_code = 'QUOTED' and c.reverses_id is null and not exists (select 1 from goods_services.landed_charge r where r.reverses_id = c.id); end \$\$" >/dev/null
twice manager approver "t.days_cost('SHIP-W')"
q "select t.ok('two at once', 'two people take over the same container days: one cost', t.live('DAYS') = 'ACTUAL 1000', '$(err)')" >/dev/null
twice manager approver "t.use_price('P-BOX')"
q "select t.ok('two at once', 'two people use the same price: one cost', t.live('PRICE') = 'ESTIMATE 800', '$(err)')" >/dev/null
twice manager approver "t.price('KG', 900, jsonb_build_object('id', t.id('P-KG')))"
q "select t.ok('two at once', 'two people change one price: one row stays', (select count(*) = 1 and max(price) = 900 from ops.contract_price where basis = 'KG'), '$(err)')" >/dev/null

# goods of a lot that leave the country again
twice manager approver "t.back('N-RACE', 'NX-2', 10)"
q "select t.ok('two at once', 'the rest of a lot is exported again once', t.balance('N-RACE') = 0 and $(says 'can be taken'), '$(err)')" >/dev/null
twice manager approver "t.unback(t.back_id('N-RACE'))"
q "select t.ok('two at once', 'goods exported again are taken back once', t.balance('N-RACE') = 10 and $(says 'already taken back'), '$(err)')" >/dev/null

# extra months for a lot: never more than the law allows, and taken back once
twice manager approver "t.longer('GL-2', 9)"
q "select t.ok('two at once', 'the months that are left are given once', (select sum(months) = 12 from goods_services.lot_period_extension where lot_no = 'GL-2/1') and $(says 'allows 0 more months'), '$(err)')" >/dev/null
twice manager approver "t.shorter('GL-2')"
q "select t.ok('two at once', 'extra months are taken back once', (select sum(months) = 3 from goods_services.lot_period_extension where lot_no = 'GL-2/1') and $(says 'already taken back'), '$(err)')" >/dev/null

# the papers of a claim
twice manager approver "t.claim_paper('DB-1', 'race.pdf')"
q "select t.ok('two at once', 'one file becomes one paper of a claim', (select count(*) = 1 from cst.claim_file where file_name = 'race.pdf') and $(says 'already with the claim'), '$(err)')" >/dev/null
twice manager approver "t.unpaper('race.pdf')"
q "select t.ok('two at once', 'a paper is taken out once', $(says 'not with the claim any more'), '$(err)')" >/dev/null

# machinery released temporarily
twice manager approver "t.machine('MC-6')"
q "select t.ok('two at once', 'one import line becomes one machine', (select count(*) = 1 from cst.machine_stay where name = 'Press MC-6') and $(says 'already in the list'), '$(err)')" >/dev/null
twice manager approver "t.charge('MC-6', 'R-RACE')"
q "select t.ok('two at once', 'one receipt is recorded once for a machine', (select count(*) = 1 from cst.machine_payment where receipt = 'R-RACE') and $(says 'already recorded'), '$(err)')" >/dev/null
twice manager approver "t.uncharge('R-RACE')"
q "select t.ok('two at once', 'a charge is taken back once', $(says 'already taken back'), '$(err)')" >/dev/null
twice manager approver "t.unmachine('MC-6')"
q "select t.ok('two at once', 'a machine is taken out once', $(says 'Machine not found'), '$(err)')" >/dev/null

# industrial control. Figures, a paper, an objection and an order are kept once, and nothing leaves work twice
twice manager approver "t.figures('N-RACE', 'STANDARD', jsonb_build_array(t.line('I-RM', 1)))"
q "select t.ok('two at once', 'two people save figures with one number: one is kept', (select count(*) = 1 from cst.norm where norm_no = 'N-RACE') and $(says 'already have figures'), '$(err)')" >/dev/null
q "select t.as_person('manager'); do \$\$ begin perform t.do(t.doc_send('N-RACE') || ' returning 1'); end \$\$" >/dev/null
twice manager approver "t.doc('N-RACE', 'STUDY')"
q "select t.ok('two at once', 'a paper of the authority is added once', (select count(*) = 1 from cst.paper where about_id = t.norm_id('N-RACE')) and $(says 'already with the record'), '$(err)')" >/dev/null
twice manager approver "t.dstep(null, 'OBJECT')"
q "select t.ok('two at once', 'an objection is made once', (select count(*) = 1 from cst.norm_dispute_event e join cst.norm_dispute d on d.id = e.dispute_id where d.material is null and e.action = 'OBJECT') and $(says 'not possible now'), '$(err)')" >/dev/null
twice manager approver "t.mo_sql('MO-RACE')"
q "select t.ok('two at once', 'two people write one order of the factory: one is kept', (select count(*) = 1 from cst.making_order where order_no = 'MO-RACE') and $(says 'already have an order'), '$(err)')" >/dev/null
q "select t.as_person('manager'); do \$\$ begin perform t.do(t.mv('MO-RACE', 'ISSUE', 100)); end \$\$" >/dev/null
twice manager approver "t.mv('MO-RACE', 'RETURN', 100)"
q "select t.ok('two at once', 'two people never take more out of work than is in it', (select count(*) = 1 from cst.making_move where order_id = t.mo('MO-RACE') and kind = 'RETURN') and $(says 'Only 0 of I-RM'), '$(err)')" >/dev/null
back="do \$\$ begin perform public.fn_ica_move_undo((select id from cst.making_move where order_id = t.mo('MO-RACE') and kind = 'RETURN' and reverses_id is null), 'race'); end \$\$"
together manager "$back" approver "$back"
q "select t.ok('two at once', 'a movement of the factory is taken back once', (select count(*) = 1 from cst.making_move where order_id = t.mo('MO-RACE') and reverses_id is not null) and $(says 'already taken back'), '$(err)')" >/dev/null
twice manager approver "t.mo_step('MO-RACE', 'FINISH', '{\"produced\": 90}')"
q "select t.ok('two at once', 'an order of the factory is finished once', (select status = 'FINISHED' from cst.making_order where order_no = 'MO-RACE') and $(says 'not possible now'), '$(err)')" >/dev/null

# industrial development. Each record is kept and approved once, and an approval never gives more than it holds
twice manager approver "t.lic_sql('REG-RACE')"
q "select t.ok('two at once', 'two people write one licence down: one is kept', (select count(*) = 1 from cst.ida_licence where licence_no = 'REG-RACE') and $(says 'already have a document'), '$(err)')" >/dev/null
q "update cst.ida_licence set prepared_by = null where licence_no = 'REG-RACE'; insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path) select tenant_id, 'IDA_LICENCE', id, 'LICENCE', 'x', 'race-licence' from cst.ida_licence where licence_no = 'REG-RACE'" >/dev/null
twice manager approver "t.lic_step('REG-RACE', 'APPROVE')"
q "select t.ok('two at once', 'a licence is approved once', (select status = 'ACTIVE' from cst.ida_licence where licence_no = 'REG-RACE') and $(says 'not possible now'), '$(err)')" >/dev/null
twice manager approver "t.ida('product_save', '{\"product_no\": \"P-RACE\", \"name\": \"x\", \"uom\": \"KG\"}')"
q "select t.ok('two at once', 'two people register one product: one is kept', (select count(*) = 1 from cst.ida_product where product_no = 'P-RACE') and $(says 'there twice'), '$(err)')" >/dev/null
twice manager approver "t.cap('PRACTICAL', 'P-RACE', 'L2', 5)"
q "select t.ok('two at once', 'two people save one capacity: it is there once', (select count(*) = 1 from cst.ida_capacity where product_id = t.prod('P-RACE')), '$(err)')" >/dev/null
twice manager approver "t.need_sql('R-RACE', 'INTERNAL', '[{\"item_code\": \"J-RM\", \"category\": \"RAW_MATERIAL\", \"gross\": 10}]')"
q "select t.ok('two at once', 'two people save requirements with one number: one is kept', (select count(*) = 1 from cst.ida_need where need_no = 'R-RACE') and $(says 'already have figures'), '$(err)')" >/dev/null
q "update cst.ida_need set prepared_by = null where need_no = 'R-RACE'" >/dev/null
twice manager approver "t.need_step('R-RACE', 'APPROVE')"
q "select t.ok('two at once', 'requirements are approved once', t.nstate2('R-RACE') = 'APPROVED' and $(says 'not possible now'), '$(err)')" >/dev/null
twice manager approver "t.take_sql('AP-1', 400, 'PO-RACE', '{\"value\": 10}')"
q "select t.ok('two at once', 'two people never reserve more than an approval holds', (select count(*) = 1 from cst.ida_take where reference = 'PO-RACE') and $(says 'Only 200 of J-RM'), '$(err)')" >/dev/null
twice manager approver "t.take_step('PO-RACE', 'SHIP')"
q "select t.ok('two at once', 'a reservation is moved on once', (select stage = 'SHIPPED' from cst.ida_take where reference = 'PO-RACE') and $(says 'not possible now'), '$(err)')" >/dev/null
twice manager approver "t.lc_sql('LC-RACE', 'CALCULATION', 'COMPONENTS', '[{\"kind\": \"COMPONENT\", \"name\": \"x\", \"value\": 1}]')"
q "select t.ok('two at once', 'two people save local content with one number: one is kept', (select count(*) = 1 from cst.ida_content where content_no = 'LC-RACE') and $(says 'already have figures'), '$(err)')" >/dev/null
q "update cst.ida_content set prepared_by = null where content_no = 'LC-RACE'" >/dev/null
twice manager approver "t.lc_step('LC-RACE', 'APPROVE')"
q "select t.ok('two at once', 'local content is approved once', (t.lc('LC-RACE')).status = 'APPROVED' and $(says 'not possible now'), '$(err)')" >/dev/null

# obligations. One receipt counts once, one decision is taken once, and a lot is never planned or released twice
twice manager approver "t.lmove('OB-2', 'PAYMENT', 5, 'REC-RACE')"
q "select t.ok('two at once', 'two people write one receipt down: one is kept', (select count(*) = 1 from cst.obligation_move where reference = 'REC-RACE') and $(says 'already recorded'), '$(err)')" >/dev/null
q "insert into cst.obligation_move (tenant_id, line_id, component, kind, amount, happened_on, reference, created_by) values (t.id('NILE'), t.dline('OB-2'), 'DUTY', 'INCREASE', 5, current_date, 'DEC-RACE', null)" >/dev/null
twice manager approver "t.lstep('DEC-RACE', 'APPROVE')"
q "select t.ok('two at once', 'a change of an obligation is approved once', (select status = 'APPROVED' from cst.obligation_move where reference = 'DEC-RACE') and $(says 'already decided'), '$(err)')" >/dev/null
twice manager approver "t.treat('FEE')"
q "select t.ok('two at once', 'two people set one treatment: one is kept', (select count(*) = 1 from cst.obligation_treatment where component = 'FEE') and $(says 'already starts'), '$(err)')" >/dev/null
one="do \$\$ begin perform t.do(t.rel('RL-RACE', 'OB-1', 40, jsonb_build_object('new_line_id', t.dline('OB-1L')))); end \$\$"
two="do \$\$ begin perform t.do(t.rel('RL-RACE2', 'OB-1', 61)); end \$\$"
together manager "$one" approver "$two"
q "select t.ok('two at once', 'two people never plan more of a lot than it has', (select count(*) = 1 from cst.regime_move where move_no like 'RL-RACE%') and ($(says 'Only 60') or $(says 'Only 39')), '$(err)')" >/dev/null
q "update cst.regime_move set status = 'WITHDRAWN' where move_no = 'RL-RACE2'" >/dev/null
q "select t.as_person('manager'); do \$\$ begin if (t.rm('RL-RACE')).id is null then perform t.do(t.rel('RL-RACE', 'OB-1', 40, jsonb_build_object('new_line_id', t.dline('OB-1L')))); end if; end \$\$" >/dev/null
q "update cst.regime_move set prepared_by = null where move_no = 'RL-RACE'; select t.rel_paper('RL-RACE')" >/dev/null
twice manager approver "t.rel_step('RL-RACE', 'APPROVE')"
q "select t.ok('two at once', 'a release for the local market is approved once', (t.rm('RL-RACE')).status = 'APPROVED' and $(says 'not possible now'), '$(err)')" >/dev/null
twice manager approver "t.rel_step('RL-RACE', 'FINISH')"
q "select t.ok('two at once', 'a release for the local market is finished once', (select count(*) = 1 from goods_services.custody_release where note = 'RL-RACE') and $(says 'not possible now'), '$(err)')" >/dev/null
twice manager approver "t.longer('TI-1', current_date + 400, 'P-RACE')"
q "select t.ok('two at once', 'one longer stay is written down once', (select count(*) = 1 from cst.machine_extension where permit_no = 'P-RACE') and $(says 'may already stay'), '$(err)')" >/dev/null
twice manager approver "t.not_longer('P-RACE')"
q "select t.ok('two at once', 'a longer stay is taken back once', (select undone_why is not null from cst.machine_extension where permit_no = 'P-RACE') and $(says 'already taken back'), '$(err)')" >/dev/null

# the landed cost after a settlement: it is prepared, approved and reversed once
one="do \$\$ begin perform t.do(t.adj_sql('AD-RACE', 'LA', jsonb_build_object('settlement_id', (t.stl('ST-L')).id))); end \$\$"
two="do \$\$ begin perform t.do(t.adj_sql('AD-RACE2', 'LA', jsonb_build_object('settlement_id', (t.stl('ST-L')).id))); end \$\$"
together manager "$one" approver "$two"
q "select t.ok('two at once', 'a settlement is prepared for the landed cost once', (select count(*) = 1 from cst.cost_adjustment where adjustment_no like 'AD-RACE%') and $(says 'already being prepared'), '$(err)')" >/dev/null
q "update cst.cost_adjustment set adjustment_no = 'AD-RACE', prepared_by = null, status = 'REVIEWED' where adjustment_no like 'AD-RACE%'" >/dev/null
twice manager approver "t.astep('AD-RACE', 'APPROVED')"
q "select t.ok('two at once', 'a landed cost adjustment is approved once', (select count(*) = 1 from cst.cost_adjustment_event where adjustment_id = (t.adj('AD-RACE')).id and action = 'APPROVED') and $(says 'does not fit'), '$(err)')" >/dev/null
twice manager approver "format('select public.fn_lca_reverse(%L, ''race'')', (t.adj('AD-RACE')).id)"
q "select t.ok('two at once', 'a landed cost adjustment is reversed once', (select count(*) = 1 from cst.cost_adjustment where reverses_id = (t.adj('AD-RACE')).id) and $(says 'already'), '$(err)')" >/dev/null
twice manager manager "t.ask('X-Q', 'SALE', 'YES')"
q "select t.ok('two at once', 'both answers to a question of a zone export stay, one counts', (select count(*) = 2 from cst.qiz_check where entry_id = t.qeid('X-Q') and topic = 'SALE'), '$(err)')" >/dev/null

# fiscal years and settlements. A year, a period and a report are kept once, and duty is never settled or paid twice
twice manager approver "t.year_sql('RACE', '2020-01-01', '2020-12-31')"
q "select t.ok('two at once', 'two people set up one fiscal year: one is kept', (select count(*) = 1 from cst.fiscal_year where code = 'RACE') and $(says 'belong to another'), '$(err)')" >/dev/null
twice manager approver "t.lock_sql('RACE', '2020-03-15', true)"
q "select t.ok('two at once', 'a period is closed once', (select count(*) = 1 from cst.fiscal_event where year_id = t.yr('RACE') and what = 'PERIOD_CLOSED') and $(says 'done already'), '$(err)')" >/dev/null
twice manager approver "format('select public.fn_fyr_report_make(%L, ''race'')', t.yr('2025'))"
q "select t.ok('two at once', 'the yearly report has one current version', (select count(*) = 1 from cst.yearly_report where year_id = t.yr('2025') and status = 'CURRENT'), '$(err)')" >/dev/null
twice manager approver "t.ystep('2025', 'PRODUCTION_REVIEW')"
q "select t.ok('two at once', 'one review of the yearly report is written down once', (select count(*) = 1 from cst.yearly_step where report_id = (t.rep('2025')).id and step = 'PRODUCTION_REVIEW') and $(says 'done already'), '$(err)')" >/dev/null
q "update cst.yearly_report set prepared_by = null where status = 'CURRENT' and year_id = t.yr('2025');
  insert into cst.yearly_step (tenant_id, report_id, step, done_on) select tenant_id, id, x, current_date from cst.yearly_report cross join unnest('{FINANCE_ACKNOWLEDGED,POSTING_CHECKED,CUSTOMS_CLOSED}'::text[]) x where status = 'CURRENT' and year_id = t.yr('2025');
  insert into cst.yearly_step (tenant_id, report_id, step, done_on) select r.tenant_id, r.id, x, current_date from cst.yearly_report r cross join unnest('{APPROVAL,SUBMITTED,ACKNOWLEDGED}'::text[]) x where r.status = 'CURRENT' and r.year_id = t.yr('2025') and not exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.step = x and s.undone_why is null);
  update cst.settlement set internal = 'WITHDRAWN', customs = 'NOT_SENT' where year_id = t.yr('2025')" >/dev/null
twice manager approver "t.ans_sql((select e.exposure_no from cst.fn_exposures(t.id('NILE'), t.yr('2025')) f join cst.exposure e on e.id = f.id where f.state = 'OPEN' order by 1 limit 1), 'WAIVED', '{\"reference\": \"RACE\"}')"
q "select t.ok('two at once', 'a difference is answered once', (select count(*) = 1 from cst.exposure_answer where reference = 'RACE') and $(says 'Nothing of this difference'), '$(err)')" >/dev/null
q "update cst.exposure_answer set prepared_by = null where reference = 'RACE'; insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path) select tenant_id, 'EXPOSURE_ANSWER', id, 'DECISION', 'p.pdf', tenant_id || '/papers/' || id || '/p.pdf' from cst.exposure_answer where reference = 'RACE'" >/dev/null
twice manager approver "(select format('select public.fn_exp_answer_step(%L, ''APPROVE'')', id) from cst.exposure_answer where reference = 'RACE')"
q "select t.ok('two at once', 'an answer is decided once', (select status = 'APPROVED' from cst.exposure_answer where reference = 'RACE') and $(says 'does not fit'), '$(err)')" >/dev/null
q "insert into cst.exposure_answer (tenant_id, exposure_id, kind, qty, duty, vat, reference, reason, status, decided_at) select f.tenant_id, f.id, 'OTHER', f.left_qty, f.left_duty, f.left_vat, 'REST', 'race', 'APPROVED', now() from (select e.tenant_id, x.* from cst.fn_exposures(t.id('NILE'), t.yr('2025')) x join cst.exposure e on e.id = x.id) f where f.state = 'OPEN'" >/dev/null
q "update cst.fiscal_year set created_by = null where code = '2025'" >/dev/null
twice manager approver "format('select public.fn_fyr_close(%L, true)', t.yr('2025'))"
q "select t.ok('two at once', 'a fiscal year is closed once', (select status = 'CLOSED' from cst.fiscal_year where code = '2025') and $(says 'done already'), '$(err)')" >/dev/null
twice manager approver "t.rpc('fn_stl_rule_save', '{\"month_pct\": 1.5, \"vat_pct\": 14, \"regime\": \"QIZ\", \"basis\": \"race\", \"valid_from\": \"2025-12-01\"}')"
q "select t.ok('two at once', 'two people set one rule of the charge: one is kept', (select count(*) = 1 from cst.charge_rule where basis = 'race') and $(says 'already starts'), '$(err)')" >/dev/null
twice manager approver "t.rule_step('race', 'REFUSE', 'race')"
q "select t.ok('two at once', 'a rule of the charge is decided once', (select status = 'REFUSED' from cst.charge_rule where basis = 'race') and $(says 'does not fit'), '$(err)')" >/dev/null
twice platform platform "t.back_rule('{\"refund_pct\": 50, \"return_months\": 3, \"effective_from\": \"2031-01-01\", \"basis\": \"race\"}')"
q "select t.ok('two at once', 'two people set one rule for refused goods: one is kept', (select count(*) = 1 from cst.refused_goods_rule where basis = 'race') and $(says 'newer rule'), '$(err)')" >/dev/null
one="do \$\$ begin perform t.do(t.stl_sql('ST-RACE', 'YB', 150000)); end \$\$"
two="do \$\$ begin perform t.do(t.stl_sql('ST-RACE2', 'YB', 150000)); end \$\$"
together manager "$one" approver "$two"
q "select t.ok('two at once', 'two people never settle more than the duty of a line', (select count(*) = 1 from cst.settlement where settlement_no like 'ST-RACE%') and $(says 'Other settlements hold'), '$(err)')" >/dev/null
q "update cst.settlement set settlement_no = 'ST-RACE', prepared_by = null, internal = 'REVIEWED' where settlement_no like 'ST-RACE%'" >/dev/null
twice manager approver "t.sstep('ST-RACE', 'APPROVE')"
q "select t.ok('two at once', 'a settlement is approved once', (select count(*) = 1 from cst.settlement_event where settlement_id = (t.stl('ST-RACE')).id and action = 'APPROVE') and $(says 'does not fit'), '$(err)')" >/dev/null
q "select t.as_person('manager'); do \$\$ begin perform t.allow((t.stl('ST-RACE')).id); perform t.do(t.sstep('ST-RACE', 'SUBMIT', '{\"reference\": \"L\", \"note\": \"race\"}')); perform t.do(t.sstep('ST-RACE', 'ASSESS', '{\"reference\": \"A\", \"duty\": 100, \"charge\": 0, \"vat\": 0}'));
  perform t.do(t.sstep('ST-RACE', 'ACCEPT')); perform t.do(t.sstep('ST-RACE', 'AUTHORISE')); end \$\$" >/dev/null
one="do \$\$ begin perform t.do(t.spay('ST-RACE', 'RR-1', '{\"duty\": 60}')); end \$\$"
two="do \$\$ begin perform t.do(t.spay('ST-RACE', 'RR-2', '{\"duty\": 60}')); end \$\$"
together manager "$one" approver "$two"
q "select t.ok('two at once', 'two people never pay more than is open on a settlement', (select count(*) = 1 from cst.settlement_payment where receipt like 'RR-%') and $(says 'Only 40'), '$(err)')" >/dev/null
twice manager approver "(select format('select public.fn_stl_pay_undo(%s, ''race'')', max(id)) from cst.settlement_payment)"
q "select t.ok('two at once', 'a payment of a settlement is undone once', (select count(*) = 1 from cst.obligation_move where line_id = t.dline('YB') and kind = 'REVERSAL' and reference like '%RR-%') and $(says 'does not count any more'), '$(err)')" >/dev/null
twice purchaser manager "t.confirm_sql(4, 20, '{\"reference\": \"RACE\"}')"
q "select t.ok('two at once', 'two people never confirm more of an order line than was ordered', (select count(*) = 1 from ops.order_confirmation where reference = 'RACE') and $(says 'Only 10'), '$(err)')" >/dev/null
one="do \$\$ begin perform t.do(t.ship_sql(4, 'Q-1', 20)); end \$\$"
two="do \$\$ begin perform t.do(t.ship_sql(4, 'Q-2', 20)); end \$\$"
together purchaser "$one" manager "$two"
q "select t.ok('two at once', 'two people never ship more of an order line than was ordered', (select sum(quantity) = 20 from ops.shipment_line where po_line_id = t.q_line(4)) and $(says 'Only 10'), '$(err)')" >/dev/null
twice manager approver "t.tariff_sql(40, jsonb_build_object('change_from', current_date + 30))"
q "select t.ok('two at once', 'two people change one tariff: one version begins', (select count(*) = 1 from ops.tariff_line where contract_id = t.id('Q-TARIFF') and valid_from = current_date + 30), '$(err)')" >/dev/null
twice manager approver "t.bill_sql('B-RACE', 5)"
q "select t.ok('two at once', 'one bill entered by two people is kept once', (select count(*) = 1 from ops.service_bill where bill_no = 'B-RACE') and $(says 'entered already'), '$(err)')" >/dev/null
twice manager approver "t.bill_step('B-RACE', 'DISPUTE')"
q "select t.ok('two at once', 'a bill is put in dispute once', (select count(*) = 1 from ops.service_bill_event where bill_id = (t.bill('B-RACE')).id and action = 'DISPUTE') and $(says 'does not fit'), '$(err)')" >/dev/null
q "select t.as_person('manager'); do \$\$ begin perform t.do(t.bill_step('B-RACE', 'WITHDRAW')); end \$\$" >/dev/null
twice manager approver "t.file_sql('Q-1', true)"
q "select t.ok('two at once', 'the file of a shipment is closed once', (select action = 'CLOSED' from ops.shipment_file_event where shipment_id = t.id('Q-1') order by id desc limit 1) and $(says 'done already'), '$(err)')" >/dev/null
twice manager approver "t.books_sql('J-RACE', 5)"
q "select t.ok('two at once', 'two people read in one file of the books: one entry stays', (select count(*) = 1 from cst.books_entry where entry_no = 'J-RACE'), '$(err)')" >/dev/null
twice manager approver "t.money_in('G7-1', 5, '{\"reference\": \"RACE\"}')"
q "select t.ok('two at once', 'one paper of the bank entered by two people counts once', (select count(*) = 1 from cst.export_receipt where reference = 'RACE') and $(says 'entered for this export already'), '$(err)')" >/dev/null
q "select t.as_person('manager'); do \$\$ begin perform t.do(t.lg('L-RACE', 900)); end \$\$" >/dev/null
twice manager approver "t.gmove('L-C', 'REPLACE', jsonb_build_object('reference', 'RACE', 'other_id', t.gid('L-RACE')))"
q "select t.ok('two at once', 'one change of a guarantee waits', (select count(*) = 1 from cst.guarantee_request where guarantee_id = t.gid('L-C') and status = 'PROPOSED') and $(says 'waits for a second person'), '$(err)')" >/dev/null
q "update cst.guarantee_request set prepared_by = null where guarantee_id = t.gid('L-C') and status = 'PROPOSED'" >/dev/null
twice manager approver "t.gstep('L-C', 'APPROVE')"
q "select t.ok('two at once', 'a guarantee is replaced once', (select sum(amount) = 600 from cst.guarantee_move where guarantee_id = t.gid('L-RACE') and kind = 'USE') and $(says 'decided already'), '$(err)')" >/dev/null
twice manager approver "t.level_sql('[{\"measure\": \"CLEARING_DAYS\", \"days\": 6}]')"
q "select t.ok('two at once', 'two people save one service level: one stays', (select count(*) = 1 from ops.contract_level where contract_id = t.id('L-CONTRACT') and target_days = 6), '$(err)')" >/dev/null
twice manager approver "t.hand_sql('warehouse', jsonb_build_object('from_user', t.id('manager')))"
q "select t.ok('two at once', 'the same days are handed over once', (select count(*) = 1 from ops.approval_handover where to_user = t.id('warehouse')) and $(says 'in these days already'), '$(err)')" >/dev/null
twice manager approver "t.decide('BILL', t.wait_bill('Of the stand-in'), true, 'Agreed')"
q "select t.ok('two at once', 'an approval is decided once', (select count(*) = 1 from ops.approval_decision where item = t.wait_bill('Of the stand-in')), '$(err)')" >/dev/null
q "select t.as_person('manager'); select t.up_ship('UP-RACE', 'module')" >/dev/null
twice manager approver "t.up_put('UP-RACE', '{UP-1}')"
q "select t.ok('two at once', 'the orders of a shipment are chosen once', (select count(*) = 1 from ops.shipment_order where shipment_id = t.id('UP-RACE')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
q "update ops.order_control set from_day = current_date - 30 where tenant_id = t.id('NILE')" >/dev/null
# approved orders: the last goods of a line go once, a step is written down once, a message of the ERP counts once
for kind in PO SO; do
  tpl=$([ $kind = PO ] && echo template || echo t_out)
  twice manager approver "t.from_sql(jsonb_build_array(jsonb_build_object('line_id', t.ol('R-$kind'), 'qty', 6)), '$tpl')"
  q "select t.ok('two at once', 'the last goods of an order go on one shipment ($kind)', (select sum(quantity) = 6 from ops.shipment_line where t.ol('R-$kind') in (po_line_id, so_line_id)) and $(says 'left to ship'), '$(err)')" >/dev/null
done
q "select t.keep('R-X', x.shipment_id) from ops.shipment_line x where x.so_line_id = t.ol('R-SO')" >/dev/null
q "select t.as_shipment(t.id('R-X'))" >/dev/null
twice manager approver "t.went('R-X', 'PICKED', 6)"
q "select t.ok('two at once', 'the same goods are picked once', (select count(*) = 1 from ops.shipment_line_event where shipment_line_id = t.sline('R-X')) and $(says 'left to pick'), '$(err)')" >/dev/null
twice manager approver "t.rpc('fn_order_source_save', '{\"name\": \"RACE\", \"kinds\": [\"PO\"]}')"
q "select t.ok('two at once', 'a system is connected once', (select count(*) = 1 from ops.order_source where name = 'RACE') and $(says 'open already'), '$(err)')" >/dev/null
send="do \$\$ begin perform t.erp(t.msg('M-RACE', 'E-RACE', 1, jsonb_build_array(t.o_line(1, 'T-RAW', 5)))); end \$\$"
together manager "$send" approver "$send"
q "select t.ok('two at once', 'a message sent twice at once makes one order', (select count(*) = 1 from public.purchase_orders where order_no = 'E-RACE') and (select tries = 2 from ops.order_message where message_id = 'M-RACE') and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
# the ERP cuts the order while somebody puts its goods on a shipment: whoever is second sees what the first one did
together manager "do \$\$ begin perform t.do(t.from_sql(jsonb_build_array(jsonb_build_object('line_id', (select id from public.purchase_order_lines where order_id = t.erp_order('E-RACE')), 'qty', 5)))); end \$\$" manager "do \$\$ begin perform t.erp(t.msg('M-RACE2', 'E-RACE', 2, jsonb_build_array(t.o_line(1, 'T-RAW', 2)))); end \$\$"
q "select t.erp_order('E-RACE')" >/dev/null
q "select t.keep('R-CUT', x.shipment_id) from ops.shipment_line x where x.po_line_id = t.ol('E-RACE')" >/dev/null
q "select t.as_person('manager'); select t.ok('two at once', 'an order cut while its goods go on a shipment: the surplus is seen', t.holds('R-CUT') = 'TOO_MUCH:1:3', t.holds('R-CUT'))" >/dev/null

# one order, two imports: one share waits, and it is decided once
twice manager approver "t.share_sql('SO-1', 'LINES', 120, 50, '{\"reference\": \"RACE\"}')"
q "select t.ok('two at once', 'one share of an order waits', (select count(*) = 1 from cst.order_share where reference = 'RACE') and $(says 'waits for an approval'), '$(err)')" >/dev/null
q "update cst.order_share set prepared_by = null where reference = 'RACE'; select t.decision('ORDER_SHARE', (t.shr('SO-1')).id)" >/dev/null
twice manager approver "t.shr_step('SO-1', 'APPROVE')"
q "select t.ok('two at once', 'a share is decided once', (select status = 'APPROVED' from cst.order_share where reference = 'RACE') and $(says 'does not fit'), '$(err)')" >/dev/null

# a rate for the books and an exception for an unconfirmed rule: written down once and decided once
twice manager approver "t.rate_sql(1.1, current_date, 'EUR', 'USD', 'RACE')"
q "select t.ok('two at once', 'one rate for a day is written down', (select count(*) = 1 from cst.fx_rate where source = 'RACE') and $(says 'a rate for these currencies'), '$(err)')" >/dev/null
q "update cst.fx_rate set created_by = null where source = 'RACE'" >/dev/null
twice manager approver "t.rate_step(1.1, 'APPROVE')"
q "select t.ok('two at once', 'a rate is decided once', (select status = 'APPROVED' from cst.fx_rate where source = 'RACE') and $(says 'does not fit'), '$(err)')" >/dev/null
twice manager approver "t.exc_sql('RACE', array[(t.stl('EX-T')).id])"
q "select t.ok('two at once', 'one exception under a number', (select count(*) = 1 from cst.rule_exception where exception_no = 'RACE') and $(says 'already used'), '$(err)')" >/dev/null
q "update cst.rule_exception set prepared_by = null where exception_no = 'RACE'; update cst.settlement set prepared_by = null where settlement_no = 'EX-T'; select t.decision('RULE_EXCEPTION', (t.exc('RACE')).id)" >/dev/null
twice manager approver "t.exc_step('RACE', 'APPROVE')"
q "select t.ok('two at once', 'an exception is decided once', (t.exc('RACE')).status = 'APPROVED' and $(says 'does not fit'), '$(err)')" >/dev/null

# work roles: given once, taken away once, and one choice for a role
twice manager approver "t.give('w_stock', 'SHIPPING_COORDINATOR')"
q "select t.ok('two at once', 'a work role is given once', (select count(*) = 1 from ops.work_role_grant where user_id = t.id('w_stock') and role_code = 'SHIPPING_COORDINATOR') and $(says 'in these days already'), '$(err)')" >/dev/null
twice manager approver "t.take('w_stock', 'SHIPPING_COORDINATOR', 'RACE')"
q "select t.ok('two at once', 'a work role is taken away once', (select ended_why = 'RACE' from ops.work_role_grant where id = t.grant_of('w_stock', 'SHIPPING_COORDINATOR')) and $(says 'ended already'), '$(err)')" >/dev/null
twice manager approver "t.right_sql('WAREHOUSE_MANAGER', 'COST', 'SEE')"
q "select t.ok('two at once', 'two people choose for one role: one choice stays', (select count(*) = 1 from ops.work_right where role_code = 'WAREHOUSE_MANAGER' and area = 'COST' and tenant_id = t.id('NILE')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null

# declared quantities: the last kilos of a shipment go on one declaration, a decision of customs and an incident are settled once
together manager "do \$\$ begin perform t.do(t.k_in('KR-A', 'K-RS', jsonb_build_array(t.k_line('T-RAW', 60)))); end \$\$" approver "do \$\$ begin perform t.do(t.k_in('KR-B', 'K-RS', jsonb_build_array(t.k_line('T-RAW', 60)))); end \$\$"
q "select t.ok('two at once', 'two declarations never take the same goods', t.k_filed('K-RS') = 60 and (select count(*) = 1 from cst.declaration where declaration_no in ('KR-A', 'KR-B')) and $(says 'only 40 KG'), '$(err)')" >/dev/null
twice manager approver "t.fix((select declaration_no from cst.declaration where declaration_no in ('KR-A', 'KR-B')), 'CANCEL')"
q "select t.ok('two at once', 'one correction of a declaration waits', (select count(*) = 1 from cst.declaration_correction c join cst.declaration d on d.id = c.declaration_id where d.declaration_no in ('KR-A', 'KR-B')) and $(says 'open already'), '$(err)')" >/dev/null
q "update cst.declaration_correction set asked_by = null where declaration_id = (select id from cst.declaration where declaration_no in ('KR-A', 'KR-B'))" >/dev/null
twice manager approver "t.fix_say((select declaration_no from cst.declaration where declaration_no in ('KR-A', 'KR-B')), true)"
q "select t.ok('two at once', 'a correction is confirmed once, and the goods are free once', t.k_filed('K-RS') = 0 and $(says 'settled already'), '$(err)')" >/dev/null
q "update ops.movement_incident i set reported_by = null from ops.shipment_line x where x.id = i.shipment_line_id and x.shipment_id = t.id('K-RX')" >/dev/null
twice manager approver "t.settled('K-RX', 'FACT')"
q "select t.ok('two at once', 'an incident is settled once', (select bool_and(i.outcome = 'FACT') from ops.movement_incident i join ops.shipment_line x on x.id = i.shipment_line_id where x.shipment_id = t.id('K-RX')) and $(says 'settled already'), '$(err)')" >/dev/null

# compliance tests: one run at a time, stopped once, reviewed once by one person; a right, a defect and a reset once
twice platform two_factor_super "\$x\$select public.fn_compliance_ask('ALL')\$x\$"
q "select t.ok('two at once', 'two people ask for compliance tests: one run waits', (select count(*) = 1 from ops.compliance_run where status = 'QUEUED') and $(says 'not finished yet\|ux_compliance_run_open'), '$(err)')" >/dev/null
twice platform two_factor_super "format('select public.fn_compliance_stop(%L)', t.run_at())"
q "select t.ok('two at once', 'a compliance run is stopped once', $(says 'ended already'), '$(err)')" >/dev/null
q "update ops.compliance_run set status = 'DONE', asked_by = null where id = t.run_at()" >/dev/null
twice platform two_factor_super "t.review_sql()"
q "select t.ok('two at once', 'a compliance run is reviewed once', $(says 'reviewed already'), '$(err)')" >/dev/null
twice platform two_factor_super "t.defect_sql('T3')"
q "select t.ok('two at once', 'a defect changed by two people keeps the last words', (select count(*) = 1 and bool_and(cause = 'Wrong rate') from ops.compliance_defect where test_id = 'T3' and status <> 'CLOSED') and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice two_factor_super two_factor_super "t.may_sql('platform_2', 'RUN')"
q "select t.ok('two at once', 'a right for compliance tests is given once', (select count(*) = 1 from ops.compliance_right where person = t.id('platform_2') and what = 'RUN') and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice platform two_factor_super "\$x\$select public.fn_compliance_reset('Both')\$x\$"
q "select t.ok('two at once', 'two resets of the demo data both keep the evidence', (select count(*) = 2 and bool_and(note like '%\"evidence_kept\": true%') from ops.compliance_event where what = 'DEMO_RESET' and note like 'Both %'), '$(err)')" >/dev/null

# machinery on orders: a rule, its approval, the use and a loss count once
twice manager approver "t.eq_rule('TOOL', 'REPAIR', '{HOME_USE}')"
q "select t.ok('two at once', 'two people write the same rule for machinery: one stays', (select count(*) = 1 from ops.order_class where kind = 'TOOL' and purpose = 'REPAIR') and $(says 'on these days already'), '$(err)')" >/dev/null
q "update ops.order_class set created_by = null where kind = 'TOOL' and purpose = 'REPAIR'" >/dev/null
twice manager approver "t.eq_step('TOOL', 'REPAIR', 'APPROVE')"
q "select t.ok('two at once', 'a rule for machinery is decided once', $(says 'does not fit'), '$(err)')" >/dev/null
twice manager approver "t.use_of('EQ-1', 3, 'REPAIR')"
q "select t.ok('two at once', 'a use of a machine is named once', (select purpose = 'REPAIR' from ops.order_line_use where po_line_id = t.ol('EQ-1', 3)) and $(says 'recorded already'), '$(err)')" >/dev/null
q "select t.as_person('manager'); select t.do(t.machine('MC-6'))" >/dev/null
twice manager approver "t.moved('Press MC-6', 'MISSING', null, '{\"note\": \"Race\"}')"
q "select t.ok('two at once', 'a machine is missing once', (select count(*) = 1 from cst.machine_move where note = 'Race') and $(says 'is missing'), '$(err)')" >/dev/null

# exchange differences, the yearly report in the background, customs offices and legal sources: each step counts once
twice manager approver "t.fx_rule('Policy RACE', '{\"valid_from\": \"2026-01-02\"}')"
q "select t.ok('two at once', 'one rule for exchange differences from one day', (select count(*) = 1 from cst.fx_rule where basis = 'Policy RACE') and $(says 'already'), '$(err)')" >/dev/null
q "update cst.fx_rule set created_by = null where basis = 'Policy RACE'" >/dev/null
twice manager approver "t.fx_rule_step('Policy RACE', 'APPROVE')"
q "select t.ok('two at once', 'a rule for exchange differences is decided once', (select status = 'APPROVED' from cst.fx_rule where basis = 'Policy RACE') and $(says 'does not fit'), '$(err)')" >/dev/null
q "update cst.fx_entry set status = 'WITHDRAWN' where status = 'PREPARED'" >/dev/null
twice manager approver "t.fx_book('CORRECTION')"
q "select t.ok('two at once', 'the entry of an exchange difference is prepared once', (select count(*) = 1 from cst.fx_entry where status = 'PREPARED') and $(says 'already'), '$(err)')" >/dev/null
q "update cst.fx_entry set prepared_by = null where status = 'PREPARED'" >/dev/null
twice manager approver "t.fx_step('APPROVE')"
q "select t.ok('two at once', 'the entry of an exchange difference is decided once', (t.fx_entry()).status = 'APPROVED' and $(says 'does not fit'), '$(err)')" >/dev/null
twice manager approver "t.ask_report('2018', 'RACE')"
q "select t.ok('two at once', 'one yearly report is made in the background', (select count(*) = 1 from cst.year_job where note = 'RACE') and $(says 'in the background already\|ux_year_job'), '$(err)')" >/dev/null
twice manager approver "t.job_do('2018', 'STOP')"
q "select t.ok('two at once', 'work in the background is stopped once', (t.year_job('2018')).status = 'STOPPED' and $(says 'does not fit\|worked on right now'), '$(err)')" >/dev/null
twice manager platform "t.offices('{\"title\": \"RACE\"}')"
q "select t.ok('two at once', 'one list of customs offices waits for a country', (select count(*) = 1 from md.office_list where title = 'RACE') and $(says 'waits for its approval already'), '$(err)')" >/dev/null
q "update md.office_list set created_by = null where title = 'RACE'" >/dev/null
twice platform two_factor_super "t.offices_do('APPROVE')"
q "select t.ok('two at once', 'a list of customs offices is decided once', (select status = 'APPROVED' from md.office_list where title = 'RACE') and $(says 'does not fit'), '$(err)')" >/dev/null
twice platform two_factor_super "t.reading('{\"found\": \"RACE\"}')"
q "select t.ok('two at once', 'the same reading of a legal source is written down once', (select count(*) = 1 from cst.reg_check where found = 'RACE') and $(says 'written down already'), '$(err)')" >/dev/null
one="do \$\$ begin perform t.do(t.m_use(null, 500, true)); end \$\$"
together manager "$one" approver "$one"
q "select t.ok('two at once', 'two exports never take what is kept for an order', t.balance('MI-1') + t.balance('MI-2') + t.balance('MI-S') = 100 and t.m_kept('MS-1') = 100, concat_ws(' ', t.balance('MI-1'), t.balance('MI-2'), t.balance('MI-S'), t.m_kept('MS-1'), '$(err)'))" >/dev/null
one="do \$\$ begin perform t.do(t.m_for('MP-1', '{\"MS-1\": 500}')); end \$\$"
two="do \$\$ begin perform t.do(t.m_for('MP-1', '{\"MS-1\": 600}')); end \$\$"
together manager "$one" purchaser "$two"
q "select t.ok('two at once', 'two people split one order line: the last answer stays', (select count(*) = 1 and sum(qty) = 600 from ops.made_for), '$(err)')" >/dev/null
# the portals of the service providers (89_work_of_providers.sql)
twice manager approver "t.pv_give('CLEARANCE', 'T-BROKE', null, 'L-AIR')"
q "select t.ok('two at once', 'the clearance of a shipment is given once', (select count(*) = 1 from ops.provider_job j where j.shipment_id = t.id('L-AIR') and j.slot = 'CLEARANCE' and j.status = 'NEW'), '$(err)')" >/dev/null
twice broke_person broke_two "t.pv_pstep('CLEARANCE', '{\"code\": \"INSPECTED\"}')"
q "select t.ok('two at once', 'a step of a job is reported once', (select count(*) = 1 from ops.provider_job_event e where e.job_id = t.pv_job('L-1ST', 'CLEARANCE') and e.code = 'INSPECTED') and $(says 'entered already'), '$(err)')" >/dev/null
q "select t.as_person('broke_person'); select t.do(t.pv_pcost('CLEARANCE', '{\"description\": \"RACE\", \"amount\": 70, \"rebill\": true, \"node\": \"POD\", \"paper\": \"R\"}')); select t.keep('race_cost', (select c.id from ops.provider_cost c where c.description = 'RACE'))" >/dev/null
twice broke_person broke_two "t.cl_bill(jsonb_build_array(t.cl_line('race_cost', 70)))"
q "select t.ok('two at once', 'money paid for a customer is on one claim request only', (select count(*) = 1 from ops.provider_invoice_line l where l.cost_id = t.id('race_cost')) and $(says 'claimed already'), '$(err)')" >/dev/null
q "select t.as_person('broke_person'); select public.fn_provider_receipt_save(t.id('race_cost'), jsonb_build_object('paper', 'R', 'path', t.cl_file(), 'file', 'r.pdf')); select t.keep('race_claim', (select l.invoice_id from ops.provider_invoice_line l where l.cost_id = t.id('race_cost'))); select public.fn_provider_invoice_send(t.id('race_claim'))" >/dev/null
twice manager approver "format('select public.fn_claim_decide(%L)', t.id('race_claim'))"
q "select t.ok('two at once', 'a claim request is decided once', (select i.status = 'ACCEPTED' from ops.provider_invoice i where i.id = t.id('race_claim')) and $(says 'answered already'), '$(err)')" >/dev/null
q "select t.as_person('broke_person'); select t.keep('race_bill', t.do(t.pv_bill(jsonb_build_array(t.pv_bill_line('CLEARANCE'))))::uuid)" >/dev/null
twice broke_person broke_two "t.pv_on_inv('invoice_send', 'race_bill')"
q "select t.ok('two at once', 'an invoice to a customer is sent once', (select i.status = 'SENT' from ops.provider_invoice i where i.id = t.id('race_bill')) and $(says 'sent already'), '$(err)')" >/dev/null
twice manager approver "t.pv_on_inv('bill_decide', 'race_bill', ', true')"
q "select t.ok('two at once', 'an invoice of a provider is accepted once', (select i.status = 'ACCEPTED' from ops.provider_invoice i where i.id = t.id('race_bill')) and $(says 'answered already'), '$(err)')" >/dev/null

# a module is switched off and a request comes in at the same moment, once in each order: only one of the two
off="select public.fn_module_save('LIN', false)"
q "create function t.race_request() returns void language sql security definer set search_path = '' as \$\$ insert into public.shipments (tenant_id, module_id, template_id, reference, status, is_request) select t.id('OTHER'), m.id, t.id('template'), 'RACE-MODULE', 'PENDING', true from public.modules m where m.code::text = 'LIN' \$\$" >/dev/null
new="select t.race_request()"
one="(select count(*) from public.shipments where reference = 'RACE-MODULE') + (case when public.fn_org_module_on(t.id('OTHER'), 'LIN') then 0 else 1 end) = 1"
together other_manager "$off" other_manager "$new"
q "select t.ok('two at once', 'a module goes off and the request that came later is refused', $one and not public.fn_org_module_on(t.id('OTHER'), 'LIN') and $(says 'is switched off'))" >/dev/null
q "update public.organization_module_settings set enabled = true where organization_id = t.id('OTHER') and module_code = 'LIN'" >/dev/null
together other_manager "$new" other_manager "$off"
q "select t.ok('two at once', 'a request came first and the module stays on', $one and public.fn_org_module_on(t.id('OTHER'), 'LIN'))" >/dev/null

# stock by lot (89_zz_stock_by_lot.sql)
q "select t.as_person('warehouse'); select t.do(t.again('ST-IN2', 'Race')); select t.do(t.store('ST-IN2', -1, '10'))" >/dev/null
twice warehouse manager "t.grn('ST-IN2', '[{\"lot\": \"RACE-1\", \"qty\": 10}]', 'GRN-R')"
q "select t.ok('two at once', 'one receipt brings the goods into stock once', t.entries('T-RAW', 'RACE-1') = 1 and t.booked('T-RAW', 'RACE-1') = '10 usable 0 held', '$(err)')" >/dev/null
twice warehouse manager "t.opening('T-RAW', 'RACE-2', '10', 'COUNT-R', '00000000-0000-4000-8000-000000000009')"
q "select t.ok('two at once', 'the same opening stock counts once', t.entries('T-RAW', 'RACE-2') = 1 and t.booked('T-RAW', 'RACE-2') = '10 usable 0 held', '$(err)')" >/dev/null
twice warehouse manager "t.step_of('HELD', 'T-RAW', 'RACE-2', '6', '{\"why\": \"Race\"}')"
q "select t.ok('two at once', 'two people never hold back more than there is', t.booked('T-RAW', 'RACE-2') = '4 usable 6 held' and $(says 'are usable'), '$(err)')" >/dev/null
twice manager approver "t.cleared('T-FG', 'MADE-1', '15')"
q "select t.ok('two at once', 'customs never releases more of a lot than waits', (select sum(e.qty) = 25 from goods_services.lot_entry e where e.lot_no = 'MADE-1' and e.kind = 'CUSTOMS_OK') and $(says 'wait for customs'), '$(err)')" >/dev/null
# returns on the mainland (89_zzz_returns.sql): 40 of 50 can still go back
twice manager approver "t.returns('RT-IN', '30')"
q "select t.ok('two at once', 'two returns never exceed the shipment', (select sum(x.quantity) = 42 from ops.shipment_line x join public.shipments h on h.id = x.shipment_id and h.status <> 'CANCELLED' where x.returned_line_id = t.first_line('RT-IN')) and $(says 'can still be returned'), '$(err)')" >/dev/null
# who owns which data (89_zzzz_data_owners.sql)
twice w_specialist w_customs "t.checking('CF-1', 'INVOICE')"
q "select t.ok('two at once', 'two answers of Customs leave one check', (select count(*) = 1 from cst.data_check d join ops.commercial_invoice i on i.id::text = d.subject where i.invoice_no = 'LOCK-1' and d.ok) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice manager approver "t.only_customs(true)"
q "select t.ok('two at once', 'two managers close the lock once', (select count(*) = 1 from cst.compliance_setting c where c.tenant_id = t.id('NILE') and c.customs_only), '$(err)')" >/dev/null
# permits of authorities (89_zzzz_permits.sql): the goods of one line are approved once
twice manager approver "t.permit_sql('{\"no\": \"P-RACE\"}')"
q "select t.ok('two at once', 'two people enter the same permit once', (select count(*) = 1 from cst.permit where permit_no = 'P-RACE') and $(says 'is there already'), '$(err)')" >/dev/null
twice manager approver "t.permit_use('P-RACE', jsonb_build_object('quantity', (select x.quantity - t.approved('GOEIC') from ops.shipment_line x where x.id = t.id('permit line'))))"
q "select t.ok('two at once', 'two people never approve more than there is', (select x.quantity = cst.fn_approved_qty(x.id, 'GOEIC') from ops.shipment_line x where x.id = t.id('permit line')) and $(says 'still need an approval'), '$(err)')" >/dev/null
twice manager approver "t.permit_back('P-RACE')"
q "select t.ok('two at once', 'two people take an approval back once', (select count(*) = 1 from cst.permit_use u where u.permit_id = t.permit_of('P-RACE') and u.taken_back_at is not null) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice manager approver "t.permit_end('P-RACE')"
q "select t.ok('two at once', 'two people end a permit once', (select count(*) = 1 from audit.change_log c where c.new_values ->> 'ended_why' = 'Withdrawn' and c.row_key ->> 'id' = t.permit_of('P-RACE')::text) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
# customs rules (89_zzzz_rules.sql): one rule, one approval, one end and one kept answer
twice w_specialist manager "t.crule_sql('{\"name\": \"R-RACE\", \"purposes\": [\"IP05\"]}')"
q "select t.ok('two at once', 'two people write the same rule once', (select count(*) = 1 from cst.customs_rule_version v where v.name = 'R-RACE') and $(says 'is there already'), '$(err)')" >/dev/null
twice w_customs boss "t.crule_step('R-RACE', 'APPROVED')"
q "select t.ok('two at once', 'two people approve a rule once', (select v.status = 'APPROVED' and v.approved_by = t.id('w_customs') from cst.customs_rule_version v where v.name = 'R-RACE') and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice manager boss "t.crule_ask()"
q "select t.ok('two at once', 'two people keep the same answer once', (select count(*) = count(distinct (a.result, a.facts, a.rules)) from cst.customs_rule_answer a where a.file_id = t.id('rule file')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice w_customs boss "t.crule_step('R-RACE', 'RETIRED', 'Race')"
q "select t.ok('two at once', 'two people end a rule once', (select v.retired_by = t.id('w_customs') from cst.customs_rule_version v where v.name = 'R-RACE') and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
# one customs file for each shipment (89_zzzzz_whole_file.sql)
q "insert into ops.consignment_unit (shipment_id, tenant_id, unit_type, container_no, size_type) values (t.id('WF-2'), t.id('NILE'), 'CONTAINER', 'TSTU1000024', 'CNDYGP-40HC')" >/dev/null
twice w_customs manager "t.whole_sql('WF-2', 'WAITS', '{\"container\": \"TSTU1000024\", \"port\": \"EGZZP\"}')"
q "select t.ok('two at once', 'two people write where a container waits once', (select count(*) = 1 from audit.change_log c where c.table_name = 'ops.consignment_unit' and c.op = 'U' and c.new_values ->> 'waits_at' = 'EGZZP' and c.row_key ->> 'id' = (select u.id::text from ops.consignment_unit u where u.container_no = 'TSTU1000024')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice w_customs manager "t.whole_sql('WF-2', 'EARLY', '{\"container\": \"TSTU1000024\", \"reason\": \"Race\", \"paper\": \"R-1\"}')"
q "select t.ok('two at once', 'two people let a container leave earlier once', (select count(*) = 1 from cst.container_early e where e.container_no = 'TSTU1000024') and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice w_customs manager "t.whole_sql('WF', 'PART', jsonb_build_object('declaration', t.decl('WF-D1'), 'part', t.cf('WF', 2)))"
q "select t.ok('two at once', 'two people choose the part of a declaration once', (select count(*) = 1 from audit.change_log c where c.table_name = 'cst.declaration' and c.new_values ->> 'file_id' = t.cf('WF', 2)::text and c.row_key ->> 'id' = t.decl('WF-D1')::text) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice w_customs manager "t.whole_sql('WF-2', 'REST', '{\"reason\": \"Race\", \"paper\": \"R-2\"}')"
q "select t.ok('two at once', 'two people leave goods out once', (select h.rest_reason = 'Race' and h.rest_by = t.id('w_customs') from cst.shipment_customs h where h.shipment_id = t.id('WF-2')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
# the regimes and the entitlement to drawback (89_zzzzz_z_regimes.sql)
WAS=$(q "select from_day from ops.order_control where tenant_id = t.id('NILE')")
q "update ops.order_control set from_day = current_date + 1 where tenant_id = t.id('NILE')" >/dev/null
twice approver manager "t.regime_line('RG-RIM', '{\"treatment\": \"STANDARD\", \"treatment_proof\": \"Race\"}')"
q "select t.ok('two at once', 'two people confirm the treatment of a line once', (select l.treatment_by = t.id('approver') and l.treatment = 'STANDARD' from cst.declaration_line l where l.id = t.dline('RG-RIM')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice w_customs manager "t.drr_sql('RG-DRW', 'CLOSE', 'Race')"
q "select t.ok('two at once', 'two people close an entitlement to drawback once', (select e.closed_by = t.id('w_customs') from cst.drawback_entitlement e where e.line_id = t.dline('RG-DRW')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice w_customs manager "t.drr_sql('RG-DRW', 'OPEN', 'Race')"
q "select t.ok('two at once', 'two people open an entitlement to drawback once', (select e.opened_by = t.id('w_customs') from cst.drawback_entitlement e where e.line_id = t.dline('RG-DRW')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
q "update ops.order_control set from_day = nullif('$WAS', '')::date where tenant_id = t.id('NILE')" >/dev/null

# the customs profile and the customs options of a shipment (89_zzzzz_zz_profile.sql)
twice w_customs manager "t.prof_sql('PROCEDURE', 'EXT', '{\"number\": \"RACE\"}')"
q "select t.ok('two at once', 'two people write a line of the customs profile once', (select count(*) = 1 and bool_and(a.created_by = t.id('w_customs')) from cst.customs_authorization a where a.tenant_id = t.id('NILE') and a.code = 'EXT') and $(says 'in the customs profile already'), '$(err)')" >/dev/null
twice w_customs manager "t.prof_end('PROCEDURE', 'EXT', 'Race')"
q "select t.ok('two at once', 'two people end a line of the customs profile once', (select a.ended_by = t.id('w_customs') from cst.customs_authorization a where a.tenant_id = t.id('NILE') and a.code = 'EXT') and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice w_customs manager "t.ask_sql('CO-2', 'TRANSIT', 'Race')"
q "select t.ok('two at once', 'two people ask for a customs regime once', (select h.asked_by = t.id('w_customs') from cst.shipment_customs h where h.shipment_id = t.id('CO-2')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null

# the lists of a shipment (89_zzzzz_zzzz_records.sql)
twice w_customs manager "t.rec_sql('WF-2', 'DISPUTE', 'RACE', '{\"subject\": \"Race\"}')"
q "select t.ok('two at once', 'two people write a line of a shipment list once', (select count(*) = 1 and bool_and(a.created_by = t.id('w_customs')) from cst.dispute a where a.id = t.rec_id('RACE')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice w_customs manager "t.rec_out('WF-2', 'DISPUTE', 'RACE', 'Race')"
q "select t.ok('two at once', 'two people remove a line of a shipment list once', (select a.removed_by = t.id('w_customs') from cst.dispute a where a.id = t.rec_id('RACE')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null

# the values of the eight statuses (89_zzzzz_zzzzz_eight.sql)
twice two_factor_super two_factor_super "t.values_sql('CUSTOMS', t.own8('Race', 'CUS_READY', 'ARRIVAL'))"
q "select t.ok('two at once', 'two people save the values of a status one after the other', (select count(*) = 1 from ops.status_value v where v.name = 'Race') and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
q "delete from ops.status_value where own" >/dev/null

# an import is authorized once (89_zzzzz_zzzzzz_authorize.sql)
twice w_specialist manager "t.auth_sql('L-CON', '{\"action\": \"GIVE_IT\", \"reason\": \"Race\"}')"
q "select t.ok('two at once', 'two people authorize an import once', (select count(*) = 1 from cst.shipment_authorization a where a.shipment_id = t.id('L-CON') and a.ended_at is null) and $(says 'authorized already'), '$(err)')" >/dev/null

# the customs profile of an item, the HS code customs accepted and its decision (89_zzzzz_zzzzzzz_no_retyping.sql)
twice manager approver "t.nr_profile('{\"note\": \"Race\"}')"
q "select t.ok('two at once', 'two managers approve the customs profile of an item one after the other', (select count(*) = 1 from cst.item_profile x where x.item_code = 'T-RAW' and x.tenant_id = t.id('NILE') and x.ended_at is null) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice w_specialist manager "t.nr_hs('NR-D1', '{\"hs\": \"110290\"}')"
q "select t.ok('two at once', 'two people enter the HS code customs accepted one after the other', t.nr_told('Customs accepted another HS code: decide about a dispute', 'NR-D1 / 1') = 1 and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
twice manager approver "t.nr_hs('NR-D1', '{\"action\": \"DECIDE\", \"decision\": \"OPEN_DISPUTE\", \"why\": \"Race\"}')"
q "select t.ok('two at once', 'two managers decide about a dispute once', (select count(*) = 1 from cst.dispute d where d.line_id = t.nr_line('NR-D1')) and $(says 'decided already'), '$(err)')" >/dev/null

# the export scenario and the UCRD number (89_zzzzz_zzzzzzzz_way_out.sql)
twice manager approver "t.wo_scene('WO-E', 'ERP')"
q "select t.ok('two at once', 'two people choose the export scenario one after the other', (select s.export_scenario = 'ERP' from public.shipments s where s.id = t.id('WO-E')) and $([ -s "$ERR" ] && echo false || echo true), '$(err)')" >/dev/null
q "insert into ops.shipment_reference (shipment_id, tenant_id, ref_type, ref_value, source) values (t.id('WO-E'), t.id('NILE'), 'UCR', '7777777777777777103', 'MANUAL')" >/dev/null
twice manager approver "t.wo_ucrd('WO-E', 'CANCELLED')"
q "select t.ok('two at once', 'two people cancel a UCRD number once', (select u.status = 'CANCELLED' and u.last_no = '7777777777777777103' from ops.shipment_ucrd u where u.shipment_id = t.id('WO-E')) and $(says 'no UCRD number to cancel'), '$(err)')" >/dev/null

# settlement applications and goods with a subcontractor (89_zzzzz_zzzzzzzzz_release.sql)
twice manager approver "t.rl_apply('{RX-4}')"
q "select t.ok('two at once', 'two people prepare one settlement application for an export', (select count(*) = 1 from cst.tad_application_export e where e.declaration_id = t.decl('RX-4')) and $(says 'in another draft'), '$(err)')" >/dev/null
twice manager approver "t.rl_step('RX-4', 'SUBMIT', '{\"no\": \"SA-4\"}')"
q "select t.ok('two at once', 'two people send a settlement application once', (select sum(l.qty) = 50 from cst.tad_application_line l where l.declaration_id = t.decl('RX-4')) and $(says 'has this application already'), '$(err)')" >/dev/null
q "select t.rl_paper('RX-4')" >/dev/null
twice manager approver "t.rl_letter('RX-4')"
q "select t.ok('two at once', 'two people record a release of customs once', t.rl_state('RX-4') = 'APPROVED' and $(says 'does not wait for customs'), '$(err)')" >/dev/null
twice manager approver "t.rl_step('RX-4', 'REOPEN', '{\"reason\": \"Race\"}')"
q "select t.ok('two at once', 'two people open a release of customs again once', t.rl_state('RX-4') = 'SUBMITTED' and $(says 'Only a released application'), '$(err)')" >/dev/null
twice manager approver "t.rl_step('RX-4', 'WITHDRAW', '{\"reason\": \"Race\"}')"
q "select t.ok('two at once', 'two people withdraw a settlement application once', t.rl_state('RX-4') = 'WITHDRAWN' and $(says 'does not wait for customs'), '$(err)')" >/dev/null
twice manager approver "t.rl_sub('OUT', 'CR-1', 600)"
q "select t.ok('two at once', 'two people do not send the same goods to a subcontractor', (select count(*) = 2 from cst.subcontract_move m where m.qty = 600 and m.kind = 'OUT') and $(says 'Only 350 of this lot'), '$(err)')" >/dev/null
twice manager approver "t.rl_undo('OUT', 'Race')"
q "select t.ok('two at once', 'two people take a movement of a subcontractor back once', (select count(*) = 1 from cst.subcontract_move m where m.undone_why = 'Race') and $(says 'already taken back'), '$(err)')" >/dev/null

# bonded warehouses and transit (89_zzzzz_zzzzzzzzzz_bonded.sql)
twice manager approver "t.bw_new('Race store')"
q "select t.ok('two at once', 'two people add one bonded warehouse', (select count(*) = 1 from cst.warehouse w where w.name = 'Race store') and $(says 'in the list already'), '$(err)')" >/dev/null
twice manager approver "t.bw_put('BW-1', 'Port store', '{\"spot\": \"C-3\", \"since\": \"$(q 'select current_date - 1')\"}')"
q "select t.ok('two at once', 'two people move the goods once', (select count(*) = 1 from cst.warehouse_stay s where s.spot = 'C-3') and $(says 'there already'), '$(err)')" >/dev/null
q "begin; select t.as_person('manager'); set local role authenticated; select t.do(t.bw_do('START', jsonb_build_object('warehouse_id', t.bw_id('Port store')))); select t.do(t.bw_do('SAVE', t.bw_found(69, 40))); commit" >/dev/null
q "select t.bw_paper('WAREHOUSE_COUNT', t.bw_count())" >/dev/null
twice manager approver "t.bw_do('CLOSE')"
q "select t.ok('two at once', 'two people close a count once', (select c.closed_at is not null from cst.warehouse_count c where c.id = t.bw_count()) and $(says 'count is closed'), '$(err)')" >/dev/null
twice manager approver "t.bw_decide('BW-1', 'ACCEPTED')"
q "select t.ok('two at once', 'two people decide about a difference once', t.gc_open(t.gc_lot('BW-1')) = 69 and $(says 'decided about this difference already'), '$(err)')" >/dev/null
twice manager approver "t.bw_undecide('BW-1', 'Race')"
q "select t.ok('two at once', 'two people take a decision back once', t.gc_open(t.gc_lot('BW-1')) = 70 and $(says 'has not decided'), '$(err)')" >/dev/null
twice manager approver "t.tn_plan('TN-2')"
q "select t.ok('two at once', 'two people plan a transit once', (select count(*) = 1 from cst.transit x where x.file_id = t.cf('TN-2')))" >/dev/null
twice manager approver "t.tn_step('TN-2')"
twice manager approver "t.tn_undo('Race')"
q "select t.ok('two at once', 'two people take a step back once', (select count(*) = 1 from cst.transit_step s where s.undone_why = 'Race') and $(says 'already taken back'), '$(err)')" >/dev/null

# the proof that goods are the same (89_zzzzz_zzzzzzzzzzz_exports.sql)
twice manager approver "t.xr_undo('XR-4', 'Race')"
q "select t.ok('two at once', 'two people take one proof back once', (select count(*) = 1 from cst.same_goods g where g.undone_why = 'Race') and t.xr_step('XR-4') = 'OPEN', '$(err)')" >/dev/null

# free zones and economic zones, each with its own records (89_zzzzz_zzzzzzzzzzzz_zones.sql)
for s in ZONE EZ; do
  row="x ->> 'undone_why' = 'Race'"
  twice manager approver "t.zs_entry('$s', 'EP-R')"
  q "select t.ok('two at once', t.zs_says('$s') || 'two people write down one entry permit', (select count(*) = 1 from t.zs_rows('$s', 'register', 'entries') x where x ->> 'permit_no' = 'EP-R') and $(says 'already have this permit'), '$(err)') from t.as_person('manager')" >/dev/null
  q "begin; select t.as_person('manager'); set local role authenticated; select t.do(t.zs_ok('$s', 'AP-R')); commit" >/dev/null
  twice manager approver "t.zs('$s', 'approval_save', jsonb_build_object('id', t.zs_row('$s', 'approvals', '{\"approval_no\": \"AP-R\"}') ->> 'id', 'note', 'Race'))"
  q "select t.ok('two at once', t.zs_says('$s') || 'two people take an approval back once', (select count(*) = 1 from t.zs_rows('$s', 'register', 'approvals') x where $row) and $(says 'taken back already'), '$(err)') from t.as_person('manager')" >/dev/null
  twice manager approver "t.zs_out('$s', jsonb_build_object('qty', case '$s' when 'EZ' then 40 else 9 end, 'paper_no', 'OUT-R'))"
  q "select t.ok('two at once', t.zs_says('$s') || 'two people do not let the same goods out', (select count(*) = 1 from t.zs_rows('$s', 'register', 'outside') x where x ->> 'paper_no' = 'OUT-R') and $(says 'Only '), '$(err)') from t.as_person('manager')" >/dev/null
  twice platform platform "t.zs_fee('$s', 'Race fee')"
  q "select t.ok('two at once', t.zs_says('$s') || 'two people write one fee', (select count(*) = 1 from t.zs_rows('$s', 'register', 'fees') x where x ->> 'name' = 'Race fee') and $(says 'already a rule'), '$(err)') from t.as_person('manager')" >/dev/null
done
twice manager approver "t.zt('FREE_ZONE', 'LEAVE', 'TA-R', jsonb_build_object('id', t.cf('ZT-Y')))"
q "select t.ok('two at once', 'two people approve one step of a transfer: one approval holds', (select count(*) = 1 from cst.zone_approval a where a.approval_no = 'TA-R' and a.undone_on is null), '$(err)')" >/dev/null

# trade agreements and qualified zones (89_zzzzz_zzzzzzzzzzzzz_agreements.sql)
twice manager approver "t.ag_answer('AG-3', 'PROCESSING', 'YES', '{\"paper\": \"Race\"}')"
q "select t.ok('two at once', 'two people answer a question about a proof: both answers stay, one counts', (select count(*) = 2 from cst.origin_answer a where a.paper = 'Race') and (select count(*) = 1 from cst.fn_origin_answers(t.proof_id('AG-3')) a where a.topic = 'PROCESSING'), '$(err)')" >/dev/null
twice manager approver "t.ag_check('AG-3')"
q "select t.ok('two at once', 'two people write down one check of a proof', (select count(*) = 1 from cst.origin_verification v where v.proof_id = t.proof_id('AG-3')) and $(says 'still open'), '$(err)')" >/dev/null
twice manager approver "t.ag_reply('AG-3', 'NOT_CONFIRMED')"
q "select t.ok('two at once', 'two people write down the answer of the authority once', (select count(*) = 1 from cst.origin_verification v where v.proof_id = t.proof_id('AG-3') and v.answer = 'NOT_CONFIRMED') and $(says 'its answer already'), '$(err)')" >/dev/null
twice platform platform "t.ag_marks('T-MARK', '{\"triangular_trade\": true}')"
q "select t.ok('two at once', 'two people change the marks of an agreement: one set holds', (select s.triangular_trade and s.third_party_invoice is null from goods_services.origin_scheme s where s.scheme_code = 'T-MARK'), '$(err)')" >/dev/null
twice manager approver "t.ag_product(jsonb_build_object('item_code', t.ag_item('AG-E')))"
q "select t.ok('two at once', 'two people add one eligible product', (select count(*) = 1 from cst.qiz_product p where p.item_code = t.ag_item('AG-E')) and $(says 'already in the list'), '$(err)')" >/dev/null
twice manager approver "t.ag_address('Race plot')"
q "select t.ok('two at once', 'two people add one production address', (select count(*) = 1 from cst.qiz_address a where a.address = 'Race plot') and $(says 'already in the list'), '$(err)')" >/dev/null
twice manager approver "t.ag_chain('AG-X', jsonb_build_array(t.ag_invoice('Weave', 'Trader', 'R-1'), t.ag_invoice('Trader', 'Shop', 'R-2')))"
q "select t.ok('two at once', 'two people save the invoices of an export: one chain stays', (select count(*) = 2 from cst.qiz_invoice i where i.entry_id = t.qeid('AG-X')), '$(err)')" >/dev/null

# GOEIC and NTRA (89_zzzzz_zzzzzzzzzzzzzz_authorities.sql)
q "set session_replication_role = replica; update public.users set portal_role = 'super_admin' where id = t.id('platform')" >/dev/null
twice platform platform "t.au_scope('610910')"
q "select t.ok('two at once', 'two people add one HS code of an authority', (select count(*) = 1 from cst.authority_scope s where s.hs_code = '610910' and s.basis = 'Test rule') and $(says 'in the list already'), '$(err)')" >/dev/null
q "set session_replication_role = replica; update public.users set portal_role = 'portal_admin' where id = t.id('platform')" >/dev/null
together manager "do \$\$ begin execute t.au_start('RA', 'AU-6', 'GOEIC', 'AU-STONE', 30); end \$\$" approver "do \$\$ begin execute t.au_start('RB', 'AU-6', 'GOEIC', 'AU-STONE', 30); end \$\$"
q "select t.ok('two at once', 'two people open a flow for the same goods: one holds', (select count(*) = 1 from cst.authority_case c where c.shipment_id = t.id('AU-6')) and $(says 'than the shipment'), '$(err)')" >/dev/null
twice manager approver "t.au_step('R', 'GOE_SAMPLES', '{\"samples\": 1}')"
q "select t.ok('two at once', 'two people enter one status: it counts once', (select count(*) = 1 from cst.authority_step s where s.case_id = t.au_id('R') and s.status = 'GOE_SAMPLES'), '$(err)')" >/dev/null
twice manager approver "t.au('days_save', jsonb_build_object('case', t.au_id('R'), 'samples_back_on', public.fn_today()))"
q "select t.ok('two at once', 'two people enter the days of a flow: one set holds', (select c.samples_back_on is not null from cst.authority_case c where c.id = t.au_id('R')), '$(err)')" >/dev/null
twice manager approver "t.au_back('R')"
q "select t.ok('two at once', 'two people take one status back: only that one goes', (select string_agg(s.status, ',') = 'GOE_SAMPLES' from cst.authority_step s where s.case_id = t.au_id('R') and s.taken_back_at is not null) and $(says 'not the last status any more'), '$(err)')" >/dev/null
twice manager approver "t.au('exempt_save', '{\"item\": \"AU-DYE\", \"authority\": \"GOEIC\", \"reason\": \"Race\", \"paper\": \"Race\"}')"
q "select t.ok('two at once', 'two people free the same goods: they stand once on the list', (select count(*) = 1 from cst.authority_exempt e where e.item_code = 'AU-DYE' and e.ended_at is null), '$(err)')" >/dev/null
twice manager approver "t.au_units('N2', 'AU-PHONE', 'AU-3', '352099001761481')"
q "select t.ok('two at once', 'two people enter the same IMEI numbers: each stands once', (select count(*) = 1 from cst.authority_unit u where u.number = '352099001761481'), '$(err)')" >/dev/null

# customs finance (89_zzzzz_zzzzzzzzzzzzzzz_finance.sql)
q "set session_replication_role = replica; update public.users set portal_role = 'super_admin' where id = t.id('platform')" >/dev/null
twice platform platform "t.fi_rule('{\"hs\": \"731815\", \"decision\": \"Race\"}')"
q "select t.ok('two at once', 'two people add one extra duty', (select count(*) = 1 from cst.trade_remedy r where r.decision = 'Race') and $(says 'already'), '$(err)')" >/dev/null
q "set session_replication_role = replica; update public.users set portal_role = 'portal_admin' where id = t.id('platform')" >/dev/null
twice manager approver "t.fi_fig('FI-R', 'CUSTOMS', t.fi_rows('FI-R', '{\"DUTY\": 77}'))"
q "select t.ok('two at once', 'two people enter the figures of customs: each tax has one', (select count(*) = 1 from cst.tax_figure f where f.line_id = t.dline('FI-R') and f.stage = 'CUSTOMS' and f.amount = 77), '$(err)')" >/dev/null
# these goods have no order: a payment declares them again
WAS=$(q "select from_day from ops.order_control where tenant_id = t.id('NILE')")
q "update ops.order_control set from_day = current_date + 1 where tenant_id = t.id('NILE')" >/dev/null
twice manager approver "t.fi_pay('FI-R', 'RACE', t.fi_rows('FI-R', '{\"VAT\": 5}'))"
q "select t.ok('two at once', 'two people enter one receipt: it counts once', (select x.paid_amount = 5 from cst.declaration_tax x where x.line_id = t.dline('FI-R') and x.tax_type = 'VAT'), '$(err)')" >/dev/null
twice manager approver "t.fi_undo('RACE')"
q "select t.ok('two at once', 'two people take a payment to customs back once', (select x.paid_amount is null from cst.declaration_tax x where x.line_id = t.dline('FI-R') and x.tax_type = 'VAT') and $(says 'taken back already'), '$(err)')" >/dev/null
q "update ops.order_control set from_day = nullif('$WAS', '')::date where tenant_id = t.id('NILE')" >/dev/null
together manager "do \$\$ begin execute t.fi_value('FI-R', 'RV1', '[{\"kind\": \"PRICE\", \"amount\": 200}]'); end \$\$" approver "do \$\$ begin execute t.fi_value('FI-R', 'RV2', '[{\"kind\": \"PRICE\", \"amount\": 200}]'); end \$\$"
q "select t.ok('two at once', 'two people build the customs value of a line: one stays', (select count(*) = 1 from cst.line_value v where v.line_id = t.dline('FI-R') and v.removed_at is null) and $(says 'its valuation already'), '$(err)')" >/dev/null
twice manager approver "t.fi_hs('HN', '{\"item\": \"FI-BOLT\", \"hs\": \"731815\"}')"
q "select t.ok('two at once', 'two people save one decision about an HS code', (select count(*) = 1 from cst.hs_decision h where h.id = t.fi_id('HN')), '$(err)')" >/dev/null
together manager "do \$\$ begin execute t.fi_hs_do('HR', 'APPROVE'); end \$\$" approver "do \$\$ begin execute t.fi_hs_do('HN', 'APPROVE'); end \$\$"
q "select t.ok('two at once', 'two people approve a decision about an HS code: one holds', (select count(*) = 1 from cst.hs_decision h where h.item_code = 'FI-BOLT' and h.approved_at is not null and h.ended_at is null), '$(err)')" >/dev/null
# compliance and disputes (89_zzzzz_zzzzzzzzzzzzzzzz_compliance.sql)
twice manager approver "t.cr_case('RACE')"
q "select t.ok('two at once', 'two people open one dispute: it has one number', (select count(*) = 1 from cst.dispute d where d.id = t.cr_id('RACE')) and (select count(*) = count(distinct d.case_no) from cst.dispute d where d.tenant_id = t.id('NILE')), '$(err)')" >/dev/null
twice manager approver "t.cr_step('RS', 'DR', 'OBJECTED')"
q "select t.ok('two at once', 'two people record one step of a dispute', (select count(*) = 1 from cst.dispute_step x where x.dispute_id = t.cr_id('DR')) and (select d.stage = 'OBJECTED' from cst.dispute d where d.id = t.cr_id('DR')), '$(err)')" >/dev/null
twice manager approver "t.cr_find('RF')"
q "select t.ok('two at once', 'two people enter one finding', (select count(*) = 1 from cst.finding f where f.id = t.cr_id('RF')), '$(err)')" >/dev/null
twice manager approver "t.cr_do('RF', 'DONE', '{\"how\": \"Both\"}')"
q "select t.ok('two at once', 'two people close a finding once', (select f.done_how = 'Both' from cst.finding f where f.id = t.cr_id('RF')) and (select count(*) = 1 from audit.change_log l where l.table_name = 'cst.finding' and (l.new_values ->> 'done_how') = 'Both'), '$(err)')" >/dev/null
# reconciliation (89_zzzzz_zzzzzzzzzzzzzzzzz_reconciliation.sql)
together manager "do \$\$ begin execute t.re_say('RA', 'RE-1', 290, '{\"on\": \"2026-08-01\"}'); end \$\$" approver "do \$\$ begin execute t.re_say('RB', 'RE-1', 300, '{\"on\": \"2026-08-01\"}'); end \$\$"
q "select t.ok('two at once', 'two people enter one statement of a bank', (select count(*) = 1 from cst.guarantee_statement s where s.guarantee_id = t.re_id('RE-1') and s.on_day = '2026-08-01' and s.undone_why is null) and $(says 'statement of this day already'), '$(err)')" >/dev/null
twice manager approver "t.re_undo('S3')"
q "select t.ok('two at once', 'two people take the statement of a bank back once', (select count(*) = 1 from audit.change_log l where l.table_name = 'cst.guarantee_statement' and l.new_values ->> 'undone_why' = 'Wrong day' and l.row_key ->> 'id' = t.re_id('S3')::text), '$(err)')" >/dev/null
