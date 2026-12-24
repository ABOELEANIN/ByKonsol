-- Proof of origin (owner's programme V5.0, module COO): the papers that say where goods come from, and one product under every agreement.
-- The check of an agreement exists already (goods_services.origin_check); a paper alone never counts as proof that its rule is met.

-- 1. Tables -------------------------------------------------------------------------------------------------------------------
create table cst.origin_proof (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  direction text not null check (direction in ('ISSUED', 'RECEIVED')),
  kind text not null check (kind in ('CERTIFICATE', 'MOVEMENT_CERTIFICATE', 'ORIGIN_DECLARATION', 'INVOICE_DECLARATION', 'SUPPLIER_DECLARATION', 'LONG_TERM_DECLARATION', 'MANUFACTURER_DECLARATION', 'OTHER')),
  proof_no text not null check (length(trim(proof_no)) between 1 and 100),
  scheme_code text references goods_services.origin_scheme (scheme_code) on update cascade,
  origin_country text not null references md.cnt (cnt_code) on update cascade,
  authority text check (length(authority) <= 200),
  exporter text check (length(exporter) <= 200),
  manufacturer text check (length(manufacturer) <= 200),
  importer text check (length(importer) <= 200),
  invoice_ref text check (length(invoice_ref) <= 200),
  shipment_ref text check (length(shipment_ref) <= 200),
  issued_on date not null,
  valid_until date check (valid_until >= issued_on),
  status text not null default 'DRAFT' check (status in ('DRAFT', 'CONFIRMED', 'SUSPENDED', 'REVOKED', 'REPLACED')),
  verified_ref text check (length(verified_ref) <= 200),
  replaces_id uuid references cst.origin_proof (id),
  note text check (length(note) <= 2000),
  reason text check (length(reason) <= 2000),
  prepared_by uuid default auth.uid(),
  confirmed_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, direction, kind, proof_no),
  check (replaces_id <> id)
);
comment on table cst.origin_proof is 'A paper on the origin of goods: given with an export (ISSUED) or received with an import (RECEIVED). Without scheme_code it is a non-preferential origin. verified_ref = the answer of the authority that was asked.';
create index ix_origin_proof_scheme on cst.origin_proof (scheme_code);
create index ix_origin_proof_country on cst.origin_proof (origin_country);
create index ix_origin_proof_replaces on cst.origin_proof (replaces_id);

