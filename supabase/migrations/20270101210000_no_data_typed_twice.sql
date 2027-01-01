set local lock_timeout = '3s';
-- No data is typed twice: the approved customs profile of an item, the HS code that customs accepted beside the one of the company, a declaration that keeps what was
-- submitted, a draft that follows its shipment, the shipment on its customs file, and the versions of a paper (docs/adr/0098).

-- changes a part of a function that exists; stops when the part is not there any more
create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %', p_fn; end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. The approved customs profile of an item -------------------------------------------------------------------------------------

create table cst.item_profile (
  id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), item_code text not null check (length(item_code) between 1 and 100),
  hs_code text not null, origin_country text, manufacturer text check (length(manufacturer) between 1 and 200), purpose text references cst.import_purpose (code), authorities text[] not null default '{}',
  valid_until date, note text check (length(note) between 1 and 1000), line_id uuid references cst.declaration_line (id) on delete set null,
  approved_by uuid not null default auth.uid(), approved_at timestamptz not null default now(), ended_at timestamptz, ended_by uuid);
create unique index item_profile_one on cst.item_profile (tenant_id, item_code) where ended_at is null;
create index item_profile_line on cst.item_profile (line_id);
comment on table cst.item_profile is '[Customs profiles of items|Customs|item_code|hs_code,origin_country,manufacturer,purpose,valid_until] The HS code, origin, purpose and authorities of an item as they were approved once. They fill every new declaration.';
comment on column cst.item_profile.authorities is 'Authorities to ask before these goods move (cst.permit_authority)';
comment on column cst.item_profile.line_id is 'The line of a declaration it was made from';
comment on column cst.item_profile.ended_at is 'A newer profile took its place';

-- 2. The HS code that customs accepted, beside the one of the company ---------------------------------------------------------------

create table cst.hs_accepted (
  line_id uuid primary key references cst.declaration_line (id) on delete cascade, tenant_id uuid not null references core.organizations (organization_id), hs_code text not null, accepted_on date not null,
  reference text check (length(reference) between 1 and 200), note text check (length(note) between 1 and 1000), entered_by uuid not null default auth.uid(), entered_at timestamptz not null default now(),
  decision text check (decision in ('OPEN_DISPUTE', 'NO_DISPUTE')), decided_why text check (length(decided_why) between 1 and 1000), decided_by uuid, decided_at timestamptz, dispute_id uuid references cst.dispute (id) on delete set null,
  check ((decision is null) = (decided_why is null)));
create index hs_accepted_tenant on cst.hs_accepted (tenant_id);
create index hs_accepted_dispute on cst.hs_accepted (dispute_id);
comment on table cst.hs_accepted is '[HS codes accepted by customs|Customs|line_id|hs_code,accepted_on,reference,decision,decided_why] The HS code customs accepted for one line of one import declaration. It never changes the code of the item or of another declaration.';

-- what the shipment said when the draft took it over, and what changed later
create table cst.declaration_taken (
  of_id uuid primary key, declaration_id uuid not null references cst.declaration (id) on delete cascade, line_id uuid references cst.declaration_line (id) on delete cascade, tenant_id uuid not null references core.organizations (organization_id),
  said jsonb not null, updated_at timestamptz not null default now());
create index declaration_taken_declaration on cst.declaration_taken (declaration_id);
create index declaration_taken_line on cst.declaration_taken (line_id);
create index declaration_taken_tenant on cst.declaration_taken (tenant_id);
comment on table cst.declaration_taken is '[Data taken over by declarations|Customs|of_id|said,updated_at] What the shipment said when a declaration, or a line of it, took it over. Written by the app only.';
comment on column cst.declaration_taken.of_id is 'The declaration, or the line of it';
create table cst.declaration_news (
  id bigint generated always as identity primary key, declaration_id uuid not null references cst.declaration (id) on delete cascade, line_no smallint, tenant_id uuid not null references core.organizations (organization_id),
  field text not null check (field in ('HS_CODE', 'QUANTITY_OF', 'PRICE_OF', 'LOADING_PORT', 'DISCHARGE_PORT', 'ACID_NUMBER', 'UCRD_NUMBER')), before text, after text, followed boolean not null, at timestamptz not null default now(), by_user uuid default auth.uid());
create index declaration_news_declaration on cst.declaration_news (declaration_id, id);
create index declaration_news_tenant on cst.declaration_news (tenant_id);
comment on table cst.declaration_news is '[Changes after a declaration|Customs|id|field,before,after,followed,at] What Logistics changed after a declaration took it over: a draft followed, or the declaration stayed and Customs was told. Written by the app only.';

