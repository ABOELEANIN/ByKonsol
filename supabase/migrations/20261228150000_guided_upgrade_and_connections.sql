-- An external organization becomes a Portal Customer in one guided window, and the page CONNECTIONS answers the requests that
-- come with it (docs/adr/0053-an-upgrade-in-four-steps.md).

-- The Tax ID that counts is the one core.org_tax knows: a number of the directory (X00012345) is none. UNREGISTERED is the
-- status of every organization that was not checked yet and says nothing about its Tax ID.
create function core.org_tax_missing(p_company uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select public.md_norm_tax(core.org_tax(p_company)) is null or core.org_tax(p_company) ilike 'TMP%'
$$;
revoke all on function core.org_tax_missing(uuid) from public, anon, authenticated;

create or replace function public.fn_portal_company_candidates(p_q text) returns jsonb
language sql stable security definer set search_path to 'public' as $function$
  select case when not is_platform_admin() then '[]'::jsonb else coalesce((
    select jsonb_agg(x order by x->>'name') from (
      select jsonb_build_object('id', c.organization_id, 'name', c.legal_name_en, 'tax_id', coalesce(core.org_tax(c.organization_id), c.tax_id), 'country', c.country_code,
             'account_type', 'partner', 'temporary', core.org_tax_missing(c.organization_id),
             'listed_by', (select count(distinct ts.tenant_id) from tenant_stakeholders ts where ts.organization_id = c.organization_id and ts.tenant_id <> c.organization_id)) x
        from core.organizations c
       where core.portal_account(c.organization_id) = 'partner' and length(btrim(coalesce(p_q,''))) >= 2
         and (c.legal_name_en ilike '%' || btrim(p_q) || '%' or md_norm_tax(core.org_tax(c.organization_id)) like '%' || coalesce(md_norm_tax(p_q), '~') || '%')
       order by c.legal_name_en limit 25) q), '[]'::jsonb) end
$function$;

-- What the window shows: the organization, who lists it, its open request, and the connections there are.
create function public.fn_upgrade_plan(p_company uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $function$
declare v jsonb;
begin
  if not public.is_platform_admin() then raise exception 'Only a Portal Admin can make a portal organization'; end if;
  select jsonb_build_object('id', o.organization_id, 'name', o.legal_name_en, 'tax_id', coalesce(core.org_tax(o.organization_id), o.tax_id), 'country', o.country_code,
      'customer', core.portal_account(o.organization_id) in ('customer', 'platform'), 'temporary', core.org_tax_missing(o.organization_id),
      -- the same customers that public.fn_make_portal_company asks for a connection
      'listed_by', (select coalesce(jsonb_agg(distinct c.legal_name_en), '[]') from public.tenant_stakeholders t join core.organizations c on c.organization_id = t.tenant_id
          where t.organization_id = p_company and t.tenant_id <> p_company and t.approval_status = 'approved' and core.portal_account(t.tenant_id) = 'customer'),
      'request', (select jsonb_build_object('by', coalesce(u.full_name, u.username), 'at', r.requested_at, 'note', r.note) from public.organization_upgrade_requests r
          left join public.users u on u.id = r.requested_by where r.organization_id = p_company and r.status = 'pending' order by r.requested_at desc limit 1),
      'connections', (select coalesce(jsonb_agg(jsonb_build_object('id', k.id, 'name', c.legal_name_en, 'status', k.status) order by c.legal_name_en), '[]')
          from public.organization_connections k join core.organizations c on c.organization_id = case when k.from_tenant = p_company then k.to_tenant else k.from_tenant end
          where p_company in (k.from_tenant, k.to_tenant))) into v
    from core.organizations o where o.organization_id = p_company;
  if v is null then raise exception 'Organization not found'; end if;
  return v;
end $function$;
revoke all on function public.fn_upgrade_plan(uuid) from public, anon;
grant execute on function public.fn_upgrade_plan(uuid) to authenticated;

-- The Logistics Manager hears of the requests that wait, also when the manager comes after the upgrade.
create function core.trg_manager_hears_connections() returns trigger language plpgsql security definer set search_path to '' as $function$
declare v_names text;
begin
  select string_agg(o.legal_name_en, E'\n' order by o.legal_name_en) into v_names from public.organization_connections c join core.organizations o on o.organization_id = c.from_tenant
    where c.to_tenant = new.tenant_id and c.status = 'pending';
  if v_names is not null then perform cst.fn_tell(new.tenant_id, array[new.id], 'Connection requests wait for your answer', v_names, '/connections'); end if;
  return null;
end $function$;
revoke all on function core.trg_manager_hears_connections() from public, anon, authenticated;
create trigger manager_hears_connections after insert or update of portal_role on public.users
  for each row when (new.portal_role = 'logistics_manager' and new.is_active) execute function core.trg_manager_hears_connections();

create or replace function public.fn_connection_decide(p_id uuid, p_approve boolean, p_note text default null) returns text
language plpgsql security definer set search_path to 'public' as $function$
declare c organization_connections;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select * into c from organization_connections where id = p_id for update;
  if not found then raise exception 'Connection request not found'; end if;
  if c.to_tenant is distinct from current_tenant_id() then raise exception 'Only the organization that was asked can answer this request'; end if;
  if not (is_platform_admin() or coalesce(me_role() = 'logistics_manager', false)) then
    raise exception 'Only the Logistics Manager can answer connection requests'; end if;
  if p_approve is null then raise exception 'Choose accept or decline'; end if;
  -- the page offers no answer to an accepted one: two people answered at the same moment
  if c.status = 'approved' then raise exception 'This request was already accepted'; end if;
  update organization_connections set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(coalesce(p_note,'')), '')
   where id = p_id;
  -- the organization that waits for the answer
  perform cst.fn_tell(c.from_tenant, null, case when p_approve then 'Your connection request was accepted' else 'Your connection request was declined' end,
    concat_ws(' · ', (select legal_name_en from core.organizations where organization_id = c.to_tenant), nullif(btrim(coalesce(p_note,'')), '')), '/connections');
  return case when p_approve then 'approved' else 'rejected' end;
end $function$;

-- Making it a Portal Customer answers its open request too: it is not left in the list.
do $do$
declare v text := pg_get_functiondef('public.fn_make_portal_company(uuid,text)'::regprocedure); v_was text := '  if p_type = ''customer'' then
';
begin
  if length(v) - length(replace(v, v_was, '')) <> length(v_was) then raise exception 'fn_make_portal_company: the place was not found once'; end if;
  execute replace(v, v_was, v_was || '    update organization_upgrade_requests set status = ''approved'', decided_by = auth.uid(), decided_at = now() where organization_id = p_company and status = ''pending'';
');
end $do$;

-- the page CONNECTIONS and the list of upgrade requests show the Tax ID itself, not the number of the directory
do $do$
declare v text := pg_get_functiondef('public.fn_connections_mine()'::regprocedure);
begin
  if v !~ '''tax_id'', t\.tax_id,' then raise exception 'fn_connections_mine: the Tax ID was not found'; end if;
  execute replace(v, '''tax_id'', t.tax_id,', '''tax_id'', coalesce(core.org_tax(t.organization_id), t.tax_id),');
  v := pg_get_functiondef('public.fn_upgrade_requests()'::regprocedure);
  if v !~ 'legal_name_en, c\.tax_id,' then raise exception 'fn_upgrade_requests: the Tax ID was not found'; end if;
  execute replace(v, 'legal_name_en, c.tax_id,', 'legal_name_en, coalesce(core.org_tax(c.organization_id), c.tax_id),');
end $do$;

select public.fn_app_change_note('Organizations', 'UPGRADE TO PORTAL CUSTOMER is one guided window for the Portal Admins on /platform/organizations: 1 upgrade, 2 choose or add the Logistics Manager, 3 switch on modules, 4 see the connection requests. APPROVE of an upgrade request opens the same window.');
select public.fn_app_change_note('Connections', 'The page CONNECTIONS (/connections) shows the Logistics Manager which Portal Customers ask for a connection, with ACCEPT and DECLINE. After ACCEPT both organizations see the orders between them. The manager gets a message when a request waits, and the other organization when it is answered.');
