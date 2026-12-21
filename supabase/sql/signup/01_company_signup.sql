-- Company registration, onboarding and forgot password (21 Dec 2026).
-- Rollback: 01_company_signup.rollback.sql

-- 1. Tables -----------------------------------------------------------------------------------------------
create table public.company_signups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete set null,
  email citext not null,
  full_name text not null default '',
  phone text,
  job_title text,
  language text not null default 'en' references public.languages(code),
  company_name text,
  company_name_local text,
  country_code text,
  tax_id text,
  city text,
  address text,
  website text,
  modules text[] not null default '{}',
  status text not null default 'DRAFT' check (status in ('DRAFT','INFO','HELD','ACTIVE','DONE','REJECTED')),
  hold_reason text check (hold_reason in ('TAX','NAME','LIMIT')),
  match_company uuid references core.organizations(company_id) on delete set null,
  company_id uuid references core.organizations(company_id) on delete set null,
  joined_existing boolean not null default false,
  reason text,
  decided_by uuid references public.users(id) on delete set null,
  decided_at timestamptz,
  terms_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.company_signups is 'People who registered themselves and the company they entered during onboarding. ACTIVE = company created, waiting for the Portal Super Admin to assign LM or LD.';
create index ix_company_signups_status on public.company_signups(status, submitted_at);
create index ix_company_signups_company on public.company_signups(company_id);
create index ix_company_signups_match on public.company_signups(match_company);
create index ix_company_signups_decided_by on public.company_signups(decided_by);
create index ix_company_signups_language on public.company_signups(language);
alter table public.company_signups enable row level security;
revoke all on public.company_signups from public, anon, authenticated;
grant select on public.company_signups to authenticated;
grant all on public.company_signups to service_role;
create policy "own registration or super admin" on public.company_signups for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_super_admin()));
create trigger trg_company_signups_updated_at before update on public.company_signups
  for each row execute function public.set_updated_at();
create trigger zz_audit after insert or update on public.company_signups
  for each row execute function audit.fn_log('updated_at');

create table public.account_recovery (
  user_id uuid primary key references public.users(id) on delete cascade,
  email citext,
  verified_at timestamptz,
  pending_email citext,
  code_hash text,
  code_expires timestamptz,
  tries int not null default 0,
  updated_at timestamptz not null default now()
);
comment on table public.account_recovery is 'Verified recovery e-mail per login, used by forgot password for username-only accounts. Read and written by server functions only.';
create unique index ux_account_recovery_email on public.account_recovery(email) where email is not null;
alter table public.account_recovery enable row level security;
revoke all on public.account_recovery from public, anon, authenticated;
grant all on public.account_recovery to service_role;

create table public.auth_rate_log (
  k text primary key,
  n int not null default 1,
  since timestamptz not null default now()
);
comment on table public.auth_rate_log is 'Counter per hashed key (address or visitor) for register, forgot password and recovery e-mail limits. Starts again after each window.';
alter table public.auth_rate_log enable row level security;
revoke all on public.auth_rate_log from public, anon, authenticated;
grant all on public.auth_rate_log to service_role;

-- 2. Rate limit (server only) -----------------------------------------------------------------------------
create function public.fn_auth_rate_ok(p_key text, p_max int, p_minutes int) returns boolean
language sql security definer set search_path to 'public' as $$
  insert into auth_rate_log as l (k) values (p_key)
  on conflict (k) do update set
    n = case when l.since < now() - make_interval(mins => p_minutes) then 1 else l.n + 1 end,
    since = case when l.since < now() - make_interval(mins => p_minutes) then now() else l.since end
  returning n <= p_max
$$;

-- 3. Registration -----------------------------------------------------------------------------------------
create function public.fn_signup_name_key(p text) returns text
language sql immutable set search_path to 'public' as $$
  select nullif(regexp_replace(
    regexp_replace(lower(coalesce(p, '')), '\y(s\.?a\.?e|l\.?l\.?c|ltd|limited|inc|co|company|corp|corporation|gmbh|plc|group)\y\.?', '', 'g'),
    '[^[:alnum:]]', '', 'g'), '')
$$;

