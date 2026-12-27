-- A vendor or customer is either foreign or local (docs/adr/0052): FIN and FOU are for the foreign ones, LIN and LOU for the local ones.
-- The country says it. The Logistics team can correct it, for example for an organization in a free or economic zone of the same country.
alter table core.organization_partners add column if not exists is_foreign boolean;
comment on column core.organization_partners.is_foreign is 'Foreign (FIN, FOU) or local (LIN, LOU), when it differs from what the countries say; empty: another country is foreign, the same country local';

-- empty when a country is not known: then nothing is refused
create or replace function ops.fn_foreign(p_tenant uuid, p_party uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select coalesce((select c.is_foreign from core.organization_partners c where c.organization_uid = t.org_uid and c.partner_uid = p.org_uid and c.is_foreign is not null limit 1), p.country_code <> t.country_code)
  from core.organizations t, core.organizations p where t.organization_id = p_tenant and p.organization_id = p_party
$$;
revoke all on function ops.fn_foreign(uuid, uuid) from public, anon, authenticated;

create or replace function public.fn_party_foreign_save(p_rel uuid, p_foreign boolean) returns void language plpgsql security definer set search_path to '' as $$
declare v record;
begin
  select * into v from ops.fn_route_party(p_rel);
  if v.tenant is null then raise exception 'Not found'; end if;
  if not v.may then raise exception 'Only the Logistics team says whether an organization is foreign or local' using errcode = '42501'; end if;
  if p_foreign is null then raise exception 'Choose foreign or local' using errcode = 'BKORD'; end if;
  -- what the countries say already is not kept a second time
  update core.organization_partners c set is_foreign = nullif(p_foreign, (select p.country_code <> t.country_code from core.organizations t, core.organizations p where t.organization_id = v.tenant and p.organization_id = v.party)) where c.id = p_rel;
end $$;
revoke all on function public.fn_party_foreign_save(uuid, boolean) from public, anon;
grant execute on function public.fn_party_foreign_save(uuid, boolean) to authenticated;

do $do$ declare r record; v text; begin
  for r in select * from (values
    ('public.fn_shipment_start_choices()', '''lines'', z.lines)', '''lines'', z.lines, ''foreign'', ops.fn_foreign(v_t, z.party))'),
    ('public.fn_issued_choices()', '''lines'', z.lines)', '''lines'', z.lines, ''foreign'', ops.fn_foreign(z.tenant_id, public.current_tenant_id()))'),
    ('ops.fn_request_put(uuid,uuid,uuid,boolean,jsonb)', 'begin
', 'begin
  if ops.fn_foreign(p_tenant, p_party) <> (select m.code::text in (''FIN'', ''FOU'') from public.templates t join public.modules m on m.id = t.module_id where t.id = p_template) then
    if ops.fn_foreign(p_tenant, p_party) then raise exception ''This organization is foreign: its shipping requests are FIN or FOU'' using errcode = ''BKORD''; end if;
    raise exception ''This organization is local: its shipping requests are LIN or LOU'' using errcode = ''BKORD'';
  end if;
'),
    ('ops.fn_route_party(uuid)', 'k (n, code, role)
      where', 'k (n, code, role)
      where coalesce(ops.fn_foreign(r.tenant_id, r.partner_org_id) = (k.code in (''FIN'', ''FOU'')), true) and'),
    ('public.fn_party_routes(uuid)', '''kinds'', p.kinds,', '''kinds'', p.kinds, ''foreign'', ops.fn_foreign(p.tenant, p.party),')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    if length(v) - length(replace(v, r.was, '')) <> length(r.was) then raise exception '%: % was not found once', r.fn, r.was; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

select public.fn_app_change_note('Shipments', 'A vendor or customer is either foreign or local: FIN and FOU show only the foreign ones, LIN and LOU only the local ones. The country says it, and the Logistics team can correct it in External Organizations, for example for an organization in a free zone.');
