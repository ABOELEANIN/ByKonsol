-- Release 20 (programme V6.0). Three places of a customs declaration that are never mixed: the port of filing (POF, where customs takes the
-- declaration), the port of loading (POL) and the port of discharge (POD). An import needs POF and POD, an export POF and POL, goods that leave
-- again also need their original import. A draft may lack them; nothing is sent to customs without them.

-- 1. The places on the declaration ---------------------------------------------------------------------------------------------------------
alter table cst.declaration
  add column loading_place text references md.unl (unl_code) on update cascade,
  add column discharge_place text references md.unl (unl_code) on update cascade,
  add column filing_confirmed_by uuid,
  add column filing_confirmed_at timestamptz;
comment on column cst.declaration.customs_office is 'POF, the port of filing: the customs office where the declaration is filed. It may be inland and is never filled in from the other two places.';
comment on column cst.declaration.loading_place is 'POL, the port or place of loading of the goods of this declaration';
comment on column cst.declaration.discharge_place is 'POD, the port or place of discharge of the goods of this declaration';
comment on column cst.declaration.filing_confirmed_at is 'When a person confirmed that the declaration is filed at the same place where the goods are loaded or discharged';
create index ix_declaration_customs_office on cst.declaration (customs_office) where customs_office is not null;
create index ix_declaration_loading_place on cst.declaration (loading_place) where loading_place is not null;
create index ix_declaration_discharge_place on cst.declaration (discharge_place) where discharge_place is not null;