do $$ declare t text; begin
  foreach t in array array['item_profile', 'hs_accepted', 'declaration_taken', 'declaration_news'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) and (select public.fn_has_work()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(('cst.' || t)::regclass);
  end loop;
end $$;
select ops.fn_text_fields_add(array['cst.item_profile|tenant_id|manufacturer,note', 'cst.hs_accepted|tenant_id|note,decided_why']);

-- the profile that counts on a day
create function cst.fn_item_profile(p_tenant uuid, p_item text) returns cst.item_profile language sql stable set search_path to '' as $$
  select x from cst.item_profile x where x.tenant_id = p_tenant and x.item_code = p_item and x.ended_at is null and coalesce(x.valid_until, 'infinity') >= public.fn_today()
$$;

create function public.fn_item_customs(p_item text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); g goods_services.goods_services; v_all jsonb;
begin
  if not ops.fn_may('SHIPMENTS|DUTY', 'SEE') or not public.fn_module_on(v_t, 'CST') or public.fn_my_module_off('CST') then return null; end if;
  select * into g from goods_services.goods_services x where x.organization_uid = core.tenant_org(v_t) and x.item_code = p_item;
  if g.item_code is null or g.is_service then return null; end if;
  select jsonb_agg(jsonb_build_object('hs', x.hs_code, 'origin', x.origin_country, 'manufacturer', x.manufacturer, 'purpose', x.purpose, 'authorities', x.authorities, 'until', x.valid_until, 'note', x.note,
      'by', (select u.full_name from public.users u where u.id = x.approved_by), 'at', x.approved_at, 'state', case when x.ended_at is not null then 'REPLACED_BY' when x.valid_until < public.fn_today() then 'NOT_VALID' else 'COUNTS_NOW' end) order by x.approved_at desc) into v_all
    from cst.item_profile x where x.tenant_id = v_t and x.item_code = p_item;
  return jsonb_build_object('item', g.item_code, 'hs', g.hs_code, 'origin', g.default_origin_country, 'may', cst.fn_approves_rules(), 'profiles', coalesce(v_all, '[]'),
    'authorities', (select jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name) order by a.sort) from cst.permit_authority a),
    'accepted', coalesce((select jsonb_agg(jsonb_build_object('declaration', d.declaration_no, 'line', l.line_no, 'on', h.accepted_on, 'declared', l.hs_code, 'accepted', h.hs_code) order by h.accepted_on desc, d.declaration_no, l.line_no)
      from cst.hs_accepted h join cst.declaration_line l on l.id = h.line_id join cst.declaration d on d.id = l.declaration_id where h.tenant_id = v_t and l.item_code = p_item and d.status <> 'CANCELLED'), '[]'));
end $$;

create function public.fn_item_customs_save(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_t uuid; v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p - 'authorities') e where btrim(e.value) <> ''); v_item text := v ->> 'item'; v_hs text := v ->> 'hs'; v_who text[]; v_line uuid; v_org text; o cst.item_profile;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE'); v_org := core.tenant_org(v_t);
  if not cst.fn_approves_rules() then raise exception 'The Customs Manager, the Logistics Director or the Logistics Manager approves the customs profile of an item' using errcode = '42501'; end if;
  perform 1 from goods_services.goods_services g where g.organization_uid = v_org and g.item_code = v_item and not g.is_service for update;
  if not found then raise exception 'Item not found'; end if;
  if v_hs is null then raise exception 'Choose the HS code'; end if;
  if not exists (select 1 from md.hsc h where h.hs_code = v_hs) then raise exception 'This HS code is not in the list'; end if;
  if v ->> 'origin' is not null and not exists (select 1 from md.cnt c where c.cnt_code = v ->> 'origin') then raise exception 'This country is not in the list'; end if;
  if (v ->> 'until')::date < public.fn_today() then raise exception 'The last day has passed already'; end if;
  select coalesce(array_agg(distinct a.code order by a.code), '{}') into v_who from jsonb_array_elements_text(coalesce(nullif(p -> 'authorities', 'null'), '[]')) x join cst.permit_authority a on a.code = x;
  if v ->> 'line' is not null then
    select l.id into v_line from cst.declaration_line l where l.id = (v ->> 'line')::uuid and l.tenant_id = v_t and l.item_code = v_item;
    if v_line is null then raise exception 'Choose the line of the declaration'; end if;
  end if;
  select * into o from cst.item_profile x where x.tenant_id = v_t and x.item_code = v_item and x.ended_at is null;
  if o.id is not null and (o.hs_code, o.origin_country, o.manufacturer, o.purpose, o.authorities, o.valid_until, o.note) is not distinct from (v_hs, v ->> 'origin', left(v ->> 'manufacturer', 200), v ->> 'purpose', v_who, (v ->> 'until')::date, left(v ->> 'note', 1000)) then return public.fn_item_customs(v_item); end if;
  update cst.item_profile x set ended_at = now(), ended_by = auth.uid() where x.id = o.id;
  insert into cst.item_profile (tenant_id, item_code, hs_code, origin_country, manufacturer, purpose, authorities, valid_until, note, line_id)
    values (v_t, v_item, v_hs, v ->> 'origin', left(v ->> 'manufacturer', 200), v ->> 'purpose', v_who, (v ->> 'until')::date, left(v ->> 'note', 1000), v_line);
  -- the HS code of the company stands on the item
  update goods_services.goods_services g set hs_code = v_hs, default_origin_country = coalesce(v ->> 'origin', g.default_origin_country) where g.organization_uid = v_org and g.item_code = v_item
    and (g.hs_code is distinct from v_hs or g.default_origin_country is distinct from coalesce(v ->> 'origin', g.default_origin_country));
  return public.fn_item_customs(v_item);