create table cst.origin_proof_line (
  id bigint primary key generated always as identity,
  proof_id uuid not null references cst.origin_proof (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  item_code text not null,
  quantity numeric(28,10) not null check (quantity > 0),
  uom text not null,
  lot_no text,
  consumption_id bigint,
  determination_id bigint,
  unique (proof_id, item_code, lot_no, consumption_id),
  check (lot_no is null or consumption_id is null)
);
comment on table cst.origin_proof_line is 'Goods on a proof of origin. A received paper names the lot it came with; an issued one names the export and the saved check of the agreement.';
create index ix_origin_proof_line_tenant on cst.origin_proof_line (tenant_id);
create index ix_origin_proof_line_consumption on cst.origin_proof_line (consumption_id);

do $$
declare t text; own text := '((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any(coalesce((select public.fn_director_companies()), ''{}''::uuid[])))';
begin
  foreach t in array array['origin_proof', 'origin_proof_line'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using %s', t, own);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{updated_at}');
  end loop;
end $$;

-- 2. Reading ------------------------------------------------------------------------------------------------------------------
-- What a check says in one word. A rule that is marked provisional gives a condition, unknown origins ask for evidence.
create function cst.fn_origin_word(p_qualifies boolean, p_rules jsonb, p_unknown numeric)
returns text
language sql immutable security invoker set search_path to ''
as $$
  select case when p_qualifies is null then 'NOT_ASSESSED'
    when p_qualifies and exists (select 1 from jsonb_array_elements(p_rules) r where (r ->> 'provisional')::boolean) then 'CONDITIONAL'
    when p_qualifies then 'QUALIFIED' when p_unknown > 0 then 'PENDING_EVIDENCE' else 'NOT_QUALIFIED' end
$$;

-- Materials of an export whose origin nobody declared, with their number of lots or missing inputs
create function cst.fn_origin_unknown(p_org text, p_consumption bigint)
returns table (item_code text, lot_no text, qty numeric)
language plpgsql stable security invoker set search_path to ''
as $$
begin
  perform set_config('item.origin_consumption', p_consumption::text, true);
  return query select l.item_code, l.lot_no, l.qty from goods_services.origin_leaves(p_org, null, null, null) l where l.origin_basis = 'UNKNOWN';
  perform set_config('item.origin_consumption', '', true);
end $$;

-- The state of a proof as it is today: its paper, the saved checks behind it, and its last day
create function cst.fn_proof_state(p_id uuid)
returns text
language sql stable security invoker set search_path to ''
as $$
  select case when p.status in ('SUSPENDED', 'REVOKED', 'REPLACED') then p.status
    when p.valid_until < current_date then 'EXPIRED'
    when p.status = 'DRAFT' then 'UNDER_REVIEW'
    when p.direction = 'RECEIVED' or p.scheme_code is null then case when p.verified_ref is null then 'CONDITIONAL' else 'QUALIFIED' end
    when exists (select 1 from cst.origin_proof_line l left join goods_services.origin_determination d on d.organization_uid = core.tenant_org(p.tenant_id) and d.id = l.determination_id
      where l.proof_id = p.id and (d.qualifies is not true or exists (select 1 from goods_services.export_consumption r where r.organization_uid = d.organization_uid and r.reverses_id = l.consumption_id))) then 'NOT_QUALIFIED'
    when exists (select 1 from cst.origin_proof_line l join goods_services.origin_determination d on d.organization_uid = core.tenant_org(p.tenant_id) and d.id = l.determination_id
      where l.proof_id = p.id and cst.fn_origin_word(d.qualifies, d.rules, 0) = 'CONDITIONAL') then 'CONDITIONAL'
    else 'QUALIFIED' end
  from cst.origin_proof p where p.id = p_id
$$;

create function public.fn_coo_home()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object('on', public.fn_module_on(v_t, 'COO'),
    'schemes', coalesce((select jsonb_agg(jsonb_build_object('scheme_code', s.scheme_code, 'name', coalesce(s.name_en, s.name_ar)) order by s.scheme_code) from goods_services.origin_scheme s), '[]'),
    'exports', coalesce((select jsonb_agg(jsonb_build_object('consumption_id', c.consumption_id, 'item_code', c.output_item, 'quantity', c.qty, 'uom', c.uom, 'as_of', c.as_of, 'declaration_no', d.declaration_no) order by c.consumption_id desc)
      from (select * from goods_services.export_consumption x where x.organization_uid = v_co and x.kind = 'BUILD'
        and not exists (select 1 from goods_services.export_consumption r where r.organization_uid = v_co and r.reverses_id = x.consumption_id) order by x.consumption_id desc limit 200) c
      left join cst.declaration_line l on l.id = c.declaration_line_id left join cst.declaration d on d.id = l.declaration_id), '[]'),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('item_code', z.item_code, 'lot_no', z.lot_no, 'quantity', z.qty, 'origin_country', z.origin_country, 'origin_basis', z.origin_basis,
        'proven', exists (select 1 from cst.origin_proof_line l join cst.origin_proof p on p.id = l.proof_id where p.tenant_id = v_t and l.item_code = z.item_code and l.lot_no = z.lot_no and cst.fn_proof_state(p.id) in ('QUALIFIED', 'CONDITIONAL'))) order by z.received_on desc, z.item_code, z.lot_no)
      from (select * from goods_services.lot x where x.organization_uid = v_co and x.lot_source <> 'PRODUCTION' order by x.received_on desc limit 300) z), '[]'),
    'proofs', coalesce((select jsonb_agg(to_jsonb(p) - 'tenant_id' - 'created_at' - 'updated_at' - 'prepared_by' - 'confirmed_by' || jsonb_build_object('state', cst.fn_proof_state(p.id), 'days_left', p.valid_until - current_date,
        'replaces_no', (select o.proof_no from cst.origin_proof o where o.id = p.replaces_id), 'prepared_by', (select u.full_name from public.users u where u.id = p.prepared_by), 'confirmed_by', (select u.full_name from public.users u where u.id = p.confirmed_by),
        'lines', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'proof_id' order by l.id) from cst.origin_proof_line l where l.proof_id = p.id), '[]')) order by p.created_at desc)
      from cst.origin_proof p where p.tenant_id = v_t), '[]'));
