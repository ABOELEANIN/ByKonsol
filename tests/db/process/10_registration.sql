-- Registration from the first form to a working manager: only the Portal Super Admin decides, holds and refusals work, and a
-- recovery e-mail leads back to the right account.
insert into auth.users (id, email, email_confirmed_at, aud, role, encrypted_password)
select t.keep(k, gen_random_uuid()), k || '@example.com', case when k <> 'unconfirmed' then now() end, 'authenticated', 'authenticated',
  case when k = 'reg_admin' then extensions.crypt('Old-pass-123', extensions.gen_salt('bf')) end
from unnest(array['reg_admin', 'reg_lm', 'reg_ld', 'reg_tax', 'reg_name', 'reg_bad', 'unconfirmed']) k;
insert into public.users (id, tenant_id, role, full_name, email, username, portal_role)
values (t.id('reg_admin'), t.id('BYK'), 'ADMIN', 'Super Admin', 'reg_admin@example.com', 'reg_admin', 'super_admin');

create function t.register(k text, org text, tax text) returns text language plpgsql as $$
begin
  perform t.as_person(k);
  perform public.fn_signup_save(jsonb_build_object('full_name', 'Person ' || k, 'company_name', org, 'country_code', 'EG', 'tax_id', tax));
  return public.fn_signup_submit() ->> 'state';
end $$;
create function t.signup(k text) returns uuid language sql security definer as $$ select id from public.organization_signups where user_id = t.id(k) $$;
create function t.role_of(k text) returns text language sql security definer as $$ select portal_role::text from public.users where id = t.id(k) $$;

set role authenticated;
select t.as_person('unconfirmed');
select t.refused('registration', 'an e-mail that is not confirmed cannot register', 'select public.fn_signup_save(''{"full_name": "X Y Z"}'')', 'Confirm your e-mail');
select t.ok('registration', 'a new organization is open at once', t.register('reg_lm', 'Cedar Imports', '700000001') = 'member');
select t.ok('registration', 'and its person waits for a role', (public.fn_signup_me() ->> 'awaiting_role')::boolean);
select t.refused('registration', 'nobody gives a role to themselves', format('select public.fn_signup_decide(%L, ''LM'')', t.signup('reg_lm')), 'Only the Portal Super Admin');
select t.ok('registration', 'a second new organization opens too', t.register('reg_ld', 'Lotus Freight', '700000002') = 'member');
select t.ok('registration', 'a tax number that exists is held', t.register('reg_tax', 'Another Name', '100000001') = 'held');
select t.ok('registration', 'a name that exists is held', t.register('reg_name', 'Nile Foods', '700000003') = 'held');
select t.ok('registration', 'a third one opens', t.register('reg_bad', 'Unwanted Ventures', '700000004') = 'member');

select t.as_person('platform');
select t.refused('registration', 'a Portal Admin does not see the list', 'select public.fn_signup_list()', 'Only the Portal Super Admin');
select t.refused('registration', 'a Portal Admin gives no role', format('select public.fn_signup_decide(%L, ''LM'')', t.signup('reg_lm')), 'Only the Portal Super Admin');

select t.as_person('reg_admin');
select t.ok('registration', 'the Portal Super Admin sees all five', (select count(*) from jsonb_array_elements(public.fn_signup_list()) x where x ->> 'full_name' like 'Person reg%') = 5);
select public.fn_signup_decide(t.signup('reg_lm'), 'LM');
select t.ok('registration', 'the person becomes Logistics Manager', t.role_of('reg_lm') = 'logistics_manager');
select public.fn_signup_decide(t.signup('reg_ld'), 'LD');
select t.ok('registration', 'the person becomes Logistics Director', t.role_of('reg_ld') = 'logistics_director', t.role_of('reg_ld'));
select t.refused('registration', 'a refusal needs a reason', format('select public.fn_signup_decide(%L, ''REJECT'')', t.signup('reg_bad')), 'Write a short reason');
select public.fn_signup_decide(t.signup('reg_bad'), 'REJECT', 'Not a logistics organization');
select public.fn_signup_decide(t.signup('reg_name'), 'INFO', 'Send the trade licence');
select public.fn_signup_decide(t.signup('reg_tax'), 'MATCH');
select t.ok('registration', 'handled ones leave the list', not exists (select 1 from jsonb_array_elements(public.fn_signup_list()) x where x ->> 'full_name' in ('Person reg_lm', 'Person reg_ld', 'Person reg_bad', 'Person reg_name')));

select t.as_person('reg_lm');
select t.ok('registration', 'the new manager no longer waits', not (public.fn_signup_me() ->> 'awaiting_role')::boolean and public.me_role() = 'logistics_manager');
select t.ok('registration', 'and sees nothing of other organizations', not exists (select 1 from public.shipments) and not exists (select 1 from public.purchase_orders));
select t.as_person('reg_name');
select t.ok('registration', 'the reason reaches the person', public.fn_signup_me() ->> 'reason' = 'Send the trade licence');
reset role;
select t.ok('registration', 'a matched person joins the existing organization', (select tenant_id from public.users where id = t.id('reg_tax')) = t.id('NILE') and t.role_of('reg_tax') = 'stakeholder_user');
select t.ok('registration', 'a refused person and organization are switched off', not (select is_active from public.users where id = t.id('reg_bad')) and not (select o.is_active from core.organizations o join public.users u on u.tenant_id = o.company_id where u.id = t.id('reg_bad')));

-- Recovery e-mail and forgot password
select t.ok('recovery', 'a wrong password sets no recovery e-mail', not (public.fn_recovery_start(t.id('reg_admin'), 'wrong', 'help@example.com', 'h1') ->> 'ok')::boolean);
select t.ok('recovery', 'the right password starts it', (public.fn_recovery_start(t.id('reg_admin'), 'Old-pass-123', 'help@example.com', 'h1') ->> 'ok')::boolean);
select t.ok('recovery', 'a wrong code is refused', not (public.fn_recovery_verify(t.id('reg_admin'), 'h2') ->> 'ok')::boolean);
select t.ok('recovery', 'before the code is entered the e-mail finds nobody', public.fn_recovery_target('help@example.com') is null);
select t.ok('recovery', 'the right code confirms it', (public.fn_recovery_verify(t.id('reg_admin'), 'h1') ->> 'ok')::boolean);
select t.ok('recovery', 'forgot password finds the account by username and by recovery e-mail', public.fn_recovery_target('reg_admin') ->> 'user_id' = t.id('reg_admin')::text and public.fn_recovery_target('help@example.com') ->> 'user_id' = t.id('reg_admin')::text);
select t.ok('recovery', 'a refused person gets no link', public.fn_recovery_target('reg_bad@example.com') is null);
