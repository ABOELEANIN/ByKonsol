-- Registration from the first form to a working manager: only the Portal Super Admin decides, holds and refusals work, and a
-- recovery e-mail leads back to the right account.
insert into auth.users (id, email, email_confirmed_at, aud, role, encrypted_password)
select t.keep(k, gen_random_uuid()), k || '@example.com', case when k <> 'unconfirmed' then now() end, 'authenticated', 'authenticated',
  case when k = 'reg_admin' then extensions.crypt('Old-pass-123', extensions.gen_salt('bf')) end
from unnest(array['reg_admin', 'reg_lm', 'reg_ld', 'reg_tax', 'reg_name', 'reg_bad', 'unconfirmed']) k;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
values (t.id('reg_admin'), t.id('BYK'), 'ADMIN', 'Super Admin', 'reg_admin@example.com', 'reg_admin', 'super_admin');

-- The number formats come from the migration; the test country has none yet
update md.cnt set dial_prefix = '+20', phone_pattern = '^(1[0-25][0-9]{8}|2[0-9]{8})$', tax_id_pattern = '^[0-9]{9}$',
  tax_id_format = 'Tax registration number: 9 digits' where cnt_code = 'EG';
set session_replication_role = replica;
insert into md.cnt (row_key, tenant_id, cnt_code, cnt_name, active, dial_prefix, phone_pattern, tax_id_format)
values ('AG', 'a1000000-0000-0000-0000-000000000001', 'AG', 'Antigua and Barbuda', true, '+1 268', '^268[0-9]{7}$', 'No tax number is issued');
reset session_replication_role;
select t.ok('registration', 'one phone number, however it is written', (select count(distinct public.fn_phone_full('EG', x)) = 1 and min(public.fn_phone_full('EG', x)) = '+201001234567'
  from unnest(array['0100 123 4567', '100-123-4567', '+20 100 123 4567', '0020 1001234567', '٠١٠٠١٢٣٤٥٦٧']) x));
select t.ok('registration', 'an area code in the dial prefix may be left out', public.fn_phone_full('AG', '464 1234') = '+12684641234' and public.fn_phone_full('AG', '1 268 464 1234') = '+12684641234');
select t.ok('registration', 'a number of another country or length is refused', public.fn_phone_full('EG', '+44 7781 123456') is null and public.fn_phone_full('EG', '0100 123 456') is null and public.fn_phone_full('EG', 'call me') is null);
select t.ok('registration', 'the tax ID follows the country', public.fn_signup_tax_problem('EG', '700-000-001') is null and public.fn_signup_tax_problem('EG', '7000001') = 'FORMAT'
  and public.fn_signup_tax_problem('EG', '') = 'MISSING' and public.fn_signup_tax_problem('AG', null) is null);
select t.ok('registration', 'the form gets the countries', public.fn_signup_countries('fr') @> '[{"code": "EG", "dial": "+20", "no_tax": false}, {"code": "AG", "no_tax": true}]');

insert into public.modules (code, name, direction, scope, family) values ('LCM', 'Landed Cost Management', 'INBOUND', 'FOREIGN', 'COMPLIANCE') on conflict do nothing;
create function t.modules_of(org uuid) returns text language sql security definer as $$
  select string_agg(module_code::text, ' ' order by module_code::text) from public.organization_module_settings where organization_id = org and enabled $$;
create function t.register(k text, org text, tax text, more jsonb default '{}') returns text language plpgsql as $$
begin
  perform t.as_person(k);
  perform public.fn_signup_save(jsonb_build_object('full_name', 'Person ' || k, 'organization_name', org, 'country_code', 'EG', 'tax_id', tax,
    'phone_country', 'EG', 'phone', '0100 123 4567', 'operating_regime', 'MNLD', 'org_type', 'TRD', 'legal_structure', 'LLC') || more);
  return public.fn_signup_submit() ->> 'state';
end $$;
create function t.signup(k text) returns uuid language sql security definer as $$ select id from public.organization_signups where user_id = t.id(k) $$;
create function t.signup_org(k text) returns uuid language sql security definer as $$ select organization_id from public.organization_signups where user_id = t.id(k) $$;
create function t.role_of(k text) returns text language sql security definer as $$ select portal_role::text from public.users where id = t.id(k) $$;

