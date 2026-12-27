-- Approvals go to the Logistics Manager. Where the organization has a Logistics Director they go to the Director, who can delegate them to
-- the Logistics Manager in LD/LM Management (docs/adr/0048). A person whose work role approves in an area keeps that right.

-- since when the Director lets the Logistics Manager of this organization approve; what was given before an earlier end does not count
alter table public.director_organizations add column if not exists lm_approves_since timestamptz;
comment on column public.director_organizations.lm_approves_since is 'Since when the Logistics Director lets the Logistics Manager of this organization approve too; empty: the Director approves';

create or replace function ops.fn_lm_approves_since(p_tenant uuid) returns timestamptz language sql stable security definer set search_path to '' as $$
  select max(d.lm_approves_since) from public.director_organizations d join ops.fn_managers(p_tenant) m on m.user_id = d.user_id and m.director
   where d.tenant_id = p_tenant and d.ended_at is null and d.lm_approves_since >= d.granted_at
$$;
create or replace function ops.fn_has_director(p_tenant uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from ops.fn_managers(p_tenant) m where m.director)
$$;
-- Does a manager with this role approve for the organization?
create or replace function ops.fn_role_approves(p_tenant uuid, p_role public.portal_role) returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce(p_role = 'logistics_director' or not ops.fn_has_director(p_tenant) or p_role = 'logistics_manager' and ops.fn_lm_approves_since(p_tenant) is not null, false)
$$;
create or replace function ops.fn_approving_managers(p_tenant uuid) returns table (user_id uuid, director boolean, first boolean)
language sql stable security definer set search_path to '' as $$
  -- first: told first; the other managers of an organization may approve too, but are told only when there is nobody else
  select m.user_id, m.director, u.portal_role in ('logistics_manager', 'logistics_director') from ops.fn_managers(p_tenant) m join public.users u on u.id = m.user_id where ops.fn_role_approves(p_tenant, u.portal_role)
$$;
-- The person who is signed in is a manager here, and the Director has kept the approvals
create or replace function ops.fn_director_decides() returns boolean language sql stable security definer set search_path to '' as $$
  select public.fn_is_manager() and not public.is_platform_admin() and not ops.fn_role_approves(public.current_tenant_id(), public.me_role())
$$;
create or replace function ops.fn_need_approver() returns void language plpgsql stable set search_path to '' as $$
begin
  if ops.fn_director_decides() and not ops.fn_pass_now() then raise exception 'The Logistics Director approves this' using errcode = '42501'; end if;
end $$;
revoke all on function ops.fn_lm_approves_since(uuid), ops.fn_has_director(uuid), ops.fn_role_approves(uuid, public.portal_role), ops.fn_approving_managers(uuid), ops.fn_director_decides(), ops.fn_need_approver() from public, anon, authenticated;

create or replace function ops.fn_may(p_areas text, p_level text) returns boolean language sql stable set search_path to '' as $$
  select public.fn_is_manager() and (p_level <> 'APPROVE' or not ops.fn_director_decides()) or ops.fn_work_level(public.current_tenant_id(), public.fn_me(), p_areas) >= array_position(array['SEE', 'PREPARE', 'APPROVE'], p_level)
$$;
create or replace function ops.fn_approvers(p_tenant uuid) returns uuid[] language sql stable set search_path to '' as $$
  select coalesce(array_agg(x.id), '{}') from (select m.user_id as id from ops.fn_approving_managers(p_tenant) m where m.first or not exists (select 1 from ops.fn_approving_managers(p_tenant) f where f.first)
    union select h.to_user from ops.fn_handovers_now(p_tenant) h) x
$$;
create or replace function ops.fn_comparison_people(p_tenant uuid, p_sender uuid) returns uuid[] language sql stable security definer set search_path to '' as $$
  with m as (select x.* from ops.fn_approving_managers(p_tenant) x where x.user_id is distinct from p_sender)
  select array(select m.user_id from m where m.first or not exists (select 1 from m f where f.first) union select h.to_user from ops.fn_handovers_now(p_tenant) h except select p_sender)
$$;

