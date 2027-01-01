-- The shared page of a shipment (docs/adr/0094): which tabs a person has, and what each tab reads.
set role authenticated;
select t.as_person('manager');
select t.ok('shipment page', 'with Customs and Landed Cost every group is there', public.fn_shipment_tabs(t.id('WF')) @> '{"customs": true, "costs": true, "landed": true, "more": true}', public.fn_shipment_tabs(t.id('WF'))::text);
select t.ok('shipment page', 'every tab answers', not exists (select 1 from unnest(array['CST_READINESS', 'CST_NUMBERS', 'HS', 'DECLARATIONS', 'APPROVALS', 'ASSESSMENT', 'OBLIGATIONS', 'CONTAINERS', 'EXPENSES', 'LANDED', 'HISTORY', 'CST_CHECKS']) n where public.fn_shipment_tab(t.id('WF'), n) is null));
select t.ok('shipment page', 'a tab that is not known has no answer', public.fn_shipment_tab(t.id('WF'), 'SOMETHING') is null);
select t.ok('shipment page', 'the HS code of the product beside the declared one, and that they differ', public.fn_shipment_tab(t.id('WF'), 'HS') -> 'rows' @> '[{"item": "T-RAW", "product": ["110290"], "declared": ["110100"], "differs": true}]', public.fn_shipment_tab(t.id('WF'), 'HS')::text);
select t.ok('shipment page', 'what was estimated is the sum of the lines of a declaration, in the currency customs is paid in', (select sum((r ->> 'estimated')::numeric) from jsonb_array_elements(public.fn_shipment_tab(t.id('WF'), 'ASSESSMENT') -> 'rows') r)
  = (select sum(round(x.amount * case when d.currency = coalesce(d.tax_currency, 'EGP') then 1 else d.fx_rate end, 2)) from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id join cst.declaration_tax x on x.line_id = l.id where d.shipment_id = t.id('WF') and d.status <> 'CANCELLED'));
select t.ok('shipment page', 'the history begins with the shipment and knows the customs file', (select array_agg(distinct r ->> 'of') from jsonb_array_elements(public.fn_shipment_tab(t.id('WF'), 'HISTORY') -> 'rows') r) @> array['CREATED', 'CUSTOMS']);
select t.ok('shipment page', 'the containers with what keeps them', jsonb_array_length(public.fn_shipment_tab(t.id('WF'), 'CONTAINERS') -> 'rows') = (select count(*) from ops.consignment_unit u where u.shipment_id = t.id('WF')));
-- without Customs its tabs are gone, and the history says nothing about customs
reset role;
create temporary table had as select * from public.organization_module_settings s where s.organization_id = t.id('NILE') and s.module_code::text in ('CST', 'LCM');
grant select on had to authenticated;
set session_replication_role = replica;
update public.organization_module_settings set enabled = false where organization_id = t.id('NILE') and module_code::text in ('CST', 'LCM');
insert into public.organization_module_settings (organization_id, module_code, enabled) select t.id('NILE'), c::public.module_code, false from unnest(array['CST', 'LCM']) c on conflict do nothing;
set session_replication_role = origin;
set role authenticated;
select t.as_person('manager');
select t.ok('shipment page', 'without the modules Customs and Landed Cost are gone, the expenses stay', public.fn_shipment_tabs(t.id('WF')) @> '{"customs": false, "costs": true, "landed": false}', public.fn_shipment_tabs(t.id('WF'))::text);
select t.ok('shipment page', 'and their tabs have no answer', public.fn_shipment_tab(t.id('WF'), 'HS') is null and public.fn_shipment_tab(t.id('WF'), 'CST_CHECKS') is null and public.fn_shipment_tab(t.id('WF'), 'LANDED') is null and public.fn_shipment_tab(t.id('WF'), 'EXPENSES') is not null);
select t.ok('shipment page', 'nor does the history tell of customs', not exists (select 1 from jsonb_array_elements(public.fn_shipment_tab(t.id('WF'), 'HISTORY') -> 'rows') r where r ->> 'of' in ('CUSTOMS', 'CHECK')));
reset role;
set session_replication_role = replica;
delete from public.organization_module_settings s where s.organization_id = t.id('NILE') and s.module_code::text in ('CST', 'LCM');
insert into public.organization_module_settings select * from had;
set session_replication_role = origin;
drop table had;
set role authenticated;
-- who may not see it
select t.as_person('outsider');
select t.ok('shipment page', 'another organization has no tab of it', public.fn_shipment_tabs(t.id('WF')) is null and public.fn_shipment_tab(t.id('WF'), 'HISTORY') is null and public.fn_shipment_tab(t.id('WF'), 'EXPENSES') is null);
select t.as_person('w_specialist');
select t.ok('shipment page', 'a customs specialist without the right to costs has the customs group and no costs', public.fn_shipment_tabs(t.id('WF')) @> '{"customs": true, "costs": false, "landed": false}' and public.fn_shipment_tab(t.id('WF'), 'EXPENSES') is null and public.fn_shipment_tab(t.id('WF'), 'LANDED') is null
  and public.fn_shipment_tab(t.id('WF'), 'DECLARATIONS') is not null, public.fn_shipment_tabs(t.id('WF'))::text);
reset role;