end $$;

-- a new declaration takes the approved profile first, then the order and the item; the weights come from the item
select pg_temp.patch('public.fn_customs_start', $a$'hs_code', coalesce(nullif(l.hs_code, ''), g.hs_code, ''), 'origin_country', coalesce(o.country_code::text, ''),$a$,
  $b$'hs_code', coalesce(f.hs_code, nullif(l.hs_code, ''), g.hs_code, ''), 'origin_country', coalesce(case when v_out then o.country_code::text end, f.origin_country, o.country_code::text, ''),
        'net_kg', round(g.net_weight_kg * (c.v ->> 'left')::numeric * goods_services.fn_factor(g.organization_uid::text, g.item_code, c.v ->> 'uom'), 3), 'gross_kg', round(g.gross_weight_kg * (c.v ->> 'left')::numeric * goods_services.fn_factor(g.organization_uid::text, g.item_code, c.v ->> 'uom'), 3),$b$);
select pg_temp.patch('public.fn_customs_start', $a$'import_purpose', case when not v_out then (select$a$, $b$'import_purpose', case when v_out then null when f.purpose is not null then f.purpose else (select$b$);
select pg_temp.patch('public.fn_customs_start', $a$and g.item_code = goods_services.norm_code(l.item_code)$a$, $b$and g.item_code = goods_services.norm_code(l.item_code)
        left join lateral cst.fn_item_profile(s.tenant_id, g.item_code) f on f.id is not null$b$);

-- one line of a declaration with both codes, the duty of each and what was decided
create function cst.fn_hs_pair(p_line uuid) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('line', l.id, 'declaration', d.declaration_no, 'line_no', l.line_no, 'item', l.item_code, 'name', coalesce(l.description, l.item_code), 'value', l.customs_value, 'currency', d.currency, 'company', l.hs_code, 'accepted', h.hs_code, 'on', h.accepted_on, 'reference', h.reference, 'note', h.note,
      'by', (select u.full_name from public.users u where u.id = h.entered_by), 'duty', q.declared, 'duty_accepted', q.accepted, 'difference', round(l.customs_value * (q.accepted - q.declared) / 100, 2),
      'differs', h.hs_code is not null and h.hs_code <> l.hs_code, 'decision', h.decision, 'why', h.decided_why, 'decided_by', (select u.full_name from public.users u where u.id = h.decided_by), 'decided_at', h.decided_at)
    from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id left join cst.hs_accepted h on h.line_id = l.id
      cross join lateral (select case when l.preference not in ('NONE', '') or l.treatment = 'FULL_EXEMPTION' then 0 else cst.fn_duty_pct(l.organization_uid, d.country_code, l.hs_code) end as declared,
        case when h.hs_code is null then null when l.preference not in ('NONE', '') or l.treatment = 'FULL_EXEMPTION' then 0 else cst.fn_duty_pct(l.organization_uid, d.country_code, h.hs_code) end as accepted) q where l.id = p_line
$$;
create function public.fn_hs_accepted(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if not exists (select 1 from public.shipments s where s.id = p_shipment and s.tenant_id = v_t and not s.is_request) or not ops.fn_may('SHIPMENTS|DUTY', 'SEE') or not public.fn_module_on(v_t, 'CST') or public.fn_my_module_off('CST') or public.fn_shipment_module_off(p_shipment) then return null; end if;
  return jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'decides', cst.fn_approves_rules(), 'lines', coalesce((select jsonb_agg(cst.fn_hs_pair(l.id) order by d.declaration_no nulls last, l.line_no)
    from cst.fn_ship_declarations(p_shipment) d join cst.declaration_line l on l.declaration_id = d.id where d.direction = 'IMPORT' and cst.fn_at_customs(d.status)), '[]'));
end $$;

create function public.fn_hs_accepted_save(p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v_t uuid; v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); l cst.declaration_line; d cst.declaration; o cst.hs_accepted; v_hs text := v ->> 'hs'; v_on date := coalesce((v ->> 'on')::date, public.fn_today()); v_ref text;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  select * into l from cst.declaration_line x where x.id = (v ->> 'line')::uuid and x.tenant_id = v_t for update;
  select * into d from cst.declaration x where x.id = l.declaration_id;
  if d.id is null or d.direction <> 'IMPORT' or public.fn_shipment_module_off(d.shipment_id) then raise exception 'Declaration not found'; end if;
  if not cst.fn_at_customs(d.status) then raise exception 'Customs accepts an HS code after the declaration was submitted' using errcode = 'BKORD'; end if;
  select * into o from cst.hs_accepted x where x.line_id = l.id;
  if v ->> 'action' = 'DECIDE' then
    if not cst.fn_approves_rules() then raise exception 'The Customs Manager, the Logistics Director or the Logistics Manager decides about a dispute' using errcode = '42501'; end if;
    if o.line_id is null or o.hs_code = l.hs_code then raise exception 'Both HS codes are the same: there is nothing to decide' using errcode = 'BKORD'; end if;
    if o.decision is not null then raise exception 'This was decided already' using errcode = 'BKORD'; end if;
    if v ->> 'decision' is null or v ->> 'decision' not in ('OPEN_DISPUTE', 'NO_DISPUTE') then raise exception 'Choose yes or no'; end if;
    if v ->> 'why' is null then raise exception 'Enter the reason'; end if;
    update cst.hs_accepted x set decision = v ->> 'decision', decided_why = left(v ->> 'why', 1000), decided_by = auth.uid(), decided_at = now() where x.line_id = l.id;
    if v ->> 'decision' = 'OPEN_DISPUTE' then
      with a as (insert into cst.dispute (id, tenant_id, shipment_id, line_id, about, subject, opened_on, reference, status) values (gen_random_uuid(), v_t, d.shipment_id, l.id, 'HS_CODE', left(v ->> 'why', 1000), public.fn_today(), o.reference, 'OPEN') returning id)
        update cst.hs_accepted x set dispute_id = a.id from a where x.line_id = l.id;
    end if;
    return cst.fn_hs_pair(l.id);
  end if;
  if v_hs is null then raise exception 'Choose the HS code'; end if;
  if not exists (select 1 from md.hsc h where h.hs_code = v_hs) then raise exception 'This HS code is not in the list'; end if;
  if v_on > public.fn_today() or v_on < d.lodged_at::date then raise exception 'Enter the day it happened, after the declaration and not in the future'; end if;
  if o.dispute_id is not null and o.hs_code <> v_hs then raise exception 'A dispute about this code is open. Enter how it ended first.' using errcode = 'BKORD'; end if;
  insert into cst.hs_accepted as t (line_id, tenant_id, hs_code, accepted_on, reference, note) values (l.id, v_t, v_hs, v_on, left(v ->> 'reference', 200), left(v ->> 'note', 1000))
    on conflict (line_id) do update set hs_code = excluded.hs_code, accepted_on = excluded.accepted_on, reference = excluded.reference, note = excluded.note, entered_by = auth.uid(), entered_at = now(),
      decision = case when t.hs_code = excluded.hs_code then t.decision end, decided_why = case when t.hs_code = excluded.hs_code then t.decided_why end, decided_by = case when t.hs_code = excluded.hs_code then t.decided_by end, decided_at = case when t.hs_code = excluded.hs_code then t.decided_at end
      where (t.hs_code, t.accepted_on, t.reference, t.note) is distinct from (excluded.hs_code, excluded.accepted_on, excluded.reference, excluded.note);
  if v_hs <> l.hs_code and o.hs_code is distinct from v_hs then
    v_ref := concat_ws(' · ', (select s.reference from public.shipments s where s.id = d.shipment_id), concat_ws(' / ', d.declaration_no, l.line_no), l.hs_code || ' / ' || v_hs);
    perform cst.fn_tell(v_t, null, 'Customs accepted another HS code: decide about a dispute', v_ref, '/shipments/' || d.shipment_id);
  end if;
  return cst.fn_hs_pair(l.id);
end $$;

-- 3. A submitted declaration keeps its values -----------------------------------------------------------------------------------------

-- the declarations that are being submitted in this transaction: their lines are written after their status
create function cst.trg_filing_now() returns trigger language plpgsql set search_path to '' as $$
begin
  if cst.fn_at_customs(new.status) and (tg_op = 'INSERT' or not cst.fn_at_customs(old.status)) then perform set_config('cst.filing', coalesce(current_setting('cst.filing', true), '') || ' ' || new.id, true); end if;
  return new;
end $$;
create trigger trg_02_filing_now before insert or update of status on cst.declaration for each row execute function cst.trg_filing_now();
-- whether its values may change now; an accepted correction is used up by it
create function cst.fn_declared_open(p_declaration uuid) returns boolean language plpgsql security definer set search_path to '' as $$
declare v_fix uuid;
begin
  if not cst.fn_at_customs((select d.status from cst.declaration d where d.id = p_declaration)) or strpos(coalesce(current_setting('cst.filing', true), ''), p_declaration::text) > 0 then return true; end if;
  v_fix := cst.fn_correction_open(p_declaration);
  if v_fix is null then return false; end if;
  update cst.declaration_correction c set used_at = coalesce(c.used_at, now()), used_in = pg_current_xact_id() where c.id = v_fix;
  return true;
end $$;
create function cst.trg_declared_stays() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_d uuid := case when tg_table_name = 'declaration' then (to_jsonb(new) ->> 'id')::uuid else (to_jsonb(new) ->> 'declaration_id')::uuid end;
begin
  if cst.fn_declared_open(v_d) then return new; end if;
  raise exception 'This declaration is at customs. Its goods and values change only with a correction that customs accepted.' using errcode = 'BKORD', hint = 'Open the declaration and choose CORRECTION.';
end $$;
-- a person writes as authenticated; the steps of the app itself have their own rules
create trigger trg_11_declared_stays before update on cst.declaration_line for each row
  -- one by one and not as a row: a restored copy then writes it the same way
  when (current_user = 'authenticated' and (old.item_code is distinct from new.item_code or old.hs_code is distinct from new.hs_code or old.origin_country is distinct from new.origin_country
    or old.quantity is distinct from new.quantity or old.uom is distinct from new.uom or old.gross_kg is distinct from new.gross_kg or old.net_kg is distinct from new.net_kg
    or old.customs_value is distinct from new.customs_value or old.preference is distinct from new.preference)) execute function cst.trg_declared_stays();
create trigger trg_14_declared_stays before update on cst.declaration for each row when (current_user = 'authenticated' and old.currency is distinct from new.currency) execute function cst.trg_declared_stays();
create trigger trg_11_declared_stays_new before insert on cst.declaration_line for each row when (current_user = 'authenticated') execute function cst.trg_declared_stays();

-- 4. A draft follows its shipment; a later change is told to Customs ---------------------------------------------------------------------

-- what the shipment says now about a declaration or about one line of it. A line of goods from one line of the shipment only
create function cst.fn_shipment_says(p_declaration uuid, p_line uuid) returns jsonb language sql stable set search_path to '' as $$
  select case when p_line is null then (select jsonb_strip_nulls(jsonb_build_object('LOADING_PORT', s.port_of_loading, 'DISCHARGE_PORT', s.port_of_discharge,
        'ACID_NUMBER', case when d.direction = 'IMPORT' then (select case when count(*) = 1 then min(a.acid_no) end from cst.acid a where a.shipment_id = s.id and a.tenant_id = s.tenant_id and a.status not in ('REJECTED', 'CANCELLED', 'EXPIRED')) end,
        'UCRD_NUMBER', case when d.direction = 'EXPORT' then (select r.ref_value from ops.shipment_reference r where r.shipment_id = s.id and r.ref_type = 'UCR') end))
      from cst.declaration d join public.shipments s on s.id = d.shipment_id where d.id = p_declaration)
    else (select jsonb_strip_nulls(jsonb_build_object('HS_CODE', coalesce((cst.fn_item_profile(l.tenant_id, l.item_code)).hs_code, nullif(coalesce(a.hs_code, b.hs_code), ''), g.hs_code), 'QUANTITY_OF', case when l.uom = x.uom then trim_scale(x.quantity) end,
        'PRICE_OF', case when l.uom = x.uom and d.currency = coalesce(ao.currency, bo.currency) then trim_scale(coalesce(a.unit_price, b.unit_price)) end))
      from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id join lateral (select (array_agg(k.shipment_line_id))[1] as id from cst.declaration_source k where k.declaration_line_id = l.id having count(*) = 1) k on true
        join ops.shipment_line x on x.id = k.id left join public.purchase_order_lines a on a.id = x.po_line_id left join public.purchase_orders ao on ao.id = a.order_id left join public.sales_order_lines b on b.id = x.so_line_id left join public.sales_orders bo on bo.id = b.order_id
        left join goods_services.goods_services g on g.organization_uid = l.organization_uid and g.item_code = l.item_code where l.id = p_line) end
$$;
-- the same facts as the declaration has them; the price is the one that gives its value
create function cst.fn_declared_says(p_declaration uuid, p_line uuid) returns jsonb language sql stable set search_path to '' as $$
  select case when p_line is null then (select jsonb_strip_nulls(jsonb_build_object('LOADING_PORT', d.loading_place, 'DISCHARGE_PORT', d.discharge_place, 'ACID_NUMBER', (select a.acid_no from cst.acid a where a.id = d.acid_id), 'UCRD_NUMBER', d.ucr_no)) from cst.declaration d where d.id = p_declaration)
    else (select jsonb_strip_nulls(jsonb_build_object('HS_CODE', l.hs_code, 'QUANTITY_OF', trim_scale(l.quantity), 'PRICE_OF', trim_scale(round(l.customs_value / nullif(l.quantity, 0), 6)))) from cst.declaration_line l where l.id = p_line) end
$$;
-- the same value: a price is compared by the value it gives
create function cst.fn_same_fact(p_field text, a text, b text, p_quantity numeric) returns boolean language sql immutable set search_path to '' as $$
  select case when p_field = 'PRICE_OF' then abs(a::numeric - b::numeric) * coalesce(p_quantity, 0) <= 0.01 when p_field = 'QUANTITY_OF' then a::numeric = b::numeric else a = b end
$$;
create function cst.fn_take_over(p_declaration uuid) returns void language sql security definer set search_path to '' as $$
  insert into cst.declaration_taken as t (of_id, declaration_id, line_id, tenant_id, said)
    select q.of_id, p_declaration, q.line_id, q.tenant_id, coalesce(cst.fn_shipment_says(p_declaration, q.line_id), '{}') from (select d.id as of_id, null::uuid as line_id, d.tenant_id from cst.declaration d where d.id = p_declaration and d.shipment_id is not null
      union all select l.id, l.id, l.tenant_id from cst.declaration_line l where l.declaration_id = p_declaration) q where q.tenant_id = public.current_tenant_id() and public.fn_has_work()
    on conflict (of_id) do update set said = excluded.said, updated_at = now() where t.said <> excluded.said
$$;
select pg_temp.patch('public.fn_cst_declaration_save', $a$  perform cst.fn_estimate_taxes(v_id,$a$, $b$  perform cst.fn_take_over(v_id);
  perform cst.fn_estimate_taxes(v_id,$b$);

create function cst.fn_follow(p_shipment uuid) returns void language plpgsql security definer set search_path to '' as $$
declare r record; k record; v_now jsonb; v_has jsonb; v_follow boolean; v_titles constant jsonb := '{"HS_CODE": "An HS code changed after the declaration", "QUANTITY_OF": "A quantity changed after the declaration", "PRICE_OF": "A price changed after the declaration", "LOADING_PORT": "A port changed after the declaration", "DISCHARGE_PORT": "A port changed after the declaration", "ACID_NUMBER": "The ACID number changed after the declaration", "UCRD_NUMBER": "The UCRD number changed after the declaration"}';
begin
  for r in select t.*, d.status, d.declaration_no, d.direction, l.line_no, l.quantity, s.reference from cst.declaration_taken t join cst.declaration d on d.id = t.declaration_id and d.status <> 'CANCELLED' join public.shipments s on s.id = d.shipment_id left join cst.declaration_line l on l.id = t.line_id
      where d.shipment_id = p_shipment order by d.created_at, l.line_no nulls first for update of t loop
    v_now := coalesce(cst.fn_shipment_says(r.declaration_id, r.line_id), '{}');
    continue when v_now = r.said;
    v_has := cst.fn_declared_says(r.declaration_id, r.line_id);
    for k in select n.key as field, r.said ->> n.key as before, n.value as after, v_has ->> n.key as has from jsonb_each_text(v_now) n where n.value is distinct from r.said ->> n.key loop
      continue when k.has is not null and cst.fn_same_fact(k.field, k.has, k.after, r.quantity);
      -- what Customs wrote itself stays
      v_follow := r.status = 'DRAFT' and (k.has is null or k.before is not null and cst.fn_same_fact(k.field, k.has, k.before, r.quantity));
      if v_follow then
        case k.field
          when 'HS_CODE' then update cst.declaration_line l set hs_code = k.after where l.id = r.line_id;
          when 'QUANTITY_OF' then
            update cst.declaration_source x set quantity = x.quantity * k.after::numeric / nullif(r.quantity, 0), declared = x.declared * k.after::numeric / nullif(r.quantity, 0), updated_at = now() where x.declaration_line_id = r.line_id;
            update cst.declaration_line l set quantity = k.after::numeric, customs_value = round(l.customs_value * k.after::numeric / nullif(l.quantity, 0), 2), net_kg = round(l.net_kg * k.after::numeric / nullif(l.quantity, 0), 3), gross_kg = round(l.gross_kg * k.after::numeric / nullif(l.quantity, 0), 3) where l.id = r.line_id;
          when 'PRICE_OF' then update cst.declaration_line l set customs_value = round(k.after::numeric * l.quantity, 2) where l.id = r.line_id;
          when 'LOADING_PORT' then update cst.declaration d set loading_place = k.after where d.id = r.declaration_id;
          when 'DISCHARGE_PORT' then update cst.declaration d set discharge_place = k.after where d.id = r.declaration_id;
          when 'ACID_NUMBER' then update cst.declaration d set acid_id = (select a.id from cst.acid a where a.tenant_id = d.tenant_id and a.acid_no = k.after) where d.id = r.declaration_id;
          else update cst.declaration d set ucr_no = k.after where d.id = r.declaration_id;
        end case;
      else
        perform cst.fn_tell(r.tenant_id, ops.fn_team(r.tenant_id, 'Compliance', array['CUSTOMS_MANAGER', 'CUSTOMS_SPECIALIST']), v_titles ->> k.field, concat_ws(' · ', r.reference, nullif(concat_ws(' / ', r.declaration_no, r.line_no), ''), coalesce(k.has, '—') || ' / ' || k.after), '/shipments/' || p_shipment);
      end if;
      insert into cst.declaration_news (declaration_id, line_no, tenant_id, field, before, after, followed) values (r.declaration_id, r.line_no, r.tenant_id, k.field, coalesce(k.has, k.before), k.after, v_follow);
    end loop;
    update cst.declaration_taken t set said = v_now, updated_at = now() where t.of_id = r.of_id;
  end loop;
end $$;
create function cst.trg_follow() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_id uuid;
begin
  if tg_table_name = 'shipments' then perform cst.fn_follow(new.id);
  elsif tg_table_name in ('shipment_line', 'acid', 'shipment_reference') then perform cst.fn_follow(new.shipment_id);
  else for v_id in select distinct x.shipment_id from ops.shipment_line x where new.id in (x.po_line_id, x.so_line_id) loop perform cst.fn_follow(v_id); end loop; end if;
  return null;
end $$;
create trigger trg_96_follow after update of port_of_loading, port_of_discharge on public.shipments for each row when ((old.port_of_loading, old.port_of_discharge) is distinct from (new.port_of_loading, new.port_of_discharge)) execute function cst.trg_follow();
create trigger trg_96_follow after update of quantity, uom on ops.shipment_line for each row when ((old.quantity, old.uom) is distinct from (new.quantity, new.uom)) execute function cst.trg_follow();
create trigger trg_96_follow after update of unit_price, hs_code on public.purchase_order_lines for each row when ((old.unit_price, old.hs_code) is distinct from (new.unit_price, new.hs_code)) execute function cst.trg_follow();
create trigger trg_96_follow after update of unit_price, hs_code on public.sales_order_lines for each row when ((old.unit_price, old.hs_code) is distinct from (new.unit_price, new.hs_code)) execute function cst.trg_follow();
create trigger trg_96_follow after insert or update of acid_no, status, shipment_id on cst.acid for each row when (new.shipment_id is not null) execute function cst.trg_follow();
create trigger trg_96_follow after insert or update of ref_value on ops.shipment_reference for each row when (new.ref_type = 'UCR') execute function cst.trg_follow();

-- what differs now, and what changed
create function public.fn_declaration_news(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if not exists (select 1 from public.shipments s where s.id = p_shipment and s.tenant_id = v_t and not s.is_request) or not ops.fn_may('SHIPMENTS|DUTY|DECLARATIONS', 'SEE') or not public.fn_module_on(v_t, 'CST') or public.fn_my_module_off('CST') or public.fn_shipment_module_off(p_shipment) then return null; end if;
  return jsonb_build_object('now', coalesce((select jsonb_agg(jsonb_build_object('declaration', d.declaration_no, 'draft', d.status = 'DRAFT', 'line', q.line_no, 'field', n.key, 'declared', h.has ->> n.key, 'shipment', n.value) order by d.created_at, q.line_no nulls first, n.key)
      from cst.fn_ship_declarations(p_shipment) d cross join lateral (select null::uuid as id, null::smallint as line_no, null::numeric as quantity union all select l.id, l.line_no, l.quantity from cst.declaration_line l where l.declaration_id = d.id) q
        cross join lateral (select cst.fn_declared_says(d.id, q.id) as has) h cross join lateral jsonb_each_text(cst.fn_shipment_says(d.id, q.id)) n
      where h.has ->> n.key is null or not cst.fn_same_fact(n.key, h.has ->> n.key, n.value, q.quantity)), '[]'),
    'changes', coalesce((select jsonb_agg(z.j) from (select jsonb_build_object('declaration', d.declaration_no, 'line', x.line_no, 'field', x.field, 'before', x.before, 'after', x.after, 'followed', x.followed, 'at', x.at, 'by', (select u.full_name from public.users u where u.id = x.by_user)) as j
      from cst.declaration_news x join cst.declaration d on d.id = x.declaration_id where d.shipment_id = p_shipment order by x.id desc limit 100) z), '[]'));
end $$;

-- 5. The shipment on its customs file, as it is now -------------------------------------------------------------------------------------

create function public.fn_file_shipment(p_file uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare f cst.customs_file; s public.shipments; v jsonb;
begin
  select * into f from cst.customs_file x where x.id = p_file and x.tenant_id = public.current_tenant_id();
  if f.id is null or not ops.fn_may('SHIPMENTS|DUTY', 'SEE') or public.fn_my_module_off('CST') or public.fn_shipment_module_off(f.shipment_id) then return null; end if;
  select * into s from public.shipments x where x.id = f.shipment_id;
  v := public.fn_shipment_papers(s.id);
  return jsonb_build_object('shipment', s.id, 'reference', s.reference, 'incoterm', s.incoterm, 'mode', v ->> 'mode', 'load', v ->> 'load', 'from', s.port_of_loading, 'to', s.port_of_discharge, 'carrier', v ->> 'carrier', 'vessel', v ->> 'vessel', 'voyage', v ->> 'voyage', 'bill', v ->> 'transport_no', 'acid', v ->> 'acid', 'ucr', v ->> 'ucr',
    'company', (select o.legal_name_en from core.organizations o where o.organization_id = s.tenant_id), 'regime', (select o.operating_regime from core.organizations o where o.organization_id = s.tenant_id),
    'facility', (select concat_ws(', ', coalesce(nullif(o.name_en, ''), o.name_ar), nullif(o.city_name, '')) from ops.shipment_plan p join core.org_locations o on o.site_id = case when exists (select 1 from public.modules m where m.id = s.module_id and m.code::text = 'FIN') then p.destination_site else p.origin_site end where p.shipment_id = s.id limit 1),
    'party', (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = s.counterparty_id),
    'makers', (select jsonb_agg(distinct m.maker) from (select coalesce((cst.fn_item_profile(s.tenant_id, g.item)).manufacturer, (select o.legal_name_en from goods_services.goods_services i join core.organizations o on o.org_uid = i.manufacturer_partner_uid where i.organization_uid = core.tenant_org(s.tenant_id) and i.item_code = g.item)) as maker from cst.fn_goods_said(s.id) g) m where m.maker is not null),
    'dates', (select jsonb_build_object('etd', max(m.planned_at) filter (where m.event_code = 'DEPARTURE'), 'atd', max(m.actual_at) filter (where m.event_code = 'DEPARTURE'), 'eta', max(m.planned_at) filter (where m.event_code = 'ARRIVAL'), 'ata', max(m.actual_at) filter (where m.event_code = 'ARRIVAL')) from ops.milestone m where m.shipment_id = s.id),
    'units', v -> 'units', 'packages', v -> 'cargo', 'invoices', coalesce((select jsonb_agg(jsonb_build_object('no', i ->> 'invoice_no', 'on', i ->> 'invoice_date', 'currency', i ->> 'currency', 'value', (select sum((l ->> 'value')::numeric) from jsonb_array_elements(i -> 'lines') l))) from jsonb_array_elements(v -> 'invoices') i), '[]'),
    'lists', coalesce((select jsonb_agg(distinct r.packing_list_no) from ops.packing_row r where r.shipment_id = s.id and r.removed_at is null and r.packing_list_no is not null), '[]'),
    'documents', coalesce((select jsonb_agg(jsonb_build_object('name', x.name, 'state', x.status, 'at', x.created_at) order by x.created_at desc) from public.documents x join public.shipment_steps q on q.id = x.shipment_step_id where q.shipment_id = s.id), '[]'));
end $$;

-- 6. A paper has versions --------------------------------------------------------------------------------------------------------------

alter table cst.paper add column replaces_id bigint references cst.paper (id), add column version smallint not null default 1;
create unique index paper_replaced_once on cst.paper (replaces_id) where replaces_id is not null;
comment on column cst.paper.replaces_id is 'The version before this one; it stays to read';
comment on column cst.paper.version is 'First, second, third version of the same paper';
select pg_temp.patch('public.fn_cst_paper_save', $a$  insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path, mime_type, size_bytes) values (v_t, v_about, v_of, p ->> 'kind', left(trim(p ->> 'file_name'), 255), v_path, o.mime, o.size) returning id into v_id;$a$,
  $b$  if nullif(p ->> 'replaces', '') is not null then
    if not exists (select 1 from cst.paper x where x.id = (p ->> 'replaces')::bigint and x.tenant_id = v_t and x.about = v_about and x.about_id = v_of and x.removed_at is null) then raise exception 'The paper to replace was not found'; end if;
    if exists (select 1 from cst.paper x where x.replaces_id = (p ->> 'replaces')::bigint) then raise exception 'This paper has a newer version already'; end if;
  end if;
  insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path, mime_type, size_bytes, replaces_id, version)
    values (v_t, v_about, v_of, coalesce((select x.kind from cst.paper x where x.id = nullif(p ->> 'replaces', '')::bigint), p ->> 'kind'), left(trim(p ->> 'file_name'), 255), v_path, o.mime, o.size, nullif(p ->> 'replaces', '')::bigint, coalesce((select x.version + 1 from cst.paper x where x.id = nullif(p ->> 'replaces', '')::bigint), 1)) returning id into v_id;$b$);
select pg_temp.patch('cst.fn_papers', $a$'removed_why', f.removed_why)$a$, $b$'removed_why', f.removed_why, 'version', f.version, 'replaced', exists (select 1 from cst.paper n where n.replaces_id = f.id))$b$);

-- the decision about another HS code is an open step
select pg_temp.patch('public.fn_open_steps', $a$      union all select 'REMIND', 'START_DECLARATION'$a$, $b$      union all select 'REMIND', 'DECIDE_HS', 'CUSTOMS', s.reference, null, null, 'SHIPMENT', s.id::text from s where v_duty and exists (select 1 from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id join cst.hs_accepted h on h.line_id = l.id where d.shipment_id = s.id and d.status <> 'CANCELLED' and h.hs_code <> l.hs_code and h.decision is null)
      union all select 'REMIND', 'START_DECLARATION'$b$);

revoke all on function cst.fn_item_profile(uuid, text), cst.fn_hs_pair(uuid), cst.trg_filing_now(), cst.fn_declared_open(uuid), cst.trg_declared_stays(), cst.fn_shipment_says(uuid, uuid), cst.fn_declared_says(uuid, uuid), cst.fn_same_fact(text, text, text, numeric), cst.fn_take_over(uuid), cst.fn_follow(uuid), cst.trg_follow(),
  public.fn_item_customs(text), public.fn_item_customs_save(jsonb), public.fn_hs_accepted(uuid), public.fn_hs_accepted_save(jsonb), public.fn_declaration_news(uuid), public.fn_file_shipment(uuid) from public, anon, authenticated;
grant execute on function public.fn_item_customs(text), public.fn_item_customs_save(jsonb), public.fn_hs_accepted(uuid), public.fn_hs_accepted_save(jsonb), public.fn_declaration_news(uuid), public.fn_file_shipment(uuid), cst.fn_item_profile(uuid, text), cst.fn_take_over(uuid) to authenticated;

select public.fn_app_change_note('customs', 'No data is typed twice. Each item has a customs profile that the Customs Manager, the Logistics Director or the Logistics Manager approves once: HS code, origin, manufacturer, purpose and authorities. It fills every new declaration. Customs enters the HS code that customs accepted for each line of an ICD; when it differs, the page shows the difference in duty and asks whether to open a dispute. A draft declaration follows its shipment, a submitted one changes only with a correction that customs accepted, and Customs is told what changed later. The customs file shows the shipment as it is now, and a paper keeps its versions.');
