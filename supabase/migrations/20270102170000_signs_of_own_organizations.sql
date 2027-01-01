set local lock_timeout = '3s';
-- An organization that works with the app shows (MNL), (FZN) or (EZN) behind its name too (docs/adr/0118). It follows from its operating regime.

-- One line for each sign of a name. Organizations that share a name show only the signs that all of them have.
create or replace function public.fn_party_areas() returns table (name text, area text) language sql stable security definer set search_path to '' as $$
  with seen as (
    select t.org_uid, t.country_code, t.legal_name_en, t.legal_name_ar, t.trade_name_en, t.trade_name_ar, r.customs_side
    from core.organizations t left join core.operating_regime r on r.code = t.operating_regime
    where (select public.fn_has_work()) and ((select public.is_platform_admin()) or t.organization_id = (select public.current_tenant_id()) or t.organization_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])))),
  each_one as (
    select array[p.legal_name_en, p.legal_name_ar, p.trade_name_en, p.trade_name_ar, c.display_name, c.alias] as names, c.customs_area, p.country_code = t.country_code as here, p.country_code <> t.country_code as abroad,
      p.org_type is not distinct from 'LSP' or exists (select 1 from core.organization_partner_roles r where r.organization_uid = c.organization_uid and r.partner_uid = c.partner_uid
        and r.role_code in ('LSP', 'CRR', 'BRK', 'WHS', 'TRK', 'PTO') and r.is_active and (r.valid_to is null or r.valid_to >= (select public.fn_today()))) as logistics
    from core.organization_partners c join seen t on t.org_uid = c.organization_uid join core.organizations p on p.org_uid = c.partner_uid
    union all
    select array[t.legal_name_en, t.legal_name_ar, t.trade_name_en, t.trade_name_ar], case t.customs_side when 'MAINLAND' then 'DOMESTIC' else t.customs_side end, true, false, null
    from seen t where t.customs_side is not null and t.country_code = 'EG' and exists (select 1 from core.org_role x where x.org_uid = t.org_uid and x.role = 'PCL' and x.active)),
  named as (
    select n.name, count(distinct e.customs_area) as areas, min(e.customs_area) as area, bool_and(e.here) as here, bool_and(e.abroad) as abroad, bool_and(e.logistics) as logistics
    from each_one e cross join lateral (select distinct btrim(x) as name from unnest(e.names) x where length(btrim(x)) > 2) n
    group by n.name)
  select d.name, s.area from named d
    cross join lateral (values (1, case when d.logistics then 'LSP' end), (2, case when d.abroad then 'FOREIGN' when d.here and d.areas = 1 then d.area end)) s (place, area)
  where s.area is not null order by d.name, s.place
$$;
comment on function public.fn_party_areas() is 'The signs behind the names of organizations: LSP, FOREIGN, or the mainland, free zone or economic zone, for external organizations and for those that work with the app; screens write them';

select public.fn_app_change_note('Settings', 'An organization that works with the app shows (MNL), (FZN) or (EZN) behind its name on every page and on My MAP, like its external organizations. The sign follows from the operating regime in COMPANY PROFILE, and an organization without one shows none. Printed papers and downloaded files keep the registered name.');