end $$;

-- One export under every agreement: each is checked by itself, and one that cannot be checked says why
create function public.fn_coo_compare(p_consumption bigint, p_ex_works numeric)
returns jsonb
language plpgsql volatile security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_co text; s record; r jsonb; v_all jsonb := '[]'; v_unknown jsonb;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  if not exists (select 1 from goods_services.export_consumption c where c.organization_uid = v_co and c.consumption_id = p_consumption) then raise exception 'Export write-off not found'; end if;
  if p_ex_works <= 0 then raise exception 'The ex-works value has to be above 0'; end if;
  select coalesce(jsonb_agg(to_jsonb(u)), '[]') into v_unknown from cst.fn_origin_unknown(v_co, p_consumption) u;
  for s in select o.scheme_code, coalesce(o.name_en, o.name_ar) as name from goods_services.origin_scheme o order by o.scheme_code loop
    begin
      r := public.fn_cmp_origin_check(v_t, p_consumption, s.scheme_code, p_ex_works, false);
      r := r || jsonb_build_object('state', cst.fn_origin_word((r ->> 'qualifies')::boolean, r -> 'rules', jsonb_array_length(v_unknown)));
    exception when others then
      r := jsonb_build_object('state', 'NOT_ASSESSED', 'why', sqlerrm, 'rules', '[]'::jsonb, 'content', '[]'::jsonb);
    end;
    v_all := v_all || jsonb_build_array(r || jsonb_build_object('scheme_code', s.scheme_code, 'name', s.name));
  end loop;
  return jsonb_build_object('unknown', v_unknown, 'agreements', v_all);
end $$;

-- Goods received with an import declaration are stored as opening stock with their invoice value. The check of an agreement called them
-- "produced" and stopped, so no agreement could be worked out for them. Only a produced lot is valued through its inputs.
do $$
declare f text := pg_get_functiondef('goods_services.lot_material_value_per_unit(text,text,text,text)'::regprocedure); a text := 'if l.lot_source <> ''RECEIPT'' then';
begin
  if position(a in f) = 0 then raise exception 'lot_material_value_per_unit is not as expected'; end if;
  execute replace(f, a, 'if l.lot_source = ''PRODUCTION'' then');
end $$;

-- 3. Writing ------------------------------------------------------------------------------------------------------------------
create function public.fn_coo_proof_save(p jsonb)
returns uuid
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; c cst.origin_proof; x jsonb; i int := 0; v_q numeric; v_scheme text := nullif(p ->> 'scheme_code', '');
  v_dir text := p ->> 'direction'; v_no text := nullif(trim(p ->> 'proof_no'), ''); v_old uuid := nullif(p ->> 'replaces_id', '')::uuid; v_have numeric; v_used numeric; v_uom text; e goods_services.export_consumption; v_check jsonb; v_det bigint;