-- Every change of a place after the declaration went to customs
create table cst.declaration_place_change (
  id bigint generated always as identity primary key,
  declaration_id uuid not null references cst.declaration (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  place text not null check (place in ('POF', 'POL', 'POD')),
  old_code text,
  new_code text,
  reason text check (length(reason) <= 500),
  changed_by uuid default auth.uid(),
  changed_at timestamptz not null default now()
);
comment on table cst.declaration_place_change is '[Changed places of customs declarations|Customs|id|place,old_code,new_code] Earlier ports of filing, loading and discharge of a declaration that had already gone to customs, with the reason of the change.';
create index ix_declaration_place_change_declaration on cst.declaration_place_change (declaration_id);
create index ix_declaration_place_change_tenant on cst.declaration_place_change (tenant_id);

-- The imports whose goods leave the country again. Keeps the number and the places of the import as they were.
create table cst.declaration_original (
  export_id uuid not null references cst.declaration (id) on delete cascade,
  import_id uuid not null references cst.declaration (id),
  tenant_id uuid not null references core.organizations (organization_id),
  import_no text,
  import_filing text,
  import_discharge text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (export_id, import_id),
  check (export_id <> import_id)
);
comment on table cst.declaration_original is '[Original imports of goods that leave again|Customs|import_no|import_filing,import_discharge] The import declarations of goods that are exported again, with their number, port of filing and port of discharge as they were.';
create index ix_declaration_original_import on cst.declaration_original (import_id);
create index ix_declaration_original_tenant on cst.declaration_original (tenant_id);

-- What an organization knows about the places it uses: which it uses for what, and the office code customs gave them
create table cst.place_setting (
  tenant_id uuid not null references core.organizations (organization_id),
  place_code text not null references md.unl (unl_code) on update cascade,
  for_filing boolean not null default false,
  for_loading boolean not null default false,
  for_discharge boolean not null default false,
  own_code text check (length(own_code) <= 40),
  office_code text check (length(office_code) <= 40),
  note text check (length(note) <= 500),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (tenant_id, place_code),
  check (for_filing or for_loading or for_discharge)
);
comment on table cst.place_setting is '[Customs places of an organization|Customs|place_code|own_code,office_code] The places an organization uses for filing, loading or discharge. They stand first in the lists, with the own code and the code of the customs office.';
create index ix_place_setting_place on cst.place_setting (place_code);

create trigger trg_10_append_only before update on cst.declaration_place_change for each row execute function goods_services.guard_append_only();
do $$
declare t text;
begin
  foreach t in array array['declaration_place_change', 'declaration_original', 'place_setting'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;

-- 2. What a declaration still needs before it goes to customs --------------------------------------------------------------------------------
create function cst.fn_places_missing(d cst.declaration)
returns text[]
language sql stable security definer set search_path to ''
as $$
  select array_remove(array[
    case when d.customs_office is null then 'POF' end,
    case when d.customs_office is not null and d.filing_confirmed_at is null
      and d.customs_office = case d.direction when 'IMPORT' then d.discharge_place else d.loading_place end then 'POF_SAME' end,
    case when d.direction = 'IMPORT' and d.discharge_place is null then 'POD' end,
    case when d.direction = 'EXPORT' and d.loading_place is null then 'POL' end,
    case when d.regime = 'RE_EXPORT' and d.direction = 'EXPORT' and not exists (select 1 from cst.declaration_original o where o.export_id = d.id) then 'ORIGINAL' end], null)
$$;

create function cst.trg_places_before()
returns trigger
language plpgsql security definer set search_path to ''
as $$
declare v_missing text[]; v_open boolean := new.status in ('DRAFT', 'CANCELLED'); v_day date := coalesce(new.lodged_at, now())::date; u md.unl;
begin
  if tg_op = 'UPDATE' and old.customs_office is distinct from new.customs_office and old.filing_confirmed_at is not distinct from new.filing_confirmed_at then
    new.filing_confirmed_at := null; new.filing_confirmed_by := null;
  end if;
  if new.customs_office is not null and (tg_op = 'INSERT' or new.customs_office is distinct from old.customs_office or new.status <> old.status) then
    select * into u from md.unl x where x.unl_code = new.customs_office;
    if u.customs_office is false or (case new.direction when 'IMPORT' then u.import_filing else u.export_filing end) is false then
      raise exception 'No declaration of this kind can be filed at %', new.customs_office using errcode = '23514';
    end if;
    if not v_open and (u.valid_to < v_day::text or u.valid_from > v_day::text) then
      raise exception 'The customs office % was not open on %', new.customs_office, v_day using errcode = '23514';
    end if;
  end if;
  if v_open then return new; end if;
  if tg_op = 'INSERT' or new.status <> old.status or new.direction <> old.direction or new.regime <> old.regime then
    v_missing := cst.fn_places_missing(new);
    if 'POF' = any (v_missing) then raise exception 'Enter the port of filing (POF) before the declaration goes to customs' using errcode = '23514'; end if;
    if 'POD' = any (v_missing) then raise exception 'Enter the port of discharge (POD) before the import declaration goes to customs' using errcode = '23514'; end if;
    if 'POL' = any (v_missing) then raise exception 'Enter the port of loading (POL) before the export declaration goes to customs' using errcode = '23514'; end if;
    if 'POF_SAME' = any (v_missing) then raise exception 'Confirm that the declaration is really filed at %, where the goods are loaded or discharged', new.customs_office using errcode = '23514'; end if;
    if 'ORIGINAL' = any (v_missing) then raise exception 'Choose the import declaration of the goods that leave again' using errcode = '23514'; end if;
  elsif old.status not in ('DRAFT', 'CANCELLED') then
    if (old.customs_office is not null and new.customs_office is null) or (old.loading_place is not null and new.loading_place is null) or (old.discharge_place is not null and new.discharge_place is null) then
      raise exception 'The declaration is at customs. A place can be corrected, not taken out.' using errcode = '23514';
    end if;
    if nullif(trim(current_setting('cst.place_reason', true)), '') is null
      and ((old.customs_office is not null and new.customs_office <> old.customs_office) or (old.loading_place is not null and new.loading_place <> old.loading_place)
        or (old.discharge_place is not null and new.discharge_place <> old.discharge_place)) then
      raise exception 'Enter why the place is changed' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger trg_15_places before insert or update on cst.declaration for each row execute function cst.trg_places_before();

create function cst.trg_places_after()
returns trigger
language plpgsql security definer set search_path to ''
as $$
begin
  insert into cst.declaration_place_change (declaration_id, tenant_id, place, old_code, new_code, reason)
  select new.id, new.tenant_id, v.place, v.o, v.n, nullif(left(trim(current_setting('cst.place_reason', true)), 500), '')
    from (values ('POF', old.customs_office, new.customs_office), ('POL', old.loading_place, new.loading_place), ('POD', old.discharge_place, new.discharge_place)) v (place, o, n)
    where v.o is distinct from v.n;
  return null;
end $$;
create trigger trg_65_places after update of customs_office, loading_place, discharge_place on cst.declaration for each row
  when (old.status not in ('DRAFT', 'CANCELLED')) execute function cst.trg_places_after();

-- The imports behind an export of goods that leave again. A link stays once the export is at customs.
create function cst.fn_originals_set(p_export uuid, p_imports uuid[])
returns void
language plpgsql security definer set search_path to ''
as $$
declare d cst.declaration; v_n int;
begin
  select * into d from cst.declaration x where x.id = p_export and x.tenant_id = public.current_tenant_id();
  if d.id is null or not public.fn_has_work() then raise exception 'Declaration not found'; end if;
  if d.direction <> 'EXPORT' and cardinality(p_imports) > 0 then raise exception 'Only an export declaration has an original import'; end if;
  select count(*) into v_n from cst.declaration i where i.id = any (p_imports) and i.tenant_id = d.tenant_id and i.direction = 'IMPORT';
  if v_n <> (select count(distinct x) from unnest(p_imports) x) then raise exception 'Choose import declarations of your organization'; end if;
  if d.status not in ('DRAFT', 'CANCELLED') and exists (select 1 from cst.declaration_original o where o.export_id = d.id and o.import_id <> all (p_imports)) then
    raise exception 'The declaration is at customs. Its original import has to stay.';
  end if;
  delete from cst.declaration_original o where o.export_id = d.id and o.import_id <> all (p_imports);
  insert into cst.declaration_original (export_id, import_id, tenant_id, import_no, import_filing, import_discharge)
    select d.id, i.id, d.tenant_id, i.declaration_no, i.customs_office, i.discharge_place from cst.declaration i where i.id = any (p_imports)
    on conflict do nothing;
end $$;

-- Goods of a lot that are recorded as exported again tie the export to their import by themselves
create function cst.trg_return_original()
returns trigger
language plpgsql security definer set search_path to ''
as $$
begin
  insert into cst.declaration_original (export_id, import_id, tenant_id, import_no, import_filing, import_discharge)
    select l.declaration_id, i.id, new.tenant_id, i.declaration_no, i.customs_office, i.discharge_place
      from cst.declaration_line l, goods_services.custody_release r
      join goods_services.lot z on z.organization_uid = r.organization_uid and z.item_code = r.item_code and z.lot_no = r.lot_no
      join cst.declaration_line il on il.id = z.declaration_line_id join cst.declaration i on i.id = il.declaration_id
      where l.id = new.declaration_line_id and r.release_id = new.release_id
    on conflict do nothing;
  return null;
end $$;
create trigger trg_60_return_original after insert on cst.return_export for each row execute function cst.trg_return_original();

-- 3. The list of places for one purpose ------------------------------------------------------------------------------------------------------
create function public.fn_cst_places(p_role text, p_q text default '', p_mode text default null, p_limit int default 20)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); q text := trim(coalesce(p_q, '')); v_mode text := case upper(p_mode) when 'SEA' then 'Sea|waterway' when 'AIR' then 'Air' when 'LAND' then 'Road|Rail' end;
begin
  perform public.fn_need_module('CST');
  if p_role is null or p_role not in ('POF_IMPORT', 'POF_EXPORT', 'POL', 'POD') then raise exception 'Choose what the place is for'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) - 'ord' order by r.ord) from (
    select x.*, row_number() over (order by x.own desc, (x.code = upper(q)) desc, (x.confirmed is true) desc, (x.name ilike q || '%') desc, x.name) as ord from (
      select u.unl_code as code, u.unl_name as name, u.name_ar, u.cnt_code as country, u.cnt_name as country_name, u.sub_name as region, u.iata, u.transport_modes as modes,
        coalesce(s.office_code, u.customs_office_code) as office_code, s.own_code, u.customs_office_type as office_type,
        coalesce(case p_role when 'POL' then s.for_loading when 'POD' then s.for_discharge else s.for_filing end, false) as own,
        case p_role when 'POL' then u.loading when 'POD' then u.discharge when 'POF_IMPORT' then u.import_filing else u.export_filing end as confirmed
      from md.unl u left join cst.place_setting s on s.place_code = u.unl_code and s.tenant_id = v_t
      where coalesce(u.active, true) and (u.valid_to is null or u.valid_to >= current_date::text)
        and (v_mode is null or u.transport_modes is null or u.transport_modes ~* v_mode)
        and case when length(q) < 2 then s.place_code is not null
          else u.unl_code like upper(q) || '%' or u.unl_name ilike '%' || q || '%' or u.name_ar ilike '%' || q || '%' or u.cnt_name ilike q || '%' or u.sub_name ilike q || '%'
            or u.airports ilike '%' || q || '%' or u.iata = upper(q) or u.customs_office_code ilike q || '%' or s.office_code ilike q || '%' or s.own_code ilike q || '%' end) x
    -- a country whose customs offices are known offers those for filing; elsewhere every port, airport, dry port and border crossing stays possible
    where x.own or x.confirmed or x.confirmed is null and case when p_role in ('POL', 'POD') then x.modes is not null
      else exists (select 1 from md.unl o where o.unl_code = x.code and (o.customs_office or (not exists (select 1 from md.unl k where k.cnt_code = o.cnt_code and k.customs_office)
        and (o.seaport or o.airport or o.dryport or o.cross_border)))) end
    order by ord limit least(greatest(coalesce(p_limit, 20), 1), 50)) r), '[]');
end $$;
comment on function public.fn_cst_places(text, text, text, int) is 'Places for filing an import or export declaration, for loading or for discharge, searched by name, port code, code of the customs office, country, region and way of transport. The places of the organization come first.';

