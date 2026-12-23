-- The details of an organization: changed by its managers, and its list of external organizations is found by its own people.
\pset tuples_only on
select t.as_person('manager');
select public.fn_company_update(t.id('NILE'), '{"contact_phone": "+20 2 7654321"}');
select t.ok('organization', 'its manager changes the telephone number', (select contact_phone from core.organizations where organization_id = t.id('NILE')) = '+20 2 7654321');
select public.fn_org_type_set(t.id('NILE'), 'MFG');
select t.ok('organization', 'its manager chooses the type', (select org_type from core.organizations where organization_id = t.id('NILE')) = 'MFG');
select t.ok('organization', 'an external organization is found by its name', public.fn_partner_find(null, 'Delta Mills', 'EG', t.id('NILE')) is not null);
select t.refused('organization', 'a manager does not change another organization', format('select public.fn_company_update(%L, %L)', t.id('OTHER'), '{"contact_phone": "1"}'), 'Only a manager of this organization or a Portal Admin can change it');

select t.as_person('purchaser');
select t.refused('organization', 'its other people do not change its details', format('select public.fn_company_update(%L, %L)', t.id('NILE'), '{"name": "X"}'), 'Only a manager of this organization or a Portal Admin can change it');
select t.refused('organization', 'nor its type', format('select public.fn_org_type_set(%L, %L)', t.id('NILE'), 'TRD'), 'Not allowed');
select t.ok('organization', 'but find an external organization', public.fn_partner_find(null, 'Delta Mills', 'EG') is not null);

select t.as_person('other_manager');
select t.ok('organization', 'nobody looks into the list of another organization', public.fn_partner_find(null, 'Delta Mills', 'EG', t.id('NILE')) is null);

select t.as_person('platform');
select t.ok('organization', 'the portal administrator finds it for every organization', public.fn_partner_find('100000002', null, 'EG', t.id('NILE')) is not null);
select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false), set_config('byk.ctx', '', false);