-- The Director delegates the approvals of one organization to its Logistics Manager, or takes them back
create or replace function public.fn_director_delegate(p_company uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v_people uuid[];
begin
  if not (public.is_platform_admin() or public.fn_is_director() and public.fn_acting_manager_customer() is null and p_company = any (coalesce(public.fn_director_all_companies(), '{}'))) then
    raise exception 'Only the Logistics Director of this organization or a portal admin can do this' using errcode = '42501'; end if;
  if p_on is null then raise exception 'Choose who approves'; end if;
  if not ops.fn_has_director(p_company) then raise exception 'This organization has no Logistics Director: its Logistics Manager approves already'; end if;
  if p_on = (ops.fn_lm_approves_since(p_company) is not null) then return public.fn_lmld_overview(); end if;
  select array_agg(u.id) into v_people from public.users u where u.tenant_id = p_company and u.portal_role = 'logistics_manager' and u.is_active and u.removed_at is null;
  if p_on and v_people is null then raise exception 'This organization has no Logistics Manager'; end if;
  update public.director_organizations d set lm_approves_since = case when p_on then now() end where d.tenant_id = p_company and d.ended_at is null;
  if v_people is not null then
    perform cst.fn_tell(p_company, v_people, case when p_on then 'The Logistics Director lets you approve' else 'The Logistics Director approves again' end, (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = p_company), '/approvals');
  end if;
  return public.fn_lmld_overview();
end $$;
revoke all on function public.fn_director_delegate(uuid, boolean) from public, anon;
grant execute on function public.fn_director_delegate(uuid, boolean) to authenticated;

do $do$ declare r record; v text; begin
  for r in select * from (values
    -- who stands in for a manager has the rights this manager has now
    ('ops.fn_handovers_now(uuid)', 'ops.fn_managers(p_tenant)', 'ops.fn_approving_managers(p_tenant)'),
    ('ops.fn_decide_right(uuid,uuid,text)', 'if handover is null then why := case when', 'if handover is null then why := case when ops.fn_director_decides() then ''DIRECTOR'' when'),
    ('public.fn_approval_decide(jsonb)', 'if v_t is null or not ops.fn_may(', 'perform ops.fn_need_approver();
  if v_t is null or not ops.fn_may('),
    ('cst.fn_work_tenant(text,text,text)', 'if p_level = ''APPROVE'' and', 'if p_level = ''APPROVE'' then perform ops.fn_need_approver(); end if;
    if p_level = ''APPROVE'' and'),
    ('public.fn_order_check(bigint,boolean,text)', 'if not ops.fn_may(', 'perform ops.fn_need_approver();
  if not ops.fn_may('),
    ('public.fn_order_class_step(jsonb)', 'if v_t is null or not ops.fn_may(', 'perform ops.fn_need_approver();
  if v_t is null or not ops.fn_may('),
    ('public.fn_tender_decide(uuid,boolean,text)', 'if v_right.why is distinct from ''OWN''', 'if v_right.why = ''DIRECTOR'' then raise exception ''The Logistics Director approves this'' using errcode = ''42501''; end if;
    if v_right.why is distinct from ''OWN'''),
    -- a manager cannot give away what only the Director may approve
    ('public.fn_approval_handover_save(jsonb)', 'if v_to is null or not exists', 'if ops.fn_has_director(v_t) and not (public.is_platform_admin() or public.me_role() = ''logistics_director'' or v_from = public.fn_me()) then raise exception ''Only the Logistics Director hands over the approvals here'' using errcode = ''42501''; end if;
  if not exists (select 1 from ops.fn_approving_managers(v_t) m where m.user_id = v_from) then raise exception ''The approvals of this organization go to its Logistics Director''; end if;
  if v_to is null or not exists'),
    ('public.fn_lmld_overview()', '''i_am_lm'', exists', '''lm_approves'', ops.fn_lm_approves_since(cos.id),
    ''i_am_lm'', exists')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if length(v) - length(replace(v, r.was, '')) <> length(r.was) then raise exception '%: % was not found once', r.fn, r.was; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

select public.fn_app_change_note('Approvals', 'Approvals go to the Logistics Manager. In an organization with a Logistics Director they go to the Director. In LD/LM Management the Director can delegate the approvals to the Logistics Manager, and take them back.');