create function public.fn_signup_me() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare s company_signups; u users; a record;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into u from users where id = auth.uid();
  select * into s from company_signups where user_id = auth.uid();
  select email, raw_user_meta_data->>'full_name' fn, raw_user_meta_data->>'name' nm into a from auth.users where id = auth.uid();
  return jsonb_build_object(
    'state', case when u.id is not null then 'member' when s.id is null then 'new' else lower(s.status) end,
    'awaiting_role', coalesce(u.portal_role = 'stakeholder_user' and s.status = 'ACTIVE', false),
    'email', a.email,
    'full_name', coalesce(nullif(s.full_name, ''), a.fn, a.nm, ''),
    'phone', s.phone, 'job_title', s.job_title, 'language', s.language,
    'company_name', s.company_name, 'company_name_local', s.company_name_local, 'country_code', s.country_code,
    'tax_id', s.tax_id, 'city', s.city, 'address', s.address, 'website', s.website,
    'modules', coalesce(to_jsonb(s.modules), '[]'::jsonb),
    'reason', case when s.status in ('INFO','REJECTED') then s.reason end);
end $$;

create function public.fn_signup_save(p jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare v_mail text; s company_signups;
  t text[] := array['full_name','phone','job_title','company_name','company_name_local','tax_id','city','address','website']; f text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from users where id = auth.uid()) then raise exception 'You already belong to a company'; end if;
  select email into v_mail from auth.users where id = auth.uid() and email_confirmed_at is not null and not coalesce(is_anonymous, false);
  if v_mail is null then raise exception 'Confirm your e-mail first'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'Nothing to save'; end if;
  foreach f in array t loop
    if length(coalesce(p->>f, '')) > 300 then raise exception 'One of the fields is too long'; end if;
  end loop;
  if coalesce(p->>'country_code', '') <> '' and not exists (select 1 from countries where code = p->>'country_code') then
    raise exception 'Choose a country from the list'; end if;
  insert into company_signups (user_id, email) values (auth.uid(), v_mail) on conflict (user_id) do nothing;
  select * into s from company_signups where user_id = auth.uid() for update;
  if s.status not in ('DRAFT','INFO') then raise exception 'Your registration was already sent'; end if;
  update company_signups set
    email = v_mail,
    full_name = case when p ? 'full_name' then btrim(coalesce(p->>'full_name', '')) else full_name end,
    phone = case when p ? 'phone' then nullif(btrim(p->>'phone'), '') else phone end,
    job_title = case when p ? 'job_title' then nullif(btrim(p->>'job_title'), '') else job_title end,
    language = case when exists (select 1 from languages where code = p->>'language') then p->>'language' else language end,
    company_name = case when p ? 'company_name' then nullif(btrim(p->>'company_name'), '') else company_name end,
    company_name_local = case when p ? 'company_name_local' then nullif(btrim(p->>'company_name_local'), '') else company_name_local end,
    country_code = case when p ? 'country_code' then nullif(p->>'country_code', '') else country_code end,
    tax_id = case when p ? 'tax_id' then nullif(btrim(p->>'tax_id'), '') else tax_id end,
    city = case when p ? 'city' then nullif(btrim(p->>'city'), '') else city end,
    address = case when p ? 'address' then nullif(btrim(p->>'address'), '') else address end,
    website = case when p ? 'website' then nullif(btrim(p->>'website'), '') else website end,
    modules = case when jsonb_typeof(p->'modules') = 'array'
      then array(select distinct x from jsonb_array_elements_text(p->'modules') x
                 where x in ('FIN','FOU','LIN','LOU','TAD','DRW','FZN','SCZ','EDF','WMS')) else modules end
  where id = s.id;
  return public.fn_signup_me();
end $$;

