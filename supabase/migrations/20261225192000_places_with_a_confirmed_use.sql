-- Release 28, part C (programme V7.0, section 26). A place counts for a declaration at customs only when its use is confirmed: by the list of places,
-- or by the organization with the paper that proves it. Not known, closed or not yet open is not a yes. Drafts stay free.
alter table cst.place_setting add column proof_ref text check (length(proof_ref) <= 200), add column proof_on date, add column proof_by uuid;
alter table cst.place_setting add constraint place_setting_proof_check check ((proof_ref is null) = (proof_on is null));
comment on column cst.place_setting.proof_ref is 'The paper that proves that the place may be used for this: a decision of customs, a licence or a letter. Without it a place that the list of places does not confirm is refused.';

-- Null when the place may be used; otherwise why not
create function cst.fn_place_refused(p_tenant uuid, p_code text, p_role text, p_day date) returns text language sql stable security definer set search_path = '' as $$
  select case
      when u.unl_code is null then 'UNKNOWN'
      when u.active is false then 'CLOSED'
      when u.valid_to < p_day::text or u.valid_from > p_day::text then 'NOT_OPEN'
      when a.may is false or p_role like 'POF%' and u.customs_office is false then 'NO'
      when a.may then null
      when s.proof_ref is not null and case p_role when 'POL' then s.for_loading when 'POD' then s.for_discharge else s.for_filing end then null
      else 'NOT_CONFIRMED' end
  from (select 1) x left join md.unl u on u.unl_code = p_code left join cst.place_setting s on s.tenant_id = p_tenant and s.place_code = p_code
  cross join lateral (select case p_role when 'POL' then u.loading when 'POD' then u.discharge when 'POF_IMPORT' then u.import_filing when 'POF_EXPORT' then u.export_filing end as may) a
$$;

CREATE OR REPLACE FUNCTION cst.trg_places_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_missing text[]; v_open boolean := new.status in ('DRAFT', 'CANCELLED'); v_day date := coalesce(new.lodged_at, now())::date; u md.unl; z record;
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
  -- also when a place, the day, the direction or the regime is corrected later; a step of the declaration itself asks again
  if tg_op = 'INSERT' or (new.status, new.direction, new.regime, new.customs_office, new.loading_place, new.discharge_place, new.lodged_at) is distinct from (old.status, old.direction, old.regime, old.customs_office, old.loading_place, old.discharge_place, old.lodged_at) then
    for z in select v.code, v.role, cst.fn_place_refused(new.tenant_id, v.code, v.role, v_day) as why from (values (new.customs_office, 'POF_' || new.direction, true), (new.loading_place, 'POL', new.direction = 'EXPORT'), (new.discharge_place, 'POD', new.direction = 'IMPORT')) v (code, role, needed) where v.code is not null and v.needed loop
      if z.why in ('UNKNOWN', 'CLOSED') then raise exception 'The place % is not in use any more', z.code using errcode = '23514';
      elsif z.why = 'NOT_OPEN' then raise exception 'The place % was not open on %', z.code, v_day using errcode = '23514';
      elsif z.why = 'NO' then raise exception 'The place % cannot be used for this', z.code using errcode = '23514';
      elsif z.why is not null and z.role like 'POF%' then raise exception 'Nobody has confirmed that declarations of this kind are filed at %. A manager adds the paper that proves it on the page CUSTOMS, tab PLACES.', z.code using errcode = '23514';
      elsif z.why is not null then raise exception 'Nobody has confirmed that goods are loaded or discharged at %. A manager adds the paper that proves it on the page CUSTOMS, tab PLACES.', z.code using errcode = '23514'; end if;
    end loop;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cst_places(p_role text, p_q text DEFAULT ''::text, p_mode text DEFAULT NULL::text, p_limit integer DEFAULT 20)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); q text := trim(coalesce(p_q, '')); v_mode text := case upper(p_mode) when 'SEA' then 'Sea|waterway' when 'AIR' then 'Air' when 'LAND' then 'Road|Rail' end;
