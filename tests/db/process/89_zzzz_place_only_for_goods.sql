-- A vendor, a customer and a logistics service provider in Egypt say where they are; who gives another service is not asked (docs/adr/0084, 0106).
set role authenticated;
select t.as_person('manager');
create function pg_temp.add(p_name text, p_roles jsonb) returns text language sql as $$
  select format('select public.fn_pv2_save_partner(%L)', jsonb_build_object('tenant_id', t.id('NILE'), 'name', p_name, 'country', 'EG', 'roles', p_roles)) $$;
select t.refused('place only for goods', 'a vendor in Egypt says where it is', pg_temp.add('Place Mill', '["VND"]'), 'Choose mainland');
select t.refused('place only for goods', 'a logistics provider that also buys says it too', pg_temp.add('Place Forwarder', '["LSP", "CUS"]'), 'Choose mainland');
select t.refused('place only for goods', 'without a role it is asked', pg_temp.add('Place Nobody', '[]'), 'Choose mainland');
select t.refused('place only for goods', 'a logistics provider alone says it, it works in the zones too', pg_temp.add('Place Forwarder', '["LSP"]'), 'Choose mainland');
do $$ begin execute pg_temp.add('Place Surveyor', '["OTH"]'); execute pg_temp.add('Place Chamber', '["OTH"]'); end $$;
reset role;
select t.ok('place only for goods', 'a surveyor and a chamber of commerce are added without it',
  (select count(*) from core.organization_partners c join core.organizations o on o.org_uid = c.partner_uid where o.legal_name_en in ('Place Surveyor', 'Place Chamber') and c.customs_area is null) = 2);