-- Creates the company (or joins p_existing) and makes the person its Internal User. Internal: no caller check here.
create function public.fn_signup_activate(p_id uuid, p_existing uuid default null) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare s company_signups; v_co uuid := p_existing; v_dep uuid;
begin
  select * into s from company_signups where id = p_id for update;
  if s.user_id is null then raise exception 'This person no longer has a sign-in'; end if;
  if exists (select 1 from users where id = s.user_id) then raise exception 'This person already belongs to a company'; end if;
  if v_co is null then
    v_co := core.org_create(s.company_name, s.tax_id, s.country_code, s.company_name_local, null, s.email::text, s.phone, false);
    insert into core.org_role (org_uid, role, source) select org_uid, 'PCL', 'fn_signup_activate' from core.organizations where company_id = v_co
    on conflict (org_uid, role) do update set active = true;
    perform public.fn_seed_company_org(v_co);
  end if;
  select id into v_dep from departments where company_id = v_co and lower(name) = 'logistics' and is_active limit 1;
  insert into users (id, tenant_id, role, full_name, email, phone, portal_role, department_id, language, must_change_password)
  values (s.user_id, v_co, 'OPERATOR', s.full_name, s.email, s.phone, 'stakeholder_user', v_dep, s.language, false);
  update company_signups set status = 'ACTIVE', company_id = v_co, joined_existing = p_existing is not null, hold_reason = null where id = p_id;
  return v_co;
end $$;

create function public.fn_signup_submit() returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare s company_signups; v_match uuid; v_hold text; v_key text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into s from company_signups where user_id = auth.uid() for update;
  if s.id is null then raise exception 'Fill in your company first'; end if;
  if s.status not in ('DRAFT','INFO') then return public.fn_signup_me(); end if;
  if length(s.full_name) < 3 then raise exception 'Enter your full name'; end if;
  if length(coalesce(s.company_name, '')) < 2 then raise exception 'Enter the company name'; end if;
  if s.country_code is null then raise exception 'Choose the country'; end if;
  if length(coalesce(public.md_norm_tax(s.tax_id), '')) < 5 or s.tax_id ilike 'TMP%' then raise exception 'Enter the company Tax ID'; end if;
  perform pg_advisory_xact_lock(hashtextextended('company_signup', 7));
  select x into v_match from core.orgs_by_tax(s.country_code, s.tax_id) x limit 1;
  if v_match is not null then v_hold := 'TAX';
  else
    v_key := public.fn_signup_name_key(s.company_name);
    select o.company_id into v_match from core.organizations o
     where v_key is not null and (public.fn_signup_name_key(o.legal_name_en) = v_key or public.fn_signup_name_key(o.legal_name_ar) = v_key
        or public.fn_signup_name_key(o.legal_name_ar) = public.fn_signup_name_key(s.company_name_local)) limit 1;
    if v_match is not null then v_hold := 'NAME';
    elsif (select count(*) from company_signups where submitted_at > now() - interval '1 day' and status in ('ACTIVE','DONE')) >= 30 then v_hold := 'LIMIT';
    end if;
  end if;
  update company_signups set submitted_at = now(), terms_at = now(), reason = null, match_company = v_match, hold_reason = v_hold,
    status = case when v_hold is null then status else 'HELD' end where id = s.id;
  if v_hold is null then perform public.fn_signup_activate(s.id, null); end if;
  return public.fn_signup_me();
end $$;

-- 4. Portal Super Admin only ------------------------------------------------------------------------------
create function public.fn_signup_list() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.is_super_admin() then raise exception 'Only the Portal Super Admin can see new registrations'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id, 'status', s.status, 'hold_reason', s.hold_reason, 'full_name', s.full_name, 'email', s.email, 'phone', s.phone,
      'job_title', s.job_title, 'language', s.language, 'company_name', s.company_name, 'company_name_local', s.company_name_local,
      'country_code', s.country_code, 'tax_id', s.tax_id, 'city', s.city, 'address', s.address, 'website', s.website, 'modules', s.modules,
      'company_id', s.company_id, 'joined_existing', s.joined_existing, 'submitted_at', s.submitted_at,
      'match', case when m.company_id is not null then jsonb_build_object('name', m.legal_name_en, 'account', core.portal_account(m.company_id)) end,
      'manager', (select u.full_name from users u where u.tenant_id = s.company_id and u.portal_role = 'logistics_manager' and u.is_active limit 1))
      order by s.submitted_at)
    from company_signups s left join core.organizations m on m.company_id = s.match_company
    where s.status in ('HELD','ACTIVE') and s.user_id is not null), '[]'::jsonb);
end $$;