create function public.fn_cst_place_save(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_code text := upper(trim(p ->> 'place_code')); f boolean := coalesce((p ->> 'for_filing')::boolean, false);
  l boolean := coalesce((p ->> 'for_loading')::boolean, false); d boolean := coalesce((p ->> 'for_discharge')::boolean, false);
begin
  perform public.fn_need_module('CST');
  if v_t is null or not public.fn_is_manager() then raise exception 'Only a manager can choose the places of the organization' using errcode = '42501'; end if;
  if not exists (select 1 from md.unl u where u.unl_code = v_code) then raise exception 'This port code does not exist'; end if;
  if not (f or l or d) then
    delete from cst.place_setting s where s.tenant_id = v_t and s.place_code = v_code;
    return;
  end if;
  insert into cst.place_setting as s (tenant_id, place_code, for_filing, for_loading, for_discharge, own_code, office_code, note)
  values (v_t, v_code, f, l, d, nullif(trim(p ->> 'own_code'), ''), nullif(upper(trim(p ->> 'office_code')), ''), nullif(trim(p ->> 'note'), ''))
  on conflict (tenant_id, place_code) do update set for_filing = excluded.for_filing, for_loading = excluded.for_loading, for_discharge = excluded.for_discharge,
    own_code = excluded.own_code, office_code = excluded.office_code, note = excluded.note, updated_by = auth.uid(), updated_at = now();
end $$;

create function cst.fn_place_name(p_code text)
returns text
language sql stable security definer set search_path to ''
as $$ select u.unl_name from md.unl u where u.unl_code = p_code $$;

create function cst.fn_place_at(p_code text)
returns table (name text, lat double precision, lon double precision)
language sql stable security definer set search_path to ''
as $$ select u.unl_name, u.lat, u.lon from md.unl u where u.unl_code = p_code $$;

-- The places of the organization, the declarations that lack one, and those whose places differ from their shipment
create function public.fn_cst_places_home()
returns jsonb
language plpgsql stable set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('CST');
  return jsonb_build_object(
    'places', coalesce((select jsonb_agg(to_jsonb(s) - 'tenant_id' - 'updated_by' || jsonb_build_object('name', cst.fn_place_name(s.place_code)) order by s.place_code) from cst.place_setting s where s.tenant_id = v_t), '[]'),
    'open', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'declaration_no', d.declaration_no, 'decl_type', d.decl_type, 'status', d.status, 'missing', to_jsonb(d.missing)) order by d.created_at desc)
      from (select x.*, cst.fn_places_missing(x) as missing from cst.declaration x where x.tenant_id = v_t and x.status not in ('DRAFT', 'CANCELLED')) d where cardinality(d.missing) > 0), '[]'),
    'differs', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'declaration_no', d.declaration_no, 'decl_type', d.decl_type, 'shipment', s.reference, 'place', v.place, 'declared', v.a, 'shipped', v.b) order by d.created_at desc)
      from cst.declaration d join public.shipments s on s.id = d.shipment_id
      cross join lateral (values ('POL', d.loading_place, s.port_of_loading), ('POD', d.discharge_place, s.port_of_discharge)) v (place, a, b)
      where d.tenant_id = v_t and d.status <> 'CANCELLED' and v.a is not null and v.b is not null and v.a <> v.b), '[]'));
end $$;

-- 4. The declaration with its places ---------------------------------------------------------------------------------------------------------
create or replace view cst.v_declaration_list with (security_invoker = on) as
 SELECT d.id,
    d.tenant_id,
    d.shipment_id,
    s.reference AS shipment_ref,
    d.direction,
    d.regime,
    d.declaration_no,
    a.acid_no,
    a.status AS acid_status,
    a.valid_until AS acid_valid_until,
    d.customs_office,
    d.broker_org_uid,
    d.currency,
    d.channel,
    d.status,
    d.lodged_at,
    d.released_at,
    ( SELECT count(*) AS count
           FROM cst.declaration_line l
          WHERE (l.declaration_id = d.id)) AS lines,
    ( SELECT COALESCE(sum(l.customs_value), (0)::numeric) AS "coalesce"
           FROM cst.declaration_line l
          WHERE (l.declaration_id = d.id)) AS customs_value,
    ( SELECT COALESCE(sum(t.amount), (0)::numeric) AS "coalesce"
           FROM (cst.declaration_tax t
             JOIN cst.declaration_line l ON ((l.id = t.line_id)))
          WHERE ((l.declaration_id = d.id) AND (t.tax_type = 'DUTY'::text))) AS duty,
    ( SELECT COALESCE(sum(t.amount), (0)::numeric) AS "coalesce"
           FROM (cst.declaration_tax t
             JOIN cst.declaration_line l ON ((l.id = t.line_id)))
          WHERE (l.declaration_id = d.id)) AS taxes_total,
    d.decl_type,
    d.ucr_no,
    d.loading_place,
    d.discharge_place,
    cst.fn_place_name(d.customs_office) AS filing_name,
    cst.fn_place_name(d.loading_place) AS loading_name,
    cst.fn_place_name(d.discharge_place) AS discharge_name,
    cst.fn_places_missing(d.*) AS missing
   FROM ((cst.declaration d
     LEFT JOIN cst.acid a ON ((a.id = d.acid_id)))
     LEFT JOIN shipments s ON ((s.id = d.shipment_id)));