begin
  if not public.fn_module_on(v_t, 'COO') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if v_no is null then raise exception 'Enter the number of the proof'; end if;
  if nullif(p ->> 'origin_country', '') is null or not exists (select 1 from md.cnt n where n.cnt_code = upper(p ->> 'origin_country')) then raise exception 'Enter the country of origin'; end if;
  if nullif(p ->> 'issued_on', '') is null then raise exception 'Enter the day of issue'; end if;
  if (nullif(p ->> 'valid_until', ''))::date < (p ->> 'issued_on')::date then raise exception 'The last day is before the first day'; end if;
  if jsonb_array_length(coalesce(p -> 'lines', '[]')) = 0 then raise exception 'Add at least one line of goods'; end if;
  if v_old is not null and not exists (select 1 from cst.origin_proof o where o.id = v_old and o.tenant_id = v_t and o.id is distinct from v_id and o.direction = v_dir and o.status <> 'REPLACED') then raise exception 'The proof that is replaced was not found'; end if;
  if v_id is null then
    insert into cst.origin_proof (tenant_id, direction, kind, proof_no, origin_country, issued_on) values (v_t, v_dir, p ->> 'kind', v_no, upper(p ->> 'origin_country'), (p ->> 'issued_on')::date) returning id into v_id;
  else
    select * into c from cst.origin_proof where id = v_id and tenant_id = v_t for update;
    if c.id is null then raise exception 'Proof not found'; end if;
    if c.status <> 'DRAFT' then raise exception 'Only a draft can be changed. Enter a new proof that replaces this one.'; end if;
  end if;
  update cst.origin_proof set direction = v_dir, kind = p ->> 'kind', proof_no = v_no, scheme_code = v_scheme, origin_country = upper(p ->> 'origin_country'), authority = nullif(trim(p ->> 'authority'), ''), exporter = nullif(trim(p ->> 'exporter'), ''),
    manufacturer = nullif(trim(p ->> 'manufacturer'), ''), importer = nullif(trim(p ->> 'importer'), ''), invoice_ref = nullif(trim(p ->> 'invoice_ref'), ''), shipment_ref = nullif(trim(p ->> 'shipment_ref'), ''), issued_on = (p ->> 'issued_on')::date,
    valid_until = nullif(p ->> 'valid_until', '')::date, replaces_id = v_old, note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id;
  delete from cst.origin_proof_line where proof_id = v_id;
  for x in select * from jsonb_array_elements(p -> 'lines') loop
    i := i + 1; v_q := nullif(x ->> 'quantity', '')::numeric; v_det := null;
    if coalesce(v_q, 0) <= 0 then raise exception 'Line %: enter a quantity above 0', i; end if;
    if v_dir = 'RECEIVED' then
      select l.qty into v_have from goods_services.lot l where l.organization_uid = v_co and l.item_code = x ->> 'item_code' and l.lot_no = x ->> 'lot_no';
      if v_have is null then raise exception 'Line %: choose a lot', i; end if;
      select g.base_uom into v_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = x ->> 'item_code';
      if v_q > v_have then raise exception 'Line %: the lot has only %', i, trim_scale(v_have); end if;
      insert into cst.origin_proof_line (proof_id, tenant_id, item_code, quantity, uom, lot_no) values (v_id, v_t, x ->> 'item_code', v_q, v_uom, x ->> 'lot_no');
    else
      select * into e from goods_services.export_consumption y where y.organization_uid = v_co and y.consumption_id = nullif(x ->> 'consumption_id', '')::bigint and y.kind = 'BUILD' for update;
      if e.consumption_id is null or exists (select 1 from goods_services.export_consumption y where y.organization_uid = v_co and y.reverses_id = e.consumption_id) then raise exception 'Line %: choose an export', i; end if;
      -- the same exported goods are named once per agreement
      select coalesce(sum(l.quantity), 0) into v_used from cst.origin_proof_line l join cst.origin_proof o on o.id = l.proof_id
        where l.tenant_id = v_t and l.consumption_id = e.consumption_id and o.scheme_code is not distinct from v_scheme and o.id <> v_id and o.id is distinct from v_old and o.status not in ('REVOKED', 'REPLACED');
      if v_q > e.qty - v_used then raise exception 'Line %: only % of this export is without a proof under this agreement', i, trim_scale(e.qty - v_used); end if;
      if v_scheme is not null then
        v_check := public.fn_cmp_origin_check(v_t, e.consumption_id, v_scheme, nullif(x ->> 'ex_works', '')::numeric, true, v_no);
        v_det := (v_check ->> 'determination_id')::bigint;
      end if;
      insert into cst.origin_proof_line (proof_id, tenant_id, item_code, quantity, uom, consumption_id, determination_id) values (v_id, v_t, e.output_item, v_q, e.uom, e.consumption_id, v_det);
    end if;
  end loop;
  return v_id;
