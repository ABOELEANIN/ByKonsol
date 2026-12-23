-- The phone and e-mail of a contact of an external organization live in public.partner_contacts, where the people who may
-- edit the contact may write them. The screen wrote them to public.contact_points, which refuses everyone but platform
-- admins, so they were lost. This window now reads both places.
CREATE OR REPLACE FUNCTION public.fn_pv2_detail(p_rel uuid)
 RETURNS json
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare pr partner_relationships; v json;
begin
  select * into pr from partner_relationships where id=p_rel;
  if pr.id is null or not (is_platform_admin() or (pr.tenant_id=current_tenant_id() and fn_has_perm('partners.view'))) then raise exception 'Not found'; end if;
  select json_build_object(
    'relationship', to_json(pr),
    'org', (select json_build_object('id',c.company_id,'name',c.legal_name_en,'legal_name_local',case when c.legal_name_ar is distinct from c.legal_name_en then c.legal_name_ar end,'country_code',c.country_code,'org_type',c.org_type,'verification',case when c.status = 'VERIFIED' then 'verified' else 'unverified' end,
                    'is_tenant', exists (select 1 from tenants t where t.id=c.company_id), 'parent', (select p.legal_name_en from core.organizations p where p.org_uid=c.parent_org_uid)) from core.organizations c where c.company_id=pr.partner_org_id),
    'identifiers', (select coalesce(json_agg(json_build_object('id',i.id,'type',i.id_type,'country',i.country_code,'value',i.value) order by i.id_type),'[]'::json) from org_identifiers i where i.org_id=pr.partner_org_id),
    'roles', (select coalesce(json_agg(json_build_object('id',rr.id,'role_type',rr.role_type,'valid_from',rr.valid_from,'valid_to',rr.valid_to,'is_active',rr.is_active,'details',rr.details,
               'terms',(select coalesce(json_agg(json_build_object('id',t.id,'currency',t.currency,'incoterm',t.incoterm,'payment_terms',t.payment_terms,'valid_from',t.valid_from,'valid_to',t.valid_to) order by t.valid_from desc),'[]'::json) from role_terms t where t.role_id=rr.id)) order by rr.role_type),'[]'::json)
             from relationship_roles rr where rr.relationship_id=pr.id),
    'sites', (select coalesce(json_agg(json_build_object('id',s.id,'name',s.name,'site_type',s.site_type,'city',(select name from cities where id=s.city_id),'country_code',s.country_code,'address',s.address,'is_hq',s.is_hq,'is_active',s.is_active) order by s.is_hq desc, s.name),'[]'::json) from sites s where s.org_id=pr.partner_org_id),
    'contacts', (select coalesce(json_agg(json_build_object('id',c.id,'full_name',c.full_name,'department',c.department,'job_title',c.job_title,'is_main',c.is_main,'site_id',c.site_id,'user_id',c.user_id,
               'phones',(select coalesce(json_agg(p.v),'[]'::json) from (select c.phone v union select c.mobile
                          union select cp.value from contact_points cp where cp.owner_type='contact' and cp.owner_id=c.id and cp.channel in ('phone','mobile','whatsapp')) p where btrim(p.v) <> ''),
               'emails',(select coalesce(json_agg(e.v),'[]'::json) from (select c.email v
                          union select cp.value from contact_points cp where cp.owner_type='contact' and cp.owner_id=c.id and cp.channel='email') e where btrim(e.v) <> '')) order by c.is_main desc, c.full_name),'[]'::json)
             from partner_contacts c where c.relationship_id=pr.id),
    'connection', (select to_json(tc) from tenant_connections tc where tc.relationship_id=pr.id),
    'can_edit', fn_has_perm('partners.edit') and (is_platform_admin() or pr.tenant_id=current_tenant_id()),
    'can_edit_org', fn_can_edit_org(pr.partner_org_id)
  ) into v;
  return v;
end $function$;

-- the new message of the screen; the job translates it into the other languages
insert into public.name_translations (en, kind, source) select v, 'ui', 'pending' from (values ('This city is not in the city list, so it was not saved')) t (v)
 where not exists (select 1 from public.name_translations t2 where lower(t2.en) = lower(v)) on conflict do nothing;