create function public.fn_signup_decide(p_id uuid, p_action text, p_reason text default null) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare s company_signups; v_acct text; v_reason text := nullif(btrim(coalesce(p_reason, '')), ''); v_lm text;
begin
  if not public.is_super_admin() then raise exception 'Only the Portal Super Admin can decide on new registrations'; end if;
  select * into s from company_signups where id = p_id for update;
  if s.id is null then raise exception 'Registration not found'; end if;
  if length(coalesce(v_reason, '')) > 1000 then raise exception 'The reason is too long'; end if;
  if p_action in ('INFO','REJECT') and v_reason is null then raise exception 'Write a short reason. The person will see it'; end if;

  if s.status = 'HELD' and p_action = 'NEW' then
    perform public.fn_signup_activate(s.id, null);
  elsif s.status = 'HELD' and p_action = 'MATCH' then
    if s.match_company is null then raise exception 'There is no matching company to use'; end if;
    v_acct := core.portal_account(s.match_company);
    if v_acct = 'platform' then raise exception 'Nobody can join the ByKonsol company from a registration'; end if;
    if v_acct in ('partner','none') then perform public.fn_make_portal_company(s.match_company, 'client'); end if;
    perform public.fn_signup_activate(s.id, s.match_company);
  elsif s.status = 'HELD' and p_action = 'INFO' then
    update company_signups set status = 'INFO', reason = v_reason where id = s.id;
  elsif s.status = 'HELD' and p_action = 'REJECT' then
    update company_signups set status = 'REJECTED', reason = v_reason where id = s.id;
  elsif s.status = 'ACTIVE' and p_action = 'LM' then
    select full_name into v_lm from users where tenant_id = s.company_id and portal_role = 'logistics_manager' and is_active and id <> s.user_id limit 1;
    if v_lm is not null then raise exception 'This company already has a Logistics Manager'; end if;
    perform public.fn_set_logistics_manager(s.company_id, s.user_id);
  elsif s.status = 'ACTIVE' and p_action = 'LD' then
    perform public.fn_director_make(s.user_id, true);
  elsif s.status = 'ACTIVE' and p_action = 'USER' then
    update company_signups set status = 'DONE' where id = s.id;
  elsif s.status = 'ACTIVE' and p_action = 'REJECT' then
    update company_signups set status = 'REJECTED', reason = v_reason where id = s.id;
    update users set is_active = false where id = s.user_id;
    if not s.joined_existing and not exists (select 1 from users where tenant_id = s.company_id and is_active) then
      update core.organizations set is_active = false where company_id = s.company_id;
    end if;
    -- the app's /api/admin/signups route then bans the sign-in, which ends its sessions
  else
    raise exception 'This registration was already handled. Refresh the list';
  end if;
  update company_signups set decided_by = auth.uid(), decided_at = now() where id = s.id;
  select * into s from company_signups where id = p_id;
  return jsonb_build_object('status', s.status, 'user_id', s.user_id, 'email', s.email, 'full_name', s.full_name,
    'language', s.language, 'company', s.company_name, 'reason', s.reason);
end $$;

-- While a self-registered company waits, only the Portal Super Admin may give its people a leading role.
create function public.trg_signup_role() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.portal_role is distinct from old.portal_role
     and new.portal_role in ('logistics_manager','logistics_director','stakeholder_admin','portal_admin')
     and exists (select 1 from company_signups s where s.status = 'ACTIVE'
                  and (s.user_id = new.id or (s.company_id = new.tenant_id and not s.joined_existing))) then
    if not public.is_super_admin() then
      raise exception 'Only the Portal Super Admin can assign the Logistics Manager or Director of a newly registered company'; end if;
    update company_signups set status = 'DONE' where user_id = new.id and status = 'ACTIVE';
  end if;
  return new;
end $$;
create trigger trg_01_signup_role before update of portal_role on public.users
  for each row execute function public.trg_signup_role();