exception when unique_violation then raise exception 'You already have a proof with this number';
end $$;

-- CONFIRM: a second person compared the paper; an issued one needs a check that its goods meet the rule. VERIFY: the authority answered.
create function public.fn_coo_proof_step(p jsonb)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), ''); v_ref text := nullif(trim(p ->> 'reference'), ''); c cst.origin_proof;
begin
  select * into c from cst.origin_proof where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Proof not found'; end if;
  if not coalesce((act = 'CONFIRM' and c.status = 'DRAFT') or (act = 'VERIFY' and c.status = 'CONFIRMED') or (act = 'SUSPEND' and c.status = 'CONFIRMED') or (act = 'RESUME' and c.status = 'SUSPENDED')
      or (act = 'REVOKE' and c.status in ('DRAFT', 'CONFIRMED', 'SUSPENDED')), false) then raise exception 'This step is not possible now. Open the proof again: it may have changed.'; end if;
  if act in ('SUSPEND', 'RESUME', 'REVOKE') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'VERIFY' and v_ref is null then raise exception 'Enter the reference of the answer of the authority'; end if;
  if act = 'CONFIRM' then
    perform cst.fn_two_people(v_t, c.prepared_by);
    if c.valid_until < current_date then raise exception 'This proof has expired'; end if;
    if c.direction = 'ISSUED' and c.scheme_code is not null and exists (select 1 from cst.origin_proof_line l left join goods_services.origin_determination d on d.organization_uid = core.tenant_org(v_t) and d.id = l.determination_id
        where l.proof_id = c.id and (d.qualifies is not true or exists (select 1 from goods_services.export_consumption r where r.organization_uid = d.organization_uid and r.reverses_id = l.consumption_id))) then
      raise exception 'The goods do not meet the rule of this agreement'; end if;
  end if;
  update cst.origin_proof set status = case act when 'CONFIRM' then 'CONFIRMED' when 'SUSPEND' then 'SUSPENDED' when 'RESUME' then 'CONFIRMED' when 'REVOKE' then 'REVOKED' else status end,
    confirmed_by = case when act = 'CONFIRM' then auth.uid() else confirmed_by end, verified_ref = case when act = 'VERIFY' then v_ref else verified_ref end, reason = coalesce(v_note, reason), updated_at = now() where id = c.id;
  if act = 'CONFIRM' and c.replaces_id is not null then update cst.origin_proof set status = 'REPLACED', updated_at = now() where id = c.replaces_id; end if;
end $$;

-- 4. Rights and form fields -------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where (n.nspname = 'cst' and p.proname in ('fn_origin_word', 'fn_origin_unknown', 'fn_proof_state')) or (n.nspname = 'public' and p.proname like 'fn\_coo\_%') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text ~ '^(public\.)?fn_coo_' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;
do $$
declare f text := pg_get_functiondef('public.fn_app_tables(text)'::regprocedure); a text := '    (''cst.valuation_rule'',';
begin
  if position(a in f) = 0 then raise exception 'fn_app_tables is not as expected'; end if;
  execute replace(f, a, '    (''cst.origin_proof'', ''Proofs of origin'', ''Customs'', ''proof_no'', ''kind,origin_country,valid_until''),
    (''cst.origin_proof_line'', ''Proof of origin lines'', ''Customs'', ''id'', ''item_code,quantity,lot_no''),
' || a);
end $$;