-- Changing a site and ending a role went through the views public.sites and public.relationship_roles. Their rows of other
-- organizations are hidden from a direct change on purpose, so for a Logistics Manager nothing was changed and the screen
-- said "Saved". These functions check the same rights as the table rules and then make the change.

-- The organization behind one relationship, for somebody who may edit that organization.
create function public.fn_pv2_editable_org(p_rel uuid) returns uuid
language plpgsql stable security definer set search_path to 'public' as $function$
declare v_org uuid;
begin
  select partner_org_id into v_org from partner_relationships
   where id = p_rel and (is_platform_admin() or (tenant_id = current_tenant_id() and fn_has_perm('partners.view')));
  if v_org is null then raise exception 'Not found'; end if;
  if not coalesce(fn_can_edit_org(v_org), false) or (v_org = current_tenant_id() and not fn_is_manager()) then
    raise exception 'Not allowed';
  end if;
  return v_org;
end $function$;

-- p: rel_id, id (empty = new site), name, site_type, country, city (its name), address, is_hq.
-- The city stays when neither its name nor the country was changed. Answers whether a typed city was found.
create function public.fn_pv2_save_site(p jsonb) returns json
language plpgsql security definer set search_path to 'public' as $function$
declare
  v_org uuid := fn_pv2_editable_org(nullif(p->>'rel_id', '')::uuid);
  v_id uuid := nullif(p->>'id', '')::uuid;
  v_name text := nullif(btrim(p->>'name'), '');
  v_cnt text := upper(nullif(btrim(p->>'country'), ''));
  v_city text := nullif(btrim(p->>'city'), '');
  v_city_id uuid;
  v_found boolean := true;
  old sites;
begin
  if v_name is null then raise exception 'Name is required'; end if;
  if v_cnt is not null and not exists (select 1 from countries where code = v_cnt) then raise exception 'Unknown country %', v_cnt; end if;
  if v_id is not null then
    select * into old from sites where id = v_id and org_id = v_org;
    if old.id is null then raise exception 'Not found'; end if;
  end if;
  if v_city is not null then
    select id into v_city_id from cities where country_code = v_cnt and lower(name) = lower(v_city);
    v_found := v_city_id is not null;
    -- an unknown city changes nothing, except that the old city does not belong to another country
    if not v_found and old.country_code is not distinct from v_cnt then v_city_id := old.city_id; end if;
  end if;
  if v_id is null then
    v_id := gen_random_uuid();
    insert into sites (id, org_id, name, site_type, country_code, city_id, address, is_hq)
    values (v_id, v_org, v_name, nullif(p->>'site_type', ''), v_cnt, v_city_id, nullif(p->>'address', ''), coalesce((p->>'is_hq')::boolean, false));
  else
    update sites set name = v_name, site_type = nullif(p->>'site_type', ''), country_code = v_cnt, city_id = v_city_id,
      address = nullif(p->>'address', ''), is_hq = coalesce((p->>'is_hq')::boolean, false) where id = v_id;
  end if;
  return json_build_object('id', v_id, 'city_found', v_found);
end $function$;

-- Ends one role of an external organization on the given day (the person's own date). History is kept.
create function public.fn_pv2_end_role(p_role uuid, p_day date) returns void
language plpgsql security definer set search_path to 'public' as $function$
declare r record;
begin
  select rr.role_type, rr.tenant_id, t.portal_only into r from relationship_roles rr left join core.org_role_type t on t.code = rr.role_type where rr.id = p_role;
  if r.role_type is null or not (is_platform_admin() or r.tenant_id = current_tenant_id()) then raise exception 'Not found'; end if;
  if not is_platform_admin() and (coalesce(r.portal_only, false) or not fn_has_perm('partners.edit')) then raise exception 'Not allowed'; end if;
  update relationship_roles set valid_to = p_day, is_active = false where id = p_role;
end $function$;

grant execute on function public.fn_pv2_save_site(jsonb), public.fn_pv2_end_role(uuid, date) to authenticated;
