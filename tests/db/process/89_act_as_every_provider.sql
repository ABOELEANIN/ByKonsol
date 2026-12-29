-- ACT AS lists every logistics provider of the organization, whatever its role in it: a tender can go to each of them.
reset role;
insert into core.org_role_type (code, label_en, role_group) values ('LSP', 'Logistics service provider', 'SERVICE'), ('CRR', 'Carrier', 'SERVICE'), ('BRK', 'Customs broker', 'SERVICE'), ('OTH', 'Other', 'TRADE') on conflict do nothing;
select core.org_create('Acted ' || k, '90020000' || n, 'EG') from (values ('Forwarder', 1), ('Carrier', 2), ('Broker', 3), ('Former', 4), ('Other', 5)) v (k, n);
insert into t.ids select 'acted_' || lower(split_part(legal_name_en, ' ', 2)), organization_id from core.organizations where legal_name_en like 'Acted %';
insert into core.partner_code_link (organization_uid, internal_code, partner_uid, prt_type)
  select core.tenant_org(t.id('NILE')), 'ACT-' || split_part(legal_name_en, ' ', 2), org_uid, 'LSP' from core.organizations where legal_name_en like 'Acted %';
insert into core.organization_partners (organization_uid, partner_uid, internal_code, status)
  select core.tenant_org(t.id('NILE')), org_uid, 'ACT-' || split_part(legal_name_en, ' ', 2), 'ACTIVE' from core.organizations where legal_name_en like 'Acted %' on conflict (organization_uid, partner_uid) do update set status = 'ACTIVE';
delete from core.organization_partner_roles r using core.organizations o where o.org_uid = r.partner_uid and o.legal_name_en like 'Acted %';
insert into core.organization_partner_roles (organization_uid, partner_uid, role_code, valid_from, valid_to)
  select core.tenant_org(t.id('NILE')), o.org_uid, v.r, current_date - 9, v.til from core.organizations o
    join (values ('Forwarder', 'LSP', null::date), ('Forwarder', 'CRR', null), ('Carrier', 'CRR', null), ('Broker', 'BRK', null), ('Former', 'BRK', current_date - 1), ('Other', 'OTH', null)) v (k, r, til) on o.legal_name_en = 'Acted ' || v.k;

set role authenticated;
select t.as_person('manager');
select t.ok('act as', 'the manager can choose forwarder, carrier and broker, each once', (select string_agg(name, ', ' order by name) from public.fn_act_as_parties_v2('LSP', 'Acted')) = 'Acted Broker, Acted Carrier, Acted Forwarder', (select string_agg(name, ', ' order by name) from public.fn_act_as_parties_v2('LSP', 'Acted')));
select t.ok('act as', 'a provider is no vendor and no customer', not exists (select 1 from public.fn_act_as_parties_v2('VND', 'Acted')) and not exists (select 1 from public.fn_act_as_parties_v2('CUS', 'Acted')));
select t.as_person('platform');
select t.ok('act as', 'a Portal Admin finds the same three', (select count(*) from public.fn_act_as_parties_for_v2(t.id('NILE'), 'LSP', 'Acted')) = 3);
select public.fn_act_as_external_start(t.id('NILE'), t.id('acted_broker'), 'LSP');
select t.ok('act as', 'and works in the place of the broker', public.current_tenant_id() = t.id('acted_broker'), public.current_tenant_id()::text);
select public.fn_act_as_stop();
reset role;