-- 5. Forgot password and recovery e-mail (server only, except fn_recovery_mine) ---------------------------
create function public.fn_recovery_target(p_login text) returns jsonb
language sql stable security definer set search_path to 'public' as $$
  -- the login address (what the link signs in) and the address the mail goes to; nothing for an unreachable account
  select jsonb_build_object('user_id', a.id, 'login', a.email, 'name', coalesce(u.full_name, ''),
           'language', coalesce(u.language, s.language),
           'mail_to', case when a.email ilike '%@portal.bykonsol.com' then r.email::text else a.email end)
    from auth.users a
    left join users u on u.id = a.id
    left join company_signups s on s.user_id = a.id
    left join account_recovery r on r.user_id = a.id and r.verified_at is not null
   where coalesce(a.is_sso_user, false) = false and a.deleted_at is null
     and (a.banned_until is null or a.banned_until < now())
     and coalesce(u.is_active, true) and u.removed_at is null
     and (lower(a.email) = lower(btrim(p_login))
          or (position('@' in p_login) = 0 and u.username = btrim(p_login)::citext)
          or r.email = btrim(p_login)::citext)
     and not (a.email ilike '%@portal.bykonsol.com' and r.email is null)
   order by (lower(a.email) = lower(btrim(p_login))) desc
   limit 1
$$;

create function public.fn_recovery_start(p_user uuid, p_password text, p_email text, p_code_hash text) returns jsonb
language plpgsql security definer set search_path to 'public', 'extensions' as $$
declare v_enc text;
begin
  select encrypted_password into v_enc from auth.users where id = p_user;
  if not exists (select 1 from users where id = p_user and is_active) then return jsonb_build_object('ok', false, 'reason', 'Not signed in'); end if;
  if coalesce(v_enc, '') <> '' and v_enc <> crypt(coalesce(p_password, ''), v_enc) then
    return jsonb_build_object('ok', false, 'reason', 'The current password is not correct'); end if;
  insert into account_recovery (user_id, pending_email, code_hash, code_expires, tries)
  values (p_user, lower(btrim(p_email)), p_code_hash, now() + interval '15 minutes', 0)
  on conflict (user_id) do update set pending_email = excluded.pending_email, code_hash = excluded.code_hash,
    code_expires = excluded.code_expires, tries = 0, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

create function public.fn_recovery_verify(p_user uuid, p_code_hash text) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare r account_recovery;
begin
  select * into r from account_recovery where user_id = p_user for update;
  if r.code_hash is null or r.code_expires < now() or r.tries >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'The code has expired. Ask for a new one'); end if;
  if r.code_hash <> p_code_hash then
    update account_recovery set tries = tries + 1 where user_id = p_user;
    return jsonb_build_object('ok', false, 'reason', 'That code is not correct'); end if;
  if exists (select 1 from account_recovery where email = r.pending_email and user_id <> p_user)
     or exists (select 1 from auth.users where lower(email) = r.pending_email::text and id <> p_user) then
    return jsonb_build_object('ok', false, 'reason', 'That e-mail is already used by another account'); end if;
  update account_recovery set email = pending_email, verified_at = now(), pending_email = null, code_hash = null,
    code_expires = null, tries = 0, updated_at = now() where user_id = p_user;
  return jsonb_build_object('ok', true);
end $$;

create function public.fn_recovery_mine() returns text
language sql stable security definer set search_path to 'public' as $$
  select email::text from account_recovery where user_id = auth.uid() and verified_at is not null
$$;

-- 6. Grants -----------------------------------------------------------------------------------------------
revoke all on function public.fn_auth_rate_ok(text,int,int), public.fn_signup_name_key(text), public.fn_signup_me(), public.fn_signup_save(jsonb),
  public.fn_signup_activate(uuid,uuid), public.fn_signup_submit(), public.fn_signup_list(), public.fn_signup_decide(uuid,text,text),
  public.trg_signup_role(), public.fn_recovery_target(text), public.fn_recovery_start(uuid,text,text,text),
  public.fn_recovery_verify(uuid,text), public.fn_recovery_mine() from public, anon, authenticated;
grant execute on function public.fn_signup_me(), public.fn_signup_save(jsonb), public.fn_signup_submit(), public.fn_signup_list(),
  public.fn_signup_decide(uuid,text,text), public.fn_recovery_mine() to authenticated;
grant execute on function public.fn_auth_rate_ok(text,int,int), public.fn_recovery_target(text),
  public.fn_recovery_start(uuid,text,text,text), public.fn_recovery_verify(uuid,text) to service_role;
