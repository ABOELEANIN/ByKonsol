-- Organization types: the ten of the list, filled in from a role, chosen by hand, and who may do that.
set client_min_messages = warning;
select set_config('request.jwt.claim.sub', t.id('platform')::text, false);
select t.ok('org types', 'the ten types, in order', (select string_agg(code, ' ') from public.fn_org_types('en')) = 'MFG TRD SVC LSP GOV NGO NPO BNK IGO FGE');
select t.ok('org types', 'named in the language of the viewer', (select name from public.fn_org_types('zh-CN') where code = 'BNK') = '银行'
  and (select name from public.fn_org_types('xx') where code = 'BNK') = 'Bank');
insert into core.org_role_type (code, label_en, role_group) values ('BNK', 'Bank', 'INSTITUTION'), ('CRR', 'Carrier', 'SERVICE') on conflict do nothing;
select t.keep('type_bank', core.org_create('Type Bank', null, 'EG')), t.keep('type_mill', core.org_create('Type Mill', null, 'EG'));
insert into core.org_role (org_uid, role) select org_uid, 'BNK' from core.organizations where company_id = t.id('type_bank');
select t.ok('org types', 'a bank gets its type from its role', (select org_type = 'BNK' from core.organizations where company_id = t.id('type_bank')));
insert into core.org_role (org_uid, role) select org_uid, 'CUS' from core.organizations where company_id = t.id('type_mill');
select t.ok('org types', 'a customer can be anything: no type', (select org_type is null from core.organizations where company_id = t.id('type_mill')));
select public.fn_org_type_set(t.id('type_mill'), 'MFG');
insert into core.org_role (org_uid, role) select org_uid, 'CRR' from core.organizations where company_id = t.id('type_mill');
select t.ok('org types', 'a chosen type stays when a role is added', (select org_type = 'MFG' from public.fn_org_type_of(array[t.id('type_mill')])));
select t.refused('org types', 'an unknown type', format('select public.fn_org_type_set(%L, %L)', t.id('type_mill'), 'XXX'), 'Unknown organization type');

select set_config('request.jwt.claim.sub', t.id('manager')::text, false);
select t.refused('org types', 'a manager does not change an organization that is not theirs', format('select public.fn_org_type_set(%L, %L)', t.id('type_mill'), 'TRD'), 'Not allowed');
select t.ok('org types', 'and does not see the type of one they do not work with', not exists (select 1 from public.fn_org_type_of(array[t.id('type_mill')])));

select set_config('request.jwt.claim.sub', t.id('platform')::text, false);
select t.keep('type_rel', public.fn_pv2_save_partner(jsonb_build_object('tenant_id', t.id('NILE'), 'name', 'Type Trader', 'country', 'EG', 'roles', jsonb_build_array('VND'), 'org_type', 'TRD')));
select t.ok('org types', 'a new external organization with its type', (public.fn_pv2_detail(t.id('type_rel')) -> 'org' ->> 'org_type') = 'TRD');
select t.ok('org types', 'the list filters by type', json_array_length(public.fn_pv2_list(t.id('NILE'), p_type => 'TRD') -> 'rows') = 1
  and not exists (select 1 from json_array_elements(public.fn_pv2_list(t.id('NILE'), p_type => 'NONE') -> 'rows') r where r ->> 'org_type' is not null));
select t.ok('org types', 'the counts add up to all of them', (select sum(value::int) from json_each_text(public.fn_pv2_counts(t.id('NILE')) -> 'types')) = (public.fn_pv2_counts(t.id('NILE')) ->> 'total')::int);
select public.fn_pv2_save_partner(jsonb_build_object('tenant_id', t.id('NILE'), 'rel_id', t.id('type_rel'), 'alias', 'Trader'));
select t.ok('org types', 'saving something else keeps the type', (public.fn_pv2_detail(t.id('type_rel')) -> 'org' ->> 'org_type') = 'TRD');
