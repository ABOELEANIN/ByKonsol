-- THE COMPARISON (docs/adr/0042): the offers of a tender side by side, one is sent for approval, and the approval assigns the service provider and the carrier.
-- The tender for SRV-DTRK of P-FIN has the quotes of T-SEA (carriers T-6 and T-5) and T-4 (carrier T-5) after 88_tender_quotes.sql. T-4 gets another currency and fewer days here.
set client_min_messages = warning;
reset role;
select t.keep('compared', t.tender_of('P-FIN', 'SRV-DTRK'));
create function t.cmp_form() returns jsonb language sql stable security definer as $$ select public.fn_tender_comparison(t.id('compared')) $$;
create function t.cmp_offer(provider text, carrier text) returns jsonb language sql stable security definer as $$ select e from jsonb_array_elements(t.cmp_form() -> 'offers') e where e ->> 'provider_name' = provider and e ->> 'carrier_name' = carrier $$;
create function t.cmp_send(provider text, carrier text, note text default null) returns text language sql stable security definer as $$ select format('select public.fn_tender_compare_send(%L, %L, %L, %L)', t.id('compared'), t.id(provider), t.id(carrier), note) $$;
create function t.cmp_decide(ok boolean, note text default null) returns text language sql stable security definer as $$ select format('select public.fn_tender_decide(%L, %L, %L)', t.cmp_form() #>> '{history,0,id}', ok, note) $$;
grant execute on all functions in schema t to public;
insert into ops.shipment_cargo (shipment_id, tenant_id, volume_m3) values (t.id('P-FIN'), t.id('NILE'), 12) on conflict (shipment_id) do update set volume_m3 = 12;
update md.cur set rate_to_egp = case cur_code when 'XRA' then 60 when 'USD' then 50 end where cur_code in ('XRA', 'USD');
update public.quotations set currency = 'XRA', transit_days = 14 where tender_id = t.id('compared') and lsp_id = t.id('T-4');
set role authenticated;

-- ---------- the form ----------
select t.as_person('approver');
select t.ok('comparison', 'the better rate is found in EGP, for the volume of the shipment and the step it falls into', t.cmp_offer('T-SEA', 'T-5') @> '{"total": 1320, "currency": "USD", "compared": 66000, "rate": true, "time": false}' and t.cmp_offer('T-4', 'T-5') @> '{"total": 1440, "currency": "XRA", "compared": 86400, "rate": false, "time": true, "late": true}', (t.cmp_form() -> 'offers')::text);
select t.ok('comparison', 'each equipment type says which counts and which is lowest', t.cmp_offer('T-SEA', 'T-5') -> 'types' = '[{"code": "<02CBM", "basis": "M3", "amount": 84000, "counts": false, "lowest": false}, {"code": ">10CBM", "basis": "M3", "amount": 66000, "counts": true, "lowest": true}]', (t.cmp_offer('T-SEA', 'T-5') -> 'types')::text);
reset role;
update ops.shipment_cargo set volume_m3 = null where shipment_id = t.id('P-FIN');
update md.cur set rate_to_egp = null where cur_code = 'XRA';
set role authenticated;
select t.ok('comparison', 'without the volume one cubic metre of every step counts; without an exchange rate no rate is called better', t.cmp_offer('T-SEA', 'T-5') @> '{"total": 250, "rate": false}' and t.cmp_offer('T-4', 'T-5') @> '{"compared": null, "rate": false, "time": true}', (t.cmp_form() -> 'offers')::text);
reset role;
update ops.shipment_cargo set volume_m3 = 12 where shipment_id = t.id('P-FIN');
update md.cur set rate_to_egp = 60 where cur_code = 'XRA';
set role authenticated;
select t.as_person('other_manager');
select t.ok('comparison', 'another organization does not see it', public.fn_tender_comparison(t.id('compared')) is null and (select count(*) from ops.tender_comparison) = 0);
select t.as_person('sea_person');
select t.ok('comparison', 'nor does a service provider', public.fn_tender_comparison(t.id('compared')) is null);

-- ---------- sent for approval ----------
select t.as_person('purchaser');
select t.refused('comparison', 'Purchasing selects no offer', t.cmp_send('T-SEA', 'T-5'), 'Only the Logistics team');
select t.as_person('approver');
select t.refused('comparison', 'only what was offered', t.cmp_send('T-4', 'T-6'), 'one of the offers');
select t.refused('comparison', 'an offer without the better rate needs a reason', t.cmp_send('T-4', 'T-5', ' '), 'enter why');
reset role;
update public.quotations set validity_date = current_date - 1 where tender_id = t.id('compared') and carrier = 'T-6';
select t.keep('silent', p.provider_organization_id) from ops.tender_provider p where p.tender_id = t.id('compared') and p.provider_organization_id = t.id('T-4');
update ops.tender set due_at = now() + interval '1 hour' where id = t.id('compared');
create table t.answer as select quote_ref, answered_at from ops.tender_provider where tender_id = t.id('compared') and provider_organization_id = t.id('T-4');
update ops.tender_provider set quote_ref = null, answered_at = null where tender_id = t.id('compared') and provider_organization_id = t.id('T-4');
set role authenticated;
select t.refused('comparison', 'a quote that has run out is not selected', t.cmp_send('T-SEA', 'T-6', 'x'), 'not valid any more|Wait until');
select t.refused('comparison', 'nothing is compared while a service provider may still answer', t.cmp_send('T-SEA', 'T-5'), 'Wait until every');
reset role;
update ops.tender set due_at = now() - interval '1 hour' where id = t.id('compared');
update ops.tender_provider p set quote_ref = a.quote_ref, answered_at = a.answered_at from t.answer a where p.tender_id = t.id('compared') and p.provider_organization_id = t.id('T-4');
set role authenticated;
select t.refused('comparison', 'an expired offer is refused after the time to respond too', t.cmp_send('T-SEA', 'T-6', 'x'), 'select another offer');
do $$ begin perform t.do(t.cmp_send('T-4', 'T-5', 'A week earlier')); end $$;
select t.ok('comparison', 'it waits for the Logistics Manager or Director', t.cmp_form() @> '{"may": false, "decide": false, "why": "OWN", "history": [{"status": "SENT", "provider_name": "T-4", "note": "A week earlier"}]}' and t.sent_tender('SRV-DTRK') ->> 'compared' = 'SENT', (t.cmp_form() -> 'history')::text);
select t.refused('comparison', 'the addresses are for the server only', format('select * from public.fn_comparison_mails(%L)', t.id('compared')), 'permission denied');
reset role;
select t.ok('comparison', 'the managers get an e-mail, not the one who sent it', (select count(*) > 0 and bool_or(m.mail_to = 'manager@example.com') and bool_and(m.mail_to <> 'approver@example.com' and m.sender = t.id('approver') and m.tender_no is not null) from public.fn_comparison_mails(t.id('compared')) m), (select string_agg(m.mail_to, ' ') from public.fn_comparison_mails(t.id('compared')) m));
select public.fn_comparison_mailed((select id from ops.tender_comparison where tender_id = t.id('compared') and status = 'SENT'));
select t.ok('comparison', 'once, and the form says so', not exists (select 1 from public.fn_comparison_mails(t.id('compared'))) and t.cmp_form() #>> '{history,0,mailed}' is not null);
set role authenticated;
select t.refused('comparison', 'it is sent once', t.cmp_send('T-SEA', 'T-5'), 'for approval already');
select t.refused('comparison', 'the one who sent it does not approve it', t.cmp_decide(true), 'Another person');
select t.as_person('purchaser');
select t.refused('comparison', 'nor does somebody who is no manager', t.cmp_decide(true), 'Only a manager|does not approve');
select t.as_person('other_manager');
select t.refused('comparison', 'nor another organization', format('select public.fn_tender_decide((select md5(%L)::uuid), true, null)', 'x'), 'Not found');
select t.as_person('manager');
select t.ok('comparison', 'the manager is told and finds it on the page APPROVALS', t.cmp_form() ->> 'decide' = 'true' and exists (select 1 from jsonb_array_elements(public.fn_approvals() -> 'waiting') w where w ->> 'kind' = 'TENDER' and w ->> 'label' ~ 'T-4 · T-5' and w ->> 'why' is null and (w ->> 'can_refuse')::boolean)
  and exists (select 1 from public.workflow_notifications n where n.title = 'A comparison of quotes waits for approval' and t.id('manager') = any (n.user_ids) and t.id('approver') <> all (n.user_ids)));
select t.refused('comparison', 'a refusal says why', t.cmp_decide(false, ' '), 'Enter the reason');
do $$ begin perform t.do(t.cmp_decide(false, 'Too expensive')); end $$;
select t.ok('comparison', 'refused, another offer can be selected', t.cmp_form() @> '{"may": true, "history": [{"status": "REFUSED", "reason": "Too expensive"}]}' and (select count(*) from public.quotations where tender_id = t.id('compared') and status = 'SELECTED') = 0 and (select count(*) from ops.approval_decision where kind = 'TENDER' and decision = 'REFUSED') = 1);

-- ---------- approved ----------
select t.as_person('approver');
do $$ begin perform t.do(t.cmp_send('T-SEA', 'T-5')); end $$;
select t.as_person('manager');
do $$ begin perform public.fn_approval_decide(jsonb_build_object('kind', 'TENDER', 'item', t.cmp_form() #>> '{history,0,id}', 'approve', true)); end $$;
select t.ok('comparison', 'approved, every price of that offer is selected and no other', (select string_agg(distinct lsp_name || carrier || status, ' ' order by lsp_name || carrier || status) from public.quotations where tender_id = t.id('compared')) = 'T-4T-5NOT_SELECTED T-SEAT-5SELECTED T-SEAT-6NOT_SELECTED');
select t.ok('comparison', 'the service provider and the carrier stand at the service', exists (select 1 from jsonb_array_elements(t.tender('P-FIN') -> 'services') e where e ->> 'item' = 'SRV-DTRK' and e -> 'assigned' = '{"provider": "T-SEA", "carrier": "T-5"}'));
select t.refused('comparison', 'it is decided once', t.cmp_decide(false, 'x'), 'any more');
select t.refused('comparison', 'and nothing else is sent', t.cmp_send('T-4', 'T-5', 'x'), 'for approval already');
select t.as_person('sea_person');
select t.ok('comparison', 'the service provider sees that its quote was approved', public.fn_my_tender(t.id('compared')) @> '{"open": false, "result": {"approved": true, "carrier": "T-5"}}' and exists (select 1 from public.workflow_notifications n where n.title = 'Your quote was approved' and t.id('sea_person') = any (n.user_ids)));
select t.as_person('four_person');
select t.ok('comparison', 'the other one that it was not, and not who it was', public.fn_my_tender(t.id('compared')) @> '{"result": {"approved": false, "carrier": null}}' and public.fn_my_tender(t.id('compared'))::text !~ 'T-SEA');
select t.as_person('manager');
do $$ begin perform public.fn_tender_cancel(t.id('P-FIN'), t.id('compared')); end $$;
select t.ok('comparison', 'a cancelled tender assigns nobody', not exists (select 1 from public.quotations where tender_id = t.id('compared') and status = 'SELECTED') and t.cmp_form() @> '{"open": false, "may": false, "history": [{"status": "CANCELLED"}, {"status": "REFUSED"}]}' and not exists (select 1 from jsonb_array_elements(t.tender('P-FIN') -> 'services') e where e -> 'assigned' <> 'null'));

-- ---------- a portal admin, who is in no organization ----------
do $$ begin perform t.do(t.make_tender('P-FIN', '{SRV-DTRK}', '{T-SEA}')); perform t.do(t.send('P-FIN', 'SRV-DTRK', 'PROVIDER', '{}', 8)); perform t.keep('compared', t.tender_of('P-FIN', 'SRV-DTRK')); end $$;
select t.as_person('sea_person');
do $$ begin perform t.do(t.quote('SRV-DTRK', t.answer_of('Q-20', jsonb_build_array(t.carrier_offer('T-5'))))); end $$;
select t.as_person('manager');
do $$ begin perform t.do(t.cmp_send('T-SEA', 'T-5')); end $$;
select t.as_person('platform');
do $$ begin perform t.do(t.cmp_decide(true)); end $$;
select t.ok('comparison', 'a portal admin decides too, and it is in the same list', t.cmp_form() #>> '{history,0,status}' = 'APPROVED' and (select count(*) from ops.approval_decision where kind = 'TENDER') = 3);
reset role;