set role authenticated;
select t.as_person('unconfirmed');
select t.refused('registration', 'an e-mail that is not confirmed cannot register', 'select public.fn_signup_save(''{"full_name": "X Y Z"}'')', 'Confirm your e-mail');
select t.as_person('reg_lm');
select t.refused('registration', 'a phone number that does not fit the country', 'select public.fn_signup_save(''{"phone_country": "EG", "phone": "12"}'')', 'does not fit the chosen country');
select t.refused('registration', 'no phone number', 'select t.register(''reg_lm'', ''Cedar Imports'', ''700000001'', ''{"phone": ""}'')', 'Enter your phone number');
select t.refused('registration', 'the same organization twice', 'select t.register(''reg_ld'', ''Lotus Freight'', ''700000002'', ''{"requested_role": "LD", "extra_orgs": [{"organization_name": "Lotus Two", "country_code": "EG", "operating_regime": "MNLD", "org_type": "MFG", "legal_structure": "SAE", "tax_id": "700-000-002"}]}'')', 'listed twice');
select t.refused('registration', 'a further organization without a tax ID', 'select t.register(''reg_ld'', ''Lotus Freight'', ''700000002'', ''{"requested_role": "LD", "extra_orgs": [{"organization_name": "Lotus Two", "country_code": "EG", "operating_regime": "MNLD", "org_type": "MFG", "legal_structure": "SAE"}]}'')', 'Tax ID');
select t.ok('registration', 'an odd tax ID is a warning, for the organization it belongs to', public.fn_signup_save('{"country_code": "EG", "tax_id": "700000001", "requested_role": "LD",
  "extra_orgs": [{"country_code": "EG", "tax_id": "12345"}, {"country_code": "AG"}]}') -> 'tax_problems' = '[null, "FORMAT", null]');
select t.ok('registration', 'operations and compliance modules are kept, unknown ones are not',
  (select array_agg(m order by m) from jsonb_array_elements_text(public.fn_signup_save('{"modules": ["FIN", "WMS", "LCM", "TAD", "EZN", "ICA", "SCZ", "NOPE"]}') -> 'modules') m)
    = array['EZN', 'FIN', 'ICA', 'LCM', 'TAD', 'WMS']);
select t.ok('registration', 'a Logistics Manager has one organization', public.fn_signup_save('{"requested_role": "LM"}') -> 'extra_orgs' = '[]');
select t.ok('registration', 'a new organization is open at once', t.register('reg_lm', 'Cedar Imports', '700000001', '{"modules": ["FIN", "LCM"]}') = 'member');
select t.ok('registration', 'and its person waits for a role', (public.fn_signup_me() ->> 'awaiting_role')::boolean);
select t.refused('registration', 'nobody gives a role to themselves', format('select public.fn_signup_decide(%L, ''LM'')', t.signup('reg_lm')), 'Only the Portal Super Admin');
select t.ok('registration', 'a second new organization opens too', t.register('reg_ld', 'Lotus Freight', '700000002', '{"requested_role": "LD", "modules": ["WMS"], "extra_orgs": [
  {"organization_name": "Lotus Trucking", "country_code": "EG", "operating_regime": "MNLD", "org_type": "MFG", "legal_structure": "SAE", "tax_id": "700000012"}, {"organization_name": "Lotus Islands", "country_code": "AG", "org_type": "SRV", "legal_structure_other": "Ltd", "trade_capacities": "IOU ISV"},
  {"organization_name": "Some Other Name", "country_code": "EG", "operating_regime": "MNLD", "org_type": "MFG", "legal_structure": "SAE", "tax_id": "100000001"}]}') = 'member');
select t.ok('registration', 'a tax number that exists is held', t.register('reg_tax', 'Another Name', '100000001', '{"modules": ["QIZ"]}') = 'held');
select t.ok('registration', 'a name that exists is held', t.register('reg_name', 'Nile Foods', '700000003') = 'held');
select t.ok('registration', 'a third one opens', t.register('reg_bad', 'Unwanted Ventures', '700000004', '{"modules": ["FIN"]}') = 'member');
select t.ok('registration', 'no module is on before the approval', t.modules_of(t.signup_org('reg_lm')) is null);

select t.as_person('platform');
select t.refused('registration', 'a Portal Admin does not see the list', 'select public.fn_signup_list()', 'Only the Portal Super Admin');
select t.refused('registration', 'a Portal Admin gives no role', format('select public.fn_signup_decide(%L, ''LM'')', t.signup('reg_lm')), 'Only the Portal Super Admin');

select t.as_person('reg_admin');
select t.ok('registration', 'the Portal Super Admin sees all five', (select count(*) from jsonb_array_elements(public.fn_signup_list()) x where x ->> 'full_name' like 'Person REG%') = 5);
select public.fn_signup_decide(t.signup('reg_lm'), 'LM');
select t.ok('registration', 'the person becomes Logistics Manager', t.role_of('reg_lm') = 'logistics_manager');
select t.ok('registration', 'the list shows the function asked for and which organizations exist', (select x ->> 'requested_role' = 'LD' and jsonb_array_length(x -> 'extra_orgs') = 3
  and x #>> '{extra_orgs,0,exists}' is null and x #>> '{extra_orgs,2,exists}' is not null from jsonb_array_elements(public.fn_signup_list()) x where x ->> 'full_name' = 'Person REG_LD'));
select t.ok('registration', 'an organization that exists is not given to the new director', public.fn_signup_decide(t.signup('reg_ld'), 'LD') -> 'skipped' = '["Some Other Name"]');
select t.ok('registration', 'the person becomes Logistics Director', t.role_of('reg_ld') = 'logistics_director', t.role_of('reg_ld'));
select t.refused('registration', 'a refusal needs a reason', format('select public.fn_signup_decide(%L, ''REJECT'')', t.signup('reg_bad')), 'Write a short reason');
select public.fn_signup_decide(t.signup('reg_bad'), 'REJECT', 'Not a logistics organization');
select public.fn_signup_decide(t.signup('reg_name'), 'INFO', 'Send the trade licence');
select public.fn_signup_decide(t.signup('reg_tax'), 'MATCH');
select t.ok('registration', 'handled ones leave the list', not exists (select 1 from jsonb_array_elements(public.fn_signup_list()) x where x ->> 'full_name' in ('Person REG_LM', 'Person REG_LD', 'Person REG_BAD', 'Person REG_NAME')));

select t.as_person('reg_lm');
select t.ok('registration', 'the new manager no longer waits', not (public.fn_signup_me() ->> 'awaiting_role')::boolean and public.me_role() = 'logistics_manager');
select t.ok('registration', 'and sees nothing of other organizations', not exists (select 1 from public.shipments) and not exists (select 1 from public.purchase_orders));
select t.as_person('reg_name');
select t.ok('registration', 'the reason reaches the person', public.fn_signup_me() ->> 'reason' = 'Send the trade licence');
reset role;
select t.ok('registration', 'the director has the first organization and the two new ones', (select array_agg(o.legal_name_en order by o.legal_name_en) from public.director_organizations d
  join core.organizations o on o.organization_id = d.tenant_id where d.user_id = t.id('reg_ld') and d.ended_at is null) = array['Lotus Freight', 'Lotus Islands', 'Lotus Trucking']);
select t.ok('registration', 'they are Portal Customers', (select bool_and(core.portal_account(tenant_id) = 'customer') from public.director_organizations where user_id = t.id('reg_ld')));
select t.ok('registration', 'a matched person joins the existing organization', (select tenant_id from public.users where id = t.id('reg_tax')) = t.id('NILE') and t.role_of('reg_tax') = 'stakeholder_user');
select t.ok('registration', 'a refused person and organization are switched off', not (select is_active from public.users where id = t.id('reg_bad')) and not (select o.is_active from core.organizations o join public.users u on u.tenant_id = o.organization_id where u.id = t.id('reg_bad')));
select t.ok('registration', 'approval switches on the chosen modules, and the logistics modules a finance module needs, not Customs', t.modules_of(t.signup_org('reg_lm')) = 'FIN FOU LCM LIN LOU', t.modules_of(t.signup_org('reg_lm')));
select t.ok('registration', 'every organization of a new director gets the chosen modules', (select count(*) = 3 and bool_and(t.modules_of(tenant_id) = 'FIN FOU LIN LOU WMS')
  from public.director_organizations where user_id = t.id('reg_ld') and ended_at is null));
select t.ok('registration', 'a refused registration switches nothing on', t.modules_of(t.signup_org('reg_bad')) is null);
select t.as_person('reg_admin');
set role authenticated;
select public.fn_signup_decide(t.signup('reg_tax'), 'USER');
reset role;
select t.ok('registration', 'an organization that existed keeps its own modules', not exists (select 1 from public.organization_module_settings where organization_id = t.id('NILE') and module_code = 'QIZ'));

-- Recovery e-mail and forgot password
select t.ok('recovery', 'a wrong password sets no recovery e-mail', not (public.fn_recovery_start(t.id('reg_admin'), 'wrong', 'help@example.com', 'h1') ->> 'ok')::boolean);
select t.ok('recovery', 'the right password starts it', (public.fn_recovery_start(t.id('reg_admin'), 'Old-pass-123', 'help@example.com', 'h1') ->> 'ok')::boolean);
select t.ok('recovery', 'a wrong code is refused', not (public.fn_recovery_verify(t.id('reg_admin'), 'h2') ->> 'ok')::boolean);
select t.ok('recovery', 'before the code is entered the e-mail finds nobody', public.fn_recovery_target('help@example.com') is null);
select t.ok('recovery', 'the right code confirms it', (public.fn_recovery_verify(t.id('reg_admin'), 'h1') ->> 'ok')::boolean);
select t.ok('recovery', 'forgot password finds the account by username and by recovery e-mail', public.fn_recovery_target('reg_admin') ->> 'user_id' = t.id('reg_admin')::text and public.fn_recovery_target('help@example.com') ->> 'user_id' = t.id('reg_admin')::text);
select t.ok('recovery', 'a refused person gets no link', public.fn_recovery_target('reg_bad@example.com') is null);

-- The name of a person: the first name with one capital, the rest in capitals; a name of one word stays
select t.as_person(null);
do $$
declare
  typed text;
  shown text;
begin
  for typed, shown in select * from (values ('nadia fawzy', 'Nadia FAWZY'), ('  REEM  Al Falasi ', 'Reem AL FALASI'), ('jean-pierre Moreau', 'Jean-Pierre MOREAU'), ('منى فوزي', 'منى فوزي'), ('BoO', 'BoO')) v loop
    update public.users set full_name = typed where id = t.id('reg_lm');
    perform t.ok('registration', 'a name is written as ' || shown, (select full_name = shown from public.users where id = t.id('reg_lm')), (select full_name from public.users where id = t.id('reg_lm')));
  end loop;
end $$;
