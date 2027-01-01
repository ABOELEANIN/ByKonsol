set local lock_timeout = '3s';
-- Behind the name of an external organization also stands (LSP) for a logistics service provider and (FRG) for one of another country (docs/adr/0106).
-- A provider in the own country is asked for its mainland or zone again: it also works in free zones and economic zones, with one company and one tax ID for each.

create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %', p_fn; end if;
  execute replace(v, p_old, p_new);
end $$;

-- One line for each sign of a name. Organizations that share a name show only the signs that all of them have.
create or replace function public.fn_party_areas() returns table (name text, area text) language sql stable security definer set search_path to '' as $$
  with named as (
    select n.name, count(distinct c.customs_area) as areas, min(c.customs_area) as area, bool_and(p.country_code = t.country_code) as here, bool_and(p.country_code <> t.country_code) as abroad,
      bool_and(p.org_type is not distinct from 'LSP' or exists (select 1 from core.organization_partner_roles r where r.organization_uid = c.organization_uid and r.partner_uid = c.partner_uid
        and r.role_code in ('LSP', 'CRR', 'BRK', 'WHS', 'TRK', 'PTO') and r.is_active and (r.valid_to is null or r.valid_to >= (select public.fn_today())))) as logistics
    from core.organization_partners c
      join core.organizations t on t.org_uid = c.organization_uid
      join core.organizations p on p.org_uid = c.partner_uid
      cross join lateral (select distinct btrim(x) as name from unnest(array[p.legal_name_en, p.legal_name_ar, p.trade_name_en, p.trade_name_ar, c.display_name, c.alias]) x where length(btrim(x)) > 2) n
    where (select public.fn_has_work()) and ((select public.is_platform_admin()) or t.organization_id = (select public.current_tenant_id()) or t.organization_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])))
    group by n.name)
  select d.name, s.area from named d
    cross join lateral (values (1, case when d.logistics then 'LSP' end), (2, case when d.abroad then 'FOREIGN' when d.here and d.areas = 1 then d.area end)) s (place, area)
  where s.area is not null order by d.name, s.place
$$;

-- a provider says where it is, like a vendor or a customer
select pg_temp.patch('public.fn_pv2_save_partner', $a$(v_roles = '{}' or v_roles && array['VND', 'CUS'])$a$,
  $b$(v_roles = '{}' or v_type is not distinct from 'LSP' or v_roles && array['VND', 'CUS', 'LSP', 'CRR', 'BRK', 'WHS', 'TRK', 'PTO'])$b$);

-- the desk of a director asks the same and keeps it
select pg_temp.patch('public.fn_director_partner_add', $a$  foreach c in array p_companies loop
    if not$a$, $b$  if v_cnt = 'EG' and v_roles && array['VND', 'CUS', 'LSP', 'CRR', 'BRK', 'WHS', 'TRK', 'PTO'] then perform core.fn_area_given(p->>'area', p->>'zone'); end if;
  foreach c in array p_companies loop
    if not$b$);
select pg_temp.patch('public.fn_director_partner_add', $a$returning id into v_rel;$a$, $b$returning id into v_rel;
        perform core.fn_area_start(v_rel, v_cnt, p->>'area', p->>'zone');$b$);

-- another tax ID is another company, also when the name is the same
select pg_temp.patch('public.fn_request_stakeholder', $a$  if v_key is not null then
$a$, $b$  if v_key is not null and not v_temp and public.fn_partner_find(p_tax_id, null, p_country, v_company) is null and exists (select 1 from core.partner_code_link l join core.organizations o on o.org_uid = l.partner_uid
      where l.organization_uid = core.tenant_org(v_company) and l.internal_code = v_key and exists (select 1 from core.org_identifiers i where i.org_uid = o.org_uid and i.id_scheme = 'TAX')) then
    v_key := null;
  end if;
  if v_key is not null then
$b$);
-- a department that adds vendors only does not make a vendor of a logistics service provider
select pg_temp.patch('public.fn_request_stakeholder', $a$if array_length(v_allowed, 1) = 1 then$a$, $b$if array_length(v_allowed, 1) = 1 and v_cat::text not in ('FREIGHT_2PL', 'FREIGHT_3PL', 'BROKER') then$b$);

select public.fn_app_change_note('External Organizations', 'Every external organization shows more behind its name: (FRG) when it is in another country, and (LSP) when it is a logistics service provider. Both signs stand there when both fit. A logistics service provider in Egypt is asked on creation whether it is on the mainland, in a free zone or in an economic zone. A provider with companies in several areas has one external organization for each tax ID.');
