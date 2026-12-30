-- An external organization of the own country is in the mainland, a free zone or an economic zone (docs/adr/0069).
-- Screens write it behind the name: (MNL), (FZN), (EZN). Nobody guesses it: empty means that nobody said it yet.
set local lock_timeout = '3s';
alter table core.organization_partners add column if not exists customs_area text constraint organization_partners_customs_area_check check (customs_area in ('DOMESTIC', 'FREE_ZONE', 'ECONOMIC_ZONE'));
comment on column core.organization_partners.customs_area is 'Where an organization of the own country is: DOMESTIC (mainland), FREE_ZONE or ECONOMIC_ZONE; empty: not known. Counts only while both organizations are in the same country';

create function public.fn_party_area(p_rel uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('may', v.may or public.fn_has_perm('partners.edit'), 'area', c.customs_area)
  from ops.fn_route_party(p_rel) v
    join core.organization_partners c on c.id = p_rel
    join core.organizations t on t.organization_id = v.tenant
    join core.organizations p on p.organization_id = v.party and p.country_code = t.country_code
$$;
comment on function public.fn_party_area(uuid) is 'Mainland, free zone or economic zone of an external organization of the same country, and whether the person may change it; nothing for one of another country';

create function public.fn_party_area_save(p_rel uuid, p_area text) returns void language plpgsql security definer set search_path to '' as $$
declare v jsonb := public.fn_party_area(p_rel);
begin
  if v is null then raise exception 'Not found'; end if;
  if not (v ->> 'may')::boolean then raise exception 'You can view external organizations but not change them' using errcode = '42501'; end if;
  if p_area is null or p_area not in ('DOMESTIC', 'FREE_ZONE', 'ECONOMIC_ZONE') then raise exception 'Choose mainland, free zone or economic zone' using errcode = 'BKORD'; end if;
  update core.organization_partners c set customs_area = p_area where c.id = p_rel and c.customs_area is distinct from p_area;
end $$;
comment on function public.fn_party_area_save(uuid, text) is 'Says whether an external organization of the same country is in the mainland, a free zone or an economic zone';

-- only for people who work in the organization. A name that means two different organizations is left out: a wrong sign is worse than none
create function public.fn_party_areas() returns table (name text, area text) language sql stable security definer set search_path to '' as $$
  select n.name, min(c.customs_area)
  from core.organization_partners c
    join core.organizations t on t.org_uid = c.organization_uid
    join core.organizations p on p.org_uid = c.partner_uid
    cross join lateral (select distinct btrim(x) as name from unnest(array[p.legal_name_en, p.legal_name_ar, p.trade_name_en, p.trade_name_ar, c.display_name, c.alias]) x where length(btrim(x)) > 2) n
  where (select public.fn_has_work()) and ((select public.is_platform_admin()) or t.organization_id = (select public.current_tenant_id()) or t.organization_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])))
  group by n.name
  having count(distinct c.customs_area) = 1 and bool_and(p.country_code = t.country_code)
  order by n.name
$$;
comment on function public.fn_party_areas() is 'The names of the external organizations of the own country with their mainland, free zone or economic zone: screens write it behind the name';

revoke all on function public.fn_party_area(uuid), public.fn_party_area_save(uuid, text), public.fn_party_areas() from public, anon;
grant execute on function public.fn_party_area(uuid), public.fn_party_area_save(uuid, text), public.fn_party_areas() to authenticated, service_role;

select public.fn_app_change_note('External Organizations', 'Every external organization of the own country shows where it is behind its name, on every page and on My MAP: (MNL) mainland, (FZN) free zone, (EZN) economic zone. It is chosen in the window of the organization, part MAINLAND OR ZONE. An organization of another country shows nothing, and one where nobody chose it yet shows nothing either. Printed papers and downloaded files keep the registered name.');