CREATE OR REPLACE FUNCTION public.fn_cst_declaration_get(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select to_jsonb(d) || jsonb_build_object(
    'acid_no', (select a.acid_no from cst.acid a where a.id = d.acid_id),
    'places', jsonb_build_object('filing', cst.fn_place_name(d.customs_office), 'loading', cst.fn_place_name(d.loading_place), 'discharge', cst.fn_place_name(d.discharge_place)),
    'missing', to_jsonb(cst.fn_places_missing(d)),
    'originals', coalesce((select jsonb_agg(jsonb_build_object('id', o.import_id, 'declaration_no', o.import_no, 'filing', o.import_filing, 'discharge', o.import_discharge) order by o.import_no) from cst.declaration_original o where o.export_id = d.id), '[]'::jsonb),
    'place_changes', coalesce((select jsonb_agg(jsonb_build_object('place', c.place, 'old', c.old_code, 'new', c.new_code, 'reason', c.reason, 'at', c.changed_at,
        'by', (select u.full_name from public.users u where u.id = c.changed_by)) order by c.id desc) from cst.declaration_place_change c where c.declaration_id = d.id), '[]'::jsonb),
    'lines', coalesce((select jsonb_agg(to_jsonb(l) || jsonb_build_object(
        'hs_desc', cst.fn_hs_desc(l.hs_code),
        'taxes', coalesce((select jsonb_agg(to_jsonb(t) order by t.tax_type) from cst.declaration_tax t where t.line_id = l.id), '[]'::jsonb),
        'invoice_links', coalesce((select jsonb_agg(jsonb_build_object('invoice_line_id', x.invoice_line_id, 'quantity', x.quantity, 'value', x.value,
              'invoice_no', v.invoice_no, 'line_no', v.line_no, 'description', v.description) order by v.invoice_no, v.line_no)
            from cst.declaration_line_invoice x join ops.v_invoice_line_pick v on v.id = x.invoice_line_id where x.declaration_line_id = l.id), '[]'::jsonb))
      order by l.line_no) from cst.declaration_line l where l.declaration_id = d.id), '[]'::jsonb))
  from cst.declaration d where d.id = p_id;
$function$;

CREATE OR REPLACE FUNCTION public.fn_cst_declaration_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_id uuid := nullif(p->>'id','')::uuid; l jsonb; k jsonb; i int := 0; v_co text;
        v_dir text := case upper(coalesce(p->>'decl_type', p->>'direction', 'ICD')) when 'ECD' then 'EXPORT' when 'EXPORT' then 'EXPORT' else 'IMPORT' end;
        v_acid uuid := nullif(p->>'acid_id','')::uuid; v_acid_no text := regexp_replace(coalesce(p->>'acid_no',''), '\s', '', 'g');
        v_line uuid; v_ucr text := nullif(upper(trim(coalesce(p->>'ucr_no',''))),'');
begin
  perform public.fn_need_module('CST');
  if not public.fn_module_on(v_t, 'CST') then
    raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.';
  end if;
  select org_uid into v_co from core.org_tenant_link where tenant_id = v_t limit 1;
  if v_dir = 'IMPORT' and v_acid is null and v_acid_no <> '' then
    if v_acid_no !~ '^[0-9]{19}$' then raise exception 'The ACID number has 19 digits'; end if;
    select id into v_acid from cst.acid where tenant_id = v_t and acid_no = v_acid_no;
    if v_acid is null then
      insert into cst.acid(tenant_id, shipment_id, acid_no, status) values (v_t, nullif(p->>'shipment_id','')::uuid, v_acid_no, 'APPROVED')
      returning id into v_acid;
    end if;
  end if;
  if v_dir = 'EXPORT' then v_acid := null; else v_ucr := null; end if;
  if coalesce(nullif(p->>'status',''),'DRAFT') not in ('DRAFT','CANCELLED') then
    if v_dir = 'IMPORT' and v_acid is null then raise exception 'Enter the ACID number before the ICD moves on from DRAFT'; end if;
    if v_dir = 'EXPORT' and v_ucr is null then raise exception 'Enter the UCR number before the ECD moves on from DRAFT'; end if;
  end if;
  if v_id is null then
    insert into cst.declaration(tenant_id, direction) values (v_t, v_dir) returning id into v_id;
  end if;
  -- places that the caller does not name stay as they are: an older upload does not empty them
  if p ? 'original_ids' then
    perform cst.fn_originals_set(v_id, array(select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(nullif(p -> 'original_ids', 'null'::jsonb), '[]'::jsonb)) e));
  end if;
  perform set_config('cst.place_reason', coalesce(p ->> 'place_reason', ''), true);
  update cst.declaration set
    shipment_id = nullif(p->>'shipment_id','')::uuid, acid_id = v_acid, ucr_no = v_ucr,
    direction = v_dir, regime = coalesce(nullif(p->>'regime',''), case v_dir when 'EXPORT' then 'EXPORT' else 'HOME_USE' end),
    declaration_no = nullif(trim(p->>'declaration_no'),''), customs_office = nullif(upper(p->>'customs_office'),''),
    loading_place = case when p ? 'loading_place' then nullif(upper(trim(p->>'loading_place')),'') else loading_place end,
    discharge_place = case when p ? 'discharge_place' then nullif(upper(trim(p->>'discharge_place')),'') else discharge_place end,
    filing_confirmed_at = case when p->>'filing_confirmed' = 'true' then case when customs_office is not distinct from nullif(upper(p->>'customs_office'),'') then coalesce(filing_confirmed_at, now()) else now() end
      when p ? 'filing_confirmed' then null else filing_confirmed_at end,
    filing_confirmed_by = case when p->>'filing_confirmed' = 'true' then auth.uid() when p ? 'filing_confirmed' then null else filing_confirmed_by end,
    currency = coalesce(nullif(upper(p->>'currency'),''),'USD'), fx_rate = nullif(p->>'fx_rate','')::numeric,
    channel = nullif(p->>'channel',''), status = coalesce(nullif(p->>'status',''),'DRAFT'),
    lodged_at = nullif(p->>'lodged_at','')::timestamptz, released_at = nullif(p->>'released_at','')::timestamptz,
    remark = nullif(p->>'remark','')
  where id = v_id;
  if not found then raise exception 'Declaration not found'; end if;
  perform set_config('cst.place_reason', '', true);
  if p ? 'lines' then
    -- a line keeps its id: customs custody, exports, paid duty and claims point to it
    begin
      delete from cst.declaration_line x where x.declaration_id = v_id
        and x.id not in (select (e->>'id')::uuid from jsonb_array_elements(p->'lines') e where coalesce(e->>'id','') <> '');
    exception when foreign_key_violation then
      raise exception 'A removed line is already in customs custody, in an export or in a claim. It has to stay in the declaration.';
    end;
    update cst.declaration_line x set line_no = -o.n
      from (select (e->>'id')::uuid as id, n from jsonb_array_elements(p->'lines') with ordinality q(e, n) where coalesce(e->>'id','') <> '') o
      where x.id = o.id and x.declaration_id = v_id and x.line_no <> o.n;
    for l in select * from jsonb_array_elements(p->'lines') loop
      i := i + 1;
      if coalesce(l->>'hs_code','') = '' then raise exception 'Line %: choose the HS code', i; end if;
      v_line := null;
      if coalesce(l->>'id','') <> '' then
        if exists (select 1 from cst.declaration_line x join goods_services.lot z on z.declaration_line_id = x.id
                   where x.id = (l->>'id')::uuid and x.declaration_id = v_id
                     and (x.item_code is distinct from nullif(l->>'item_code','') or x.quantity is distinct from round(nullif(l->>'quantity','')::numeric, 4)
                       or x.uom is distinct from nullif(upper(l->>'uom'),''))) then
          raise exception 'Line %: these goods are already in customs custody. Their code, quantity and unit cannot be changed.', i;
        end if;
        update cst.declaration_line set line_no = i, organization_uid = case when nullif(l->>'item_code','') is null then null else v_co end,
          item_code = nullif(l->>'item_code',''), description = nullif(l->>'description',''), hs_code = l->>'hs_code',
          origin_country = nullif(upper(l->>'origin_country'),''), quantity = nullif(l->>'quantity','')::numeric, uom = nullif(upper(l->>'uom'),''),
          gross_kg = nullif(l->>'gross_kg','')::numeric, net_kg = nullif(l->>'net_kg','')::numeric,
          customs_value = coalesce(nullif(l->>'customs_value','')::numeric, 0), preference = coalesce(nullif(l->>'preference',''),'NONE'),
          preference_ref = nullif(l->>'preference_ref','')
        where id = (l->>'id')::uuid and declaration_id = v_id returning id into v_line;
        delete from cst.declaration_line_invoice where declaration_line_id = v_line;
      end if;
      if v_line is null then
        insert into cst.declaration_line(declaration_id, tenant_id, line_no, organization_uid, item_code, description, hs_code, origin_country,
          quantity, uom, gross_kg, net_kg, customs_value, preference, preference_ref)
        values (v_id, v_t, i, case when nullif(l->>'item_code','') is null then null else v_co end, nullif(l->>'item_code',''),
          nullif(l->>'description',''), l->>'hs_code', nullif(upper(l->>'origin_country'),''),
          nullif(l->>'quantity','')::numeric, nullif(upper(l->>'uom'),''), nullif(l->>'gross_kg','')::numeric, nullif(l->>'net_kg','')::numeric,
          coalesce(nullif(l->>'customs_value','')::numeric, 0), coalesce(nullif(l->>'preference',''),'NONE'), nullif(l->>'preference_ref',''))
        returning id into v_line;
      end if;
      for k in select * from jsonb_array_elements(coalesce(l->'invoice_links','[]'::jsonb)) loop
        if not exists (select 1 from ops.v_invoice_line_pick v where v.id = (k->>'invoice_line_id')::uuid and v.tenant_id = v_t
                       and v.direction = case v_dir when 'EXPORT' then 'SALE' else 'PURCHASE' end) then
          raise exception 'Line %: an % links only to % invoice lines', i, case v_dir when 'EXPORT' then 'ECD' else 'ICD' end,
            case v_dir when 'EXPORT' then 'sales' else 'purchase' end;
        end if;
        insert into cst.declaration_line_invoice(declaration_line_id, invoice_line_id, tenant_id, quantity, value)
        values (v_line, (k->>'invoice_line_id')::uuid, v_t, nullif(k->>'quantity','')::numeric, nullif(k->>'value','')::numeric)
        on conflict do nothing;
      end loop;
    end loop;
  end if;
  perform cst.fn_estimate_taxes(v_id, coalesce(nullif(p->>'vat_pct','')::numeric, 14));
  return public.fn_cst_declaration_get(v_id);