begin
  perform public.fn_need_module('CST');
  if p_role is null or p_role not in ('POF_IMPORT', 'POF_EXPORT', 'POL', 'POD') then raise exception 'Choose what the place is for'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) - 'ord' - 'listed' - 'proven' order by r.ord) from (
    select x.*, coalesce(x.listed, x.proven) as confirmed, row_number() over (order by x.own desc, (x.code = upper(q)) desc, (coalesce(x.listed, x.proven) is true) desc, (x.name ilike q || '%') desc, x.name) as ord from (
      select u.unl_code as code, u.unl_name as name, u.name_ar, u.cnt_code as country, u.cnt_name as country_name, u.sub_name as region, u.iata, u.transport_modes as modes,
        coalesce(s.office_code, u.customs_office_code) as office_code, s.own_code, u.customs_office_type as office_type,
        coalesce(case p_role when 'POL' then s.for_loading when 'POD' then s.for_discharge else s.for_filing end, false) as own,
        case p_role when 'POL' then u.loading when 'POD' then u.discharge when 'POF_IMPORT' then u.import_filing else u.export_filing end as listed,
        nullif(s.proof_ref is not null and case p_role when 'POL' then s.for_loading when 'POD' then s.for_discharge else s.for_filing end, false) as proven
      from md.unl u left join cst.place_setting s on s.place_code = u.unl_code and s.tenant_id = v_t
      where coalesce(u.active, true) and (u.valid_to is null or u.valid_to >= current_date::text)
        and (v_mode is null or u.transport_modes is null or u.transport_modes ~* v_mode)
        and case when length(q) < 2 then s.place_code is not null
          else u.unl_code like upper(q) || '%' or u.unl_name ilike '%' || q || '%' or u.name_ar ilike '%' || q || '%' or u.cnt_name ilike q || '%' or u.sub_name ilike q || '%'
            or u.airports ilike '%' || q || '%' or u.iata = upper(q) or u.customs_office_code ilike q || '%' or s.office_code ilike q || '%' or s.own_code ilike q || '%' end) x
    -- a country whose customs offices are known offers those for filing; elsewhere every port, airport, dry port and border crossing stays possible
    where x.own and x.listed is not false or x.listed or x.listed is null and case when p_role in ('POL', 'POD') then x.modes is not null
      else exists (select 1 from md.unl o where o.unl_code = x.code and (o.customs_office or (not exists (select 1 from md.unl k where k.cnt_code = o.cnt_code and k.customs_office)
        and (o.seaport or o.airport or o.dryport or o.cross_border)))) end
    order by ord limit least(greatest(coalesce(p_limit, 20), 1), 50)) r), '[]');
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cst_place_save(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_code text := upper(trim(p ->> 'place_code')); f boolean := coalesce((p ->> 'for_filing')::boolean, false);
  l boolean := coalesce((p ->> 'for_loading')::boolean, false); d boolean := coalesce((p ->> 'for_discharge')::boolean, false); v_proof text := left(nullif(trim(p ->> 'proof_ref'), ''), 200); v_day date := nullif(p ->> 'proof_on', '')::date;
begin
  perform public.fn_need_module('CST');
  if v_t is null or not public.fn_is_manager() then raise exception 'Only a manager can choose the places of the organization' using errcode = '42501'; end if;
  if not exists (select 1 from md.unl u where u.unl_code = v_code) then raise exception 'This port code does not exist'; end if;
  if not (f or l or d) then
    delete from cst.place_setting s where s.tenant_id = v_t and s.place_code = v_code;
    return;
  end if;
  if v_proof is not null and v_day is null then raise exception 'Enter the day of the paper'; end if;
  if v_day > current_date then raise exception 'The day of the paper lies in the future'; end if;
  if v_proof is null then v_day := null; end if;
  insert into cst.place_setting as s (tenant_id, place_code, for_filing, for_loading, for_discharge, own_code, office_code, note, proof_ref, proof_on, proof_by)
  values (v_t, v_code, f, l, d, nullif(trim(p ->> 'own_code'), ''), nullif(upper(trim(p ->> 'office_code')), ''), nullif(trim(p ->> 'note'), ''), v_proof, v_day, case when v_proof is not null then auth.uid() end)
  on conflict (tenant_id, place_code) do update set for_filing = excluded.for_filing, for_loading = excluded.for_loading, for_discharge = excluded.for_discharge,
    own_code = excluded.own_code, office_code = excluded.office_code, note = excluded.note, proof_ref = excluded.proof_ref, proof_on = excluded.proof_on, proof_by = excluded.proof_by, updated_by = auth.uid(), updated_at = now();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cst_places_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('CST');
  return jsonb_build_object(
    'places', coalesce((select jsonb_agg(to_jsonb(s) - 'tenant_id' - 'updated_by' || jsonb_build_object('name', cst.fn_place_name(s.place_code), 'proof_by', (select u.full_name from public.users u where u.id = s.proof_by),
        -- for which of its uses nobody has confirmed the place
        'unconfirmed', (select coalesce(jsonb_agg(x.role), '[]') from (values ('POF_IMPORT', s.for_filing), ('POF_EXPORT', s.for_filing), ('POL', s.for_loading), ('POD', s.for_discharge)) x (role, used) where x.used and cst.fn_place_refused(v_t, s.place_code, x.role, current_date) is not null)) order by s.place_code) from cst.place_setting s where s.tenant_id = v_t), '[]'),
    'open', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'declaration_no', d.declaration_no, 'decl_type', d.decl_type, 'status', d.status, 'missing', to_jsonb(d.missing)) order by d.created_at desc)
      from (select x.*, cst.fn_places_missing(x) as missing from cst.declaration x where x.tenant_id = v_t and x.status not in ('DRAFT', 'CANCELLED')) d where cardinality(d.missing) > 0), '[]'),
    -- declarations at customs whose place nobody confirmed for its use on their day
    'refused', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'declaration_no', d.declaration_no, 'decl_type', d.decl_type, 'status', d.status, 'place', v.place, 'code', v.code, 'why', w.why) order by d.created_at desc)
      from cst.declaration d cross join lateral (values ('POF', 'POF_' || d.direction, d.customs_office, true), ('POL', 'POL', d.loading_place, d.direction = 'EXPORT'), ('POD', 'POD', d.discharge_place, d.direction = 'IMPORT')) v (place, role, code, needed)
      cross join lateral (select cst.fn_place_refused(d.tenant_id, v.code, v.role, coalesce(d.lodged_at, d.created_at)::date) as why) w where d.tenant_id = v_t and d.status not in ('DRAFT', 'CANCELLED') and v.needed and v.code is not null and w.why is not null), '[]'),
    'differs', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'declaration_no', d.declaration_no, 'decl_type', d.decl_type, 'shipment', s.reference, 'place', v.place, 'declared', v.a, 'shipped', v.b) order by d.created_at desc)
      from cst.declaration d join public.shipments s on s.id = d.shipment_id
      cross join lateral (values ('POL', d.loading_place, s.port_of_loading), ('POD', d.discharge_place, s.port_of_discharge)) v (place, a, b)
      where d.tenant_id = v_t and d.status <> 'CANCELLED' and v.a is not null and v.b is not null and v.a <> v.b), '[]'));
end $function$;