end $function$;

-- 5. The journey of a shipment with the ports where the goods change ship. Its legs run from port to port.
CREATE OR REPLACE FUNCTION public.fn_shipment_journey(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('mode', l.mode, 'vessel', l.vessel_or_flight, 'voyage', l.voyage,
    'from', s.port_of_loading, 'to', s.port_of_discharge,
    'via', (select string_agg(x.from_code, ',' order by x.seq) from ops.leg x where x.shipment_id = s.id and x.seq > 1 and x.from_code is not null),
    'etd', d.planned_at, 'atd', d.actual_at, 'eta', a.planned_at, 'ata', a.actual_at)
  from public.shipments s
  left join ops.leg l on l.shipment_id = s.id and l.seq = 1
  left join ops.milestone d on d.shipment_id = s.id and d.event_code = 'DEPARTURE'
  left join ops.milestone a on a.shipment_id = s.id and a.event_code = 'ARRIVAL'
  where s.id = p_shipment
$function$;

CREATE OR REPLACE FUNCTION public.fn_shipment_journey_save(p_shipment uuid, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  ten uuid; old_from text; old_to text;
  v_mode text := nullif(upper(trim(p_data ->> 'mode')), '');
  v_ship text := nullif(left(trim(p_data ->> 'vessel'), 200), '');
  v_voy text := nullif(left(trim(p_data ->> 'voyage'), 200), '');
  v_from text := nullif(upper(trim(p_data ->> 'from')), '');
  v_to text := nullif(upper(trim(p_data ->> 'to')), '');
  v_via text[] := array_remove(regexp_split_to_array(upper(regexp_replace(coalesce(p_data ->> 'via', ''), '\s', '', 'g')), ','), ''); stops text[];
  etd timestamptz := nullif(p_data ->> 'etd', '')::timestamptz; atd timestamptz := nullif(p_data ->> 'atd', '')::timestamptz;
  eta timestamptz := nullif(p_data ->> 'eta', '')::timestamptz; ata timestamptz := nullif(p_data ->> 'ata', '')::timestamptz;
begin
  select s.tenant_id, s.port_of_loading, s.port_of_discharge into ten, old_from, old_to from public.shipments s where s.id = p_shipment;
  if ten is null then raise exception 'Shipment not found'; end if;
  if v_mode is not null and v_mode not in ('SEA', 'AIR', 'LAND') then raise exception 'Choose sea, air or land'; end if;
  if atd > now() + interval '1 day' or ata > now() + interval '1 day' then raise exception 'An actual date cannot be in the future'; end if;
  if ata is not null and atd is null and etd is null then raise exception 'Enter the departure before the arrival'; end if;
  if eta < etd or ata < coalesce(atd, etd) or (ata is null and eta < atd) then raise exception 'The arrival cannot be before the departure'; end if;
  if not p_data ? 'via' then
    v_via := coalesce((select array_agg(x.from_code order by x.seq) from ops.leg x where x.shipment_id = p_shipment and x.seq > 1 and x.from_code is not null), '{}');
  end if;
  if cardinality(v_via) > 8 then raise exception 'A journey has at most 8 ports in between'; end if;
  if cardinality(v_via) > 0 and (v_from is null or v_to is null) then raise exception 'Enter the ports of loading and discharge before the ports in between'; end if;
  stops := v_from || v_via || v_to;
  if exists (select 1 from generate_subscripts(stops, 1) i where stops[i] = stops[i + 1]) then raise exception 'Two ports of the journey that follow each other are the same'; end if;
  if exists (select 1 from unnest(v_via) c where cst.fn_place_name(c) is null) then raise exception 'This port code does not exist'; end if;
  if (v_from, v_to) is distinct from (old_from, old_to) then
    update public.shipments set port_of_loading = v_from, port_of_discharge = v_to where id = p_shipment;
    if not found then raise exception 'You cannot change this shipment'; end if;
  end if;
  insert into ops.leg (shipment_id, tenant_id, seq, mode, vessel_or_flight, voyage) values (p_shipment, ten, 1, v_mode, v_ship, v_voy)
  on conflict (shipment_id, seq) do update set mode = excluded.mode, vessel_or_flight = excluded.vessel_or_flight, voyage = excluded.voyage;
  update ops.leg x set from_code = case when x.seq < cardinality(stops) then stops[x.seq] end, to_code = case when x.seq < cardinality(stops) then stops[x.seq + 1] end
    where x.shipment_id = p_shipment;
  insert into ops.leg (shipment_id, tenant_id, seq, from_code, to_code)
    select p_shipment, ten, i, stops[i], stops[i + 1] from generate_series(2, cardinality(stops) - 1) i on conflict (shipment_id, seq) do nothing;
  insert into ops.milestone as x (shipment_id, tenant_id, event_code, planned_at, actual_at, source)
  values (p_shipment, ten, 'DEPARTURE', etd, atd, 'MANUAL'), (p_shipment, ten, 'ARRIVAL', eta, ata, 'MANUAL')
  on conflict (shipment_id, event_code) do update
    set planned_at = excluded.planned_at, actual_at = excluded.actual_at, source = excluded.source, updated_at = now()
    where (x.planned_at, x.actual_at) is distinct from (excluded.planned_at, excluded.actual_at);
  return public.fn_shipment_journey(p_shipment);
end $function$;

-- 6. The map shows the customs office where the declaration was filed
CREATE OR REPLACE FUNCTION ops.fn_map_shipments(p_tenants uuid[] DEFAULT NULL::uuid[])
 RETURNS SETOF map_shipments
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with s as (
    select s.id, s.tenant_id, s.reference, s.description, s.status::text as step_state, s.completed_at, s.created_at, s.updated_at,
      s.port_of_loading as o_code, s.port_of_discharge as d_code, s.incoterm, m.code::text as module_code,
      case when m.scope::text = 'LOCAL' then 'LOCAL' when m.direction::text = 'INBOUND' then 'IMPORT' else 'EXPORT' end as direction,
      m.direction::text as way, s.counterparty_id, s.consignee_id,
      l.mode as leg_mode, nullif(trim(l.vessel_or_flight), '') as vessel, nullif(trim(l.voyage), '') as voyage, l.carrier_name
    from public.shipments s
    join public.modules m on m.id = s.module_id
    left join ops.leg l on l.shipment_id = s.id and l.seq = 1
    where not s.is_test and s.parent_ship is null and s.status <> 'CANCELLED'
      and (p_tenants is null or s.tenant_id = any(p_tenants))
      and (s.status <> 'COMPLETED' or coalesce(s.completed_at, s.updated_at) > now() - interval '30 days')
    order by s.created_at desc limit 2000
  ), ms as (
    select x.shipment_id,
      max(x.planned_at) filter (where x.event_code = 'DEPARTURE') as etd, max(x.actual_at) filter (where x.event_code = 'DEPARTURE') as atd,
      max(x.planned_at) filter (where x.event_code = 'ARRIVAL') as eta, max(x.actual_at) filter (where x.event_code = 'ARRIVAL') as ata,
      max(x.actual_at) filter (where x.event_code = 'LOADED') as loaded, max(x.actual_at) filter (where x.event_code = 'CUSTOMS_DECLARED') as declared,
      max(x.actual_at) filter (where x.event_code = 'RELEASED') as released,
      max(x.actual_at) filter (where x.event_code in ('DELIVERED', 'RECEIVED', 'ARRIVED_SITE')) as delivered
    from ops.milestone x where x.shipment_id in (select s.id from s) group by x.shipment_id
  ), rf as (
    select r.shipment_id, max(r.ref_value) filter (where r.ref_type = 'ACID') as acid, max(r.ref_value) filter (where r.ref_type = 'BL') as bl,
      max(r.ref_value) filter (where r.ref_type = 'AWB') as awb
    from ops.shipment_reference r where r.shipment_id in (select s.id from s) and r.ref_type in ('ACID', 'BL', 'AWB') group by r.shipment_id
  ), a as (
    select s.*, ms.etd, ms.atd, ms.eta, ms.ata, ms.loaded, ms.declared, ms.released, ms.delivered, rf.acid, rf.bl, rf.awb,
      uo.lat as o_lat, uo.lon as o_lon, ud.lat as d_lat, ud.lon as d_lon,
      case when s.leg_mode ~* 'air|flight' then 'AIR' when s.leg_mode ~* 'road|truck|land|rail' then 'LAND' when s.leg_mode ~* 'sea|ocean|vessel|fcl|lcl' then 'SEA'
        when s.direction = 'LOCAL' then 'LAND'
        when (rf.awb is not null and rf.bl is null) or (uo.airport and not uo.seaport and ud.airport and not ud.seaport) then 'AIR' else 'SEA' end as mode,
      -- a planned departure that has passed counts as departed until somebody records the real one
      coalesce(ms.atd, case when ms.etd <= now() then ms.etd end) as gone
    from s left join ms on ms.shipment_id = s.id left join rf on rf.shipment_id = s.id
    left join md.unl uo on uo.unl_code = s.o_code left join md.unl ud on ud.unl_code = s.d_code
  ), b as (
    select a.*,
      case when a.step_state = 'COMPLETED' or a.delivered is not null or (a.direction = 'LOCAL' and a.ata is not null) then 'DELIVERED'
        when a.ata is not null and a.direction = 'IMPORT' and a.released is not null then 'CLEARED'
        when a.ata is not null and a.direction = 'IMPORT' and a.declared is not null then 'AT_CUSTOMS'
        when a.ata is not null then 'ARRIVED'
        when a.gone is not null then 'IN_TRANSIT'
        when a.loaded is not null then 'LOADING'
        when a.direction = 'EXPORT' and a.released is not null then 'LOADING'
        when a.direction = 'EXPORT' and a.declared is not null then 'EXPORT_CUSTOMS'
        else 'BOOKED' end as state
    from a
  )
  select b.id, b.tenant_id, b.id, b.acid, b.reference, b.direction, b.module_code, b.mode,
    case b.mode when 'AIR' then 'FLIGHT' when 'LAND' then 'TRUCK' else 'VESSEL' end,
    -- shipments of one organization on the same ship, voyage and dates share one carrier on the map
    'EST-' || case when b.vessel is null then b.id::text
      else md5(concat_ws('|', b.tenant_id, b.mode, lower(b.vessel), lower(b.voyage), b.o_code, b.d_code, b.etd, b.atd, b.eta, b.ata)) end,
    coalesce(b.vessel, b.reference), null::text, b.voyage, coalesce(b.bl, b.awb),
    (select array_agg(cu.container_no order by cu.container_no) from ops.consignment_unit cu where cu.shipment_id = b.id and cu.container_no is not null),
    b.o_code, b.d_code, 
    -- the port of filing of its declaration; never guessed from the ports of the ship
    (select k.customs_office from cst.declaration k where k.shipment_id = b.id and k.status <> 'CANCELLED' and k.direction = b.direction order by k.created_at desc limit 1),
    case b.way when 'INBOUND' then cp.legal_name_en else own.legal_name_en end,
    case b.way when 'INBOUND' then coalesce(cn.legal_name_en, own.legal_name_en) else coalesce(cn.legal_name_en, cp.legal_name_en) end,
    b.description, null::text, cg.packages, cg.gross_kg, cg.volume_m3, b.incoterm, null::numeric, null::text,
    b.state,
    case b.state when 'DELIVERED' then coalesce(b.delivered, b.completed_at, b.ata) when 'CLEARED' then b.released when 'AT_CUSTOMS' then b.declared
      when 'ARRIVED' then b.ata when 'IN_TRANSIT' then b.gone when 'LOADING' then coalesce(b.loaded, b.released)
      when 'EXPORT_CUSTOMS' then b.declared else b.created_at end,
    case when b.state in ('BOOKED', 'LOADING', 'EXPORT_CUSTOMS') then b.o_code when b.state <> 'IN_TRANSIT' then b.d_code end,
    case when b.state in ('BOOKED', 'LOADING', 'EXPORT_CUSTOMS') then b.o_lat when b.state <> 'IN_TRANSIT' then b.d_lat end::float8,
    case when b.state in ('BOOKED', 'LOADING', 'EXPORT_CUSTOMS') then b.o_lon when b.state <> 'IN_TRANSIT' then b.d_lon end::float8,
    coalesce(b.atd, b.etd), coalesce(b.ata, b.eta), false, null::jsonb, b.created_at, b.updated_at, null::jsonb
  from b
  left join core.organizations own on own.organization_id = b.tenant_id
  left join core.organizations cp on cp.organization_id = b.counterparty_id
  left join core.organizations cn on cn.organization_id = b.consignee_id
  left join ops.shipment_cargo cg on cg.shipment_id = b.id
$function$;

create function public.fn_shipment_places(p_shipment uuid)
returns jsonb
language plpgsql stable set search_path to ''
as $$
begin
  return coalesce((select jsonb_agg(jsonb_build_object('role', v.role, 'code', v.code, 'name', u.name, 'lat', u.lat, 'lon', u.lon, 'declaration_no', v.no) order by v.ord, v.code)
    from (select 'POL' as role, s.port_of_loading as code, null::text as no, 1 as ord from public.shipments s where s.id = p_shipment
      union select 'POD', s.port_of_discharge, null, 3 from public.shipments s where s.id = p_shipment
      union select 'VIA', x.from_code, null, 2 from ops.leg x where x.shipment_id = p_shipment and x.seq > 1
      union select 'POF', d.customs_office, d.declaration_no, 4 from cst.declaration d where d.shipment_id = p_shipment and d.status <> 'CANCELLED') v
    cross join lateral cst.fn_place_at(v.code) u where v.code is not null), '[]');
end $$;
comment on function public.fn_shipment_places(uuid) is 'The places of a shipment for a map: ports of loading, in between and of discharge, and the customs offices where its declarations are filed, each with its position.';

-- 7. A price of a contract may hold for a port of filing, of loading or of discharge ---------------------------------------------------------
alter table ops.contract_price add column port_role text not null default 'POD' check (port_role in ('POF', 'POL', 'POD'));
comment on column ops.contract_price.port_role is 'Which place the port of this price is: POF (clearance), POL (loading) or POD (discharge)';

CREATE OR REPLACE FUNCTION cst.fn_price_offers(p_tenant uuid, p_ref text)
 RETURNS TABLE(price_id uuid, charge_code text, contract text, basis text, price numeric, units numeric, amount numeric, currency text, running boolean, booked numeric, booked_stage text, charge_id bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with o as (select core.tenant_org(p_tenant) as org),
  g as (select min(z.received_on) as day, sum(z.invoice_value * z.fx_rate) as val, count(*) filter (where z.invoice_value is null) as no_val from goods_services.lot z, o where z.organization_uid = o.org and z.consignment_ref = p_ref),
  s as (select distinct d.shipment_id as id from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id, o where z.organization_uid = o.org and z.consignment_ref = p_ref and d.shipment_id is not null),
  packed as (select c.container_no as no, max(c.feet) as feet from goods_services.lot_container c join goods_services.lot z on z.organization_uid = c.organization_uid and z.item_code = c.item_code and z.lot_no = c.lot_no, o where z.organization_uid = o.org and z.consignment_ref = p_ref group by c.container_no),
  named as (select u.container_no as no, goods_services.fn_feet(u.size_type) as feet, f.arrived_on, u.left_on from s cross join lateral ops.fn_unit_days(s.id) f join ops.consignment_unit u on u.id = f.unit_id),
  -- the containers the goods were packed in, else the ones of the shipment
  box as (select k.no, k.feet, n.arrived_on, n.left_on from packed k left join named n on n.no = k.no union all select n.no, n.feet, n.arrived_on, n.left_on from named n where not exists (select 1 from packed)),
  m as (select x.b as basis, case when count(w.w) = count(*) then sum(w.w) end as n from (values ('KG', 'GROSS_WEIGHT'), ('M3', 'VOLUME')) x (b, how), o cross join lateral goods_services.fn_measure(o.org, array[p_ref], x.how) w group by x.b)
  select p.id, p.charge_code, concat_ws(' ', c.party_name, c.contract_no), p.basis, p.price, q.n, case when q.n = 0 then 0 else round(greatest(q.n * p.price, p.minimum), 2) end, case when p.basis = 'VALUE_PCT' then cst.fn_base_currency(o.org) else c.currency end,
    p.basis = 'CONTAINER_DAY' and exists (select 1 from box b where b.left_on is null), b.amount, b.stage, b.id
  from o cross join g join ops.contract_price p on p.tenant_id = p_tenant join ops.contract c on c.id = p.contract_id and g.day >= c.valid_from and (c.valid_to is null or g.day <= c.valid_to)
  cross join lateral (select case p.basis when 'CONSIGNMENT' then 1 when 'VALUE_PCT' then case when g.no_val = 0 then g.val / 100 end when 'KG' then (select m.n from m where m.basis = 'KG') when 'M3' then (select m.n from m where m.basis = 'M3')
    when 'TEU' then (select case when count(b.feet) = count(*) then sum(case b.feet when 20 then 1 else 2 end) end from box b)
    when 'CONTAINER' then (select case when count(*) > 0 and (p.feet is null or count(b.feet) = count(*)) then count(*) filter (where p.feet is null or b.feet = p.feet) end from box b)
    else (select case when count(*) > 0 and count(b.arrived_on) = count(*) and (p.feet is null or count(b.feet) = count(*)) then coalesce(sum(greatest(coalesce(b.left_on, current_date) - b.arrived_on - p.free_days, 0)) filter (where p.feet is null or b.feet = p.feet), 0) end from box b) end as n) q
  left join lateral (select h.amount, h.stage, h.id from goods_services.landed_charge h where h.organization_uid = o.org and h.consignment_ref = p_ref and h.source = 'PRICE:' || p.id and h.reverses_id is null
    and not exists (select 1 from goods_services.landed_charge r where r.organization_uid = h.organization_uid and r.reverses_id = h.id) order by h.id desc limit 1) b on true
  where p.port_code is null or exists (select 1 from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
    left join public.shipments t on t.id = d.shipment_id where z.organization_uid = o.org and z.consignment_ref = p_ref
      and p.port_code = case p.port_role when 'POF' then d.customs_office when 'POL' then coalesce(d.loading_place, t.port_of_loading) else coalesce(d.discharge_place, t.port_of_discharge) end)
$function$;

CREATE OR REPLACE FUNCTION public.fn_lcm_price_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_lcm_tenant(); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; k ops.contract; v_basis text := p ->> 'basis'; v_price numeric := nullif(p ->> 'price', '')::numeric; v_min numeric := nullif(p ->> 'minimum', '')::numeric; v_port text := nullif(upper(trim(p ->> 'port_code')), ''); v_role text := coalesce(nullif(p ->> 'port_role', ''), 'POD');
  v_free int := case when p ->> 'basis' = 'CONTAINER_DAY' then nullif(p ->> 'free_days', '')::int end; v_feet int := case when p ->> 'basis' in ('CONTAINER', 'CONTAINER_DAY') then goods_services.fn_feet(p ->> 'feet') end;
begin
  perform public.fn_need_module('LCM');
  select * into k from ops.contract c where c.id = nullif(p ->> 'contract_id', '')::uuid and (c.tenant_id = v_t or c.tenant_id is null);
  if k.id is null then raise exception 'Contract not found'; end if;
  if not exists (select 1 from goods_services.charge_type t where t.organization_uid = v_co and t.charge_code = p ->> 'charge_code' and t.behaviour = 'APPORTIONED') then raise exception 'Choose a kind of cost'; end if;
  if coalesce(v_basis, '') not in ('CONSIGNMENT', 'CONTAINER', 'TEU', 'KG', 'M3', 'VALUE_PCT', 'CONTAINER_DAY') then raise exception 'Choose what the price is for'; end if;
  if coalesce(v_price, 0) <= 0 or v_min <= 0 then raise exception 'Enter a price above 0'; end if;
  if v_basis = 'CONTAINER_DAY' and (v_free is null or v_free not between 0 and 365) then raise exception 'Free days must be between 0 and 365'; end if;
  if v_basis = 'VALUE_PCT' and v_min is not null and k.currency is distinct from cst.fn_base_currency(v_co) then raise exception 'A percentage has a lowest amount only when the contract is in the currency of your organization'; end if;
  if v_port is not null and not exists (select 1 from md.unl u where u.unl_code = v_port) then raise exception 'This port code does not exist'; end if;
  if v_role not in ('POF', 'POL', 'POD') then raise exception 'Choose what the place is for'; end if;
  if v_id is null then
    insert into ops.contract_price (tenant_id, contract_id, charge_code, basis, price, minimum, port_code, port_role, feet, free_days) values (v_t, k.id, p ->> 'charge_code', v_basis, v_price, v_min, v_port, v_role, v_feet, v_free) returning id into v_id;
  else
    update ops.contract_price set contract_id = k.id, charge_code = p ->> 'charge_code', basis = v_basis, price = v_price, minimum = v_min, port_code = v_port, port_role = v_role, feet = v_feet, free_days = v_free, updated_at = now() where id = v_id and tenant_id = v_t;
    if not found then raise exception 'Price not found'; end if;
  end if;
  return v_id;
end $function$;

-- 8. Numbers by place ------------------------------------------------------------------------------------------------------------------------
create function public.fn_cst_places_report(p_from date default null, p_to date default null, p_by text default 'POF')
returns jsonb
language plpgsql stable set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('CST');
  if p_by is null or p_by not in ('POF', 'POL', 'POD', 'REGIME', 'MODE', 'BROKER', 'CARRIER', 'PARTY') then raise exception 'Choose what the numbers are for'; end if;
  return coalesce((with d as (
      select x.id, x.shipment_id, x.direction, x.customs_office, coalesce(x.loading_place, s.port_of_loading) as pol, coalesce(x.discharge_place, s.port_of_discharge) as pod, x.regime, x.broker_org_uid,
        s.counterparty_id, case when x.currency = x.tax_currency then 1 else x.fx_rate end as rate, x.tax_currency, extract(epoch from (x.released_at - x.lodged_at)) / 86400 as clear_days,
        case when x.direction = 'IMPORT' then extract(epoch from (x.released_at - a.actual_at)) / 86400 end as dwell_days, g.mode, coalesce(g.carrier_name, g.vessel_or_flight) as carrier
      from cst.declaration x left join public.shipments s on s.id = x.shipment_id left join ops.leg g on g.shipment_id = s.id and g.seq = 1
      left join ops.milestone a on a.shipment_id = s.id and a.event_code = 'ARRIVAL'
      where x.tenant_id = v_t and x.status not in ('DRAFT', 'CANCELLED') and coalesce(x.lodged_at, x.created_at)::date between coalesce(p_from, '-infinity') and coalesce(p_to, 'infinity')
    ), k as (
      select d.*, case p_by when 'POF' then d.customs_office when 'POL' then d.pol when 'POD' then d.pod when 'REGIME' then d.regime when 'MODE' then d.mode when 'BROKER' then d.broker_org_uid
          when 'CARRIER' then d.carrier else d.counterparty_id::text end as key,
        (select sum(l.customs_value) from cst.declaration_line l where l.declaration_id = d.id) * d.rate as value,
        (select sum(t.amount) from cst.declaration_tax t join cst.declaration_line l on l.id = t.line_id where l.declaration_id = d.id and t.tax_type = 'DUTY') as duty,
        (select sum(t.amount) from cst.declaration_tax t join cst.declaration_line l on l.id = t.line_id where l.declaration_id = d.id and t.tax_type = 'VAT') as vat
      from d where p_by not in ('POL', 'POD') or d.direction = case p_by when 'POL' then 'EXPORT' else 'IMPORT' end
    ), r as (
      select k.key, k.tax_currency as currency, count(*) filter (where k.direction = 'IMPORT') as imports, count(*) filter (where k.direction = 'EXPORT') as exports,
        round(sum(k.value) filter (where k.direction = 'IMPORT'), 2) as import_value, round(sum(k.value) filter (where k.direction = 'EXPORT'), 2) as export_value, count(*) filter (where k.value is null) as no_rate,
        round(sum(k.duty), 2) as duty, round(sum(k.vat), 2) as vat, round(avg(k.clear_days), 1) as clear_days, round(avg(k.dwell_days), 1) as dwell_days,
        array_agg(distinct k.shipment_id) filter (where k.shipment_id is not null) as ships
      from k group by k.key, k.tax_currency)
    select jsonb_agg(to_jsonb(r) - 'ships' || jsonb_build_object(
        'name', case when p_by in ('POF', 'POL', 'POD') then cst.fn_place_name(r.key) when p_by = 'BROKER' then (select g.legal_name_en from core.organizations g where g.org_uid = r.key)
          when p_by = 'PARTY' then (select g.legal_name_en from core.organizations g where g.organization_id::text = r.key) end,
        'costs', coalesce((select jsonb_agg(jsonb_build_object('code', c.charge_code, 'currency', c.currency, 'amount', c.amount) order by c.charge_code, c.currency)
          from (select h.charge_code, h.currency, sum(h.amount) as amount from ops.charge h where h.shipment_id = any (r.ships) group by h.charge_code, h.currency) c), '[]'))
      order by r.imports + r.exports desc, r.key) from r), '[]');
end $$;
comment on function public.fn_cst_places_report(date, date, text) is 'Declarations, values, duty, VAT and days by port of filing, loading or discharge, or by regime, way of transport, broker, carrier and trading partner. Filing time belongs to the port of filing, the days after arrival to the port of discharge.';

revoke all on function cst.trg_places_before(), cst.trg_places_after(), cst.trg_return_original() from public, anon, authenticated;
do $$
declare f regprocedure;
begin
  foreach f in array array['cst.fn_places_missing(cst.declaration)', 'cst.fn_place_name(text)', 'cst.fn_place_at(text)', 'cst.fn_originals_set(uuid, uuid[])', 'public.fn_cst_places(text, text, text, int)',
    'public.fn_cst_place_save(jsonb)', 'public.fn_cst_places_home()', 'public.fn_shipment_places(uuid)', 'public.fn_cst_places_report(date, date, text)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

select public.fn_app_change_note('Customs', 'A customs declaration on /customs has three places now: port of filing (POF, the customs office that takes the declaration), port of loading (POL) and port of discharge (POD). An import needs POF and POD, an export POF and POL, a re-export also its original import, before it leaves DRAFT. Changing a place of a declaration that is at customs needs a reason and stays in its history. The new tab PLACES keeps the places an organization uses with their customs office codes, lists declarations that lack a place, and shows declarations whose ports differ from their shipment. The new tab BY PLACE counts values, duty, VAT and days by place, regime, broker, carrier and trading partner.');
select public.fn_app_change_note('Shipments', 'The JOURNEY card of a shipment keeps the ports in between (transshipment), and My MAP shows the customs office of the declaration instead of taking the port for it. A price of a contract on /customs/landed-cost can hold for the port of filing, loading or discharge.');
