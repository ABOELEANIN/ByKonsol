-- One list of the open steps, worked out from the data, and one model for the permits of authorities (docs/adr/0088).
set local lock_timeout = '3s';

create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void language plpgsql as $function$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) by 2 loop
    if length(d) - length(replace(d, p_pairs[i], '')) <> length(p_pairs[i]) then raise exception '%: % was not found once', p_fn, p_pairs[i]; end if;
    d := replace(d, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute d;
end $function$;

create table cst.permit_authority (
  code text primary key check (code ~ '^[A-Z]{2,10}$'),
  sort smallint not null,
  name text not null unique
);
comment on table cst.permit_authority is '[Authorities that give permits|Customs|code|code,name,sort] The authorities whose permits and approvals imports and exports of every industry can need.';
insert into cst.permit_authority (sort, code, name) values
  (1, 'GOEIC', 'General Organization for Export and Import Control'), (2, 'NTRA', 'National Telecom Regulatory Authority'), (3, 'NFSA', 'National Food Safety Authority'),
  (4, 'EDA', 'Egyptian Drug Authority'), (5, 'CAPQ', 'Central Administration of Plant Quarantine'), (6, 'GOVS', 'General Organization for Veterinary Services'),
  (7, 'EOS', 'Egyptian Organization for Standardization and Quality'), (8, 'CHEM', 'Chemistry Administration'), (9, 'EEAA', 'Egyptian Environmental Affairs Agency'),
  (10, 'ENRRA', 'Egyptian Nuclear and Radiological Regulatory Authority'), (11, 'IDA', 'Industrial Development Authority'), (12, 'ICA', 'Industrial Control Authority'),
  (13, 'GAFI', 'General Authority for Investment and Free Zones'), (14, 'SCZONE', 'Suez Canal Economic Zone'), (15, 'TRADE', 'Ministry in charge of foreign trade'),
  (16, 'SECURITY', 'Security authorities'), (17, 'CUSTOMS', 'Egyptian Customs Authority'), (99, 'OTHER', 'Another authority');

create table cst.permit (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  holder_id uuid references core.organizations (organization_id),
  authority text not null references cst.permit_authority (code),
  authority_name text check (length(authority_name) between 1 and 200),
  kind text not null check (kind in ('IMPORT', 'EXPORT', 'PRODUCT', 'GOODS', 'EXEMPTION', 'OTHER')),
  permit_no text not null check (length(permit_no) between 1 and 100),
  issued_on date not null,
  valid_until date,
  document_ref text not null check (length(document_ref) between 1 and 200),
  covers text check (length(covers) <= 500),
  item_code text check (length(item_code) <= 100),
  quantity numeric(18, 4) check (quantity > 0),
  uom text check (length(uom) between 1 and 20),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  ended_at timestamptz, ended_by uuid, ended_why text check (length(ended_why) between 1 and 1000),
  check (valid_until >= issued_on), check ((quantity is null) = (uom is null)), check ((ended_at is null) = (ended_why is null)),
  check (authority <> 'OTHER' or authority_name is not null)
);
comment on table cst.permit is '[Permits and approvals|Customs|permit_no|authority,kind,issued_on,valid_until] A permit or an approval of an authority: who holds it, its paper, its days and what it covers. The own organization holds it when no other holder is named. The permit of a zone for one transaction is in cst.zone_permit.';
create unique index permit_number_key on cst.permit (tenant_id, authority, upper(permit_no), coalesce(upper(item_code), '')) where ended_at is null;
create index permit_holder_idx on cst.permit (holder_id);
create index permit_authority_idx on cst.permit (authority);

create table cst.permit_use (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  permit_id uuid not null references cst.permit (id),
  shipment_line_id uuid not null references ops.shipment_line (id) on delete cascade,
  quantity numeric(18, 4) not null check (quantity > 0),
  request_key uuid not null unique,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  taken_back_at timestamptz, taken_back_by uuid, taken_back_why text check (length(taken_back_why) between 1 and 1000),
  check ((taken_back_at is null) = (taken_back_why is null))
);
comment on table cst.permit_use is '[Goods with an approval|Customs|permit_id|shipment_line_id,quantity,created_at] The exact quantity of a goods line that one approval covers. What is taken back stays in the history.';
create index permit_use_permit_idx on cst.permit_use (permit_id);
create index permit_use_line_idx on cst.permit_use (shipment_line_id);
create index permit_use_tenant_idx on cst.permit_use (tenant_id);

do $do$
declare t text;
begin
  foreach t in array array['cst.permit_authority', 'cst.permit', 'cst.permit_use'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    perform audit.fn_attach(t::regclass);
  end loop;
  foreach t in array array['cst.permit', 'cst.permit_use'] loop
    execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()))', t);
    execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
  end loop;
end $do$;
create policy everyone_reads on cst.permit_authority for select to authenticated using (true);

-- how much of a goods line an authority has approved; releases of goods ask this for every authority they need
create function cst.fn_approved_qty(p_line uuid, p_authority text) returns numeric language sql stable set search_path to '' as $$
  select coalesce(sum(u.quantity), 0) from cst.permit_use u join cst.permit p on p.id = u.permit_id
    where u.shipment_line_id = p_line and p.authority = p_authority and u.taken_back_at is null and p.ended_at is null
$$;
create function cst.fn_line_item(x ops.shipment_line) returns text language sql stable set search_path to '' as $$
  select a.item_code from public.purchase_order_lines a where a.id = ops.fn_line_order(x) union all select a.item_code from public.sales_order_lines a where a.id = ops.fn_line_order(x) limit 1
$$;

create function public.fn_permit_home() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY|SHIPMENTS', 'SEE');
  return jsonb_build_object('organization', v_t, 'may', ops.fn_may('DUTY|SHIPMENTS', 'PREPARE'),
    'authorities', (select jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name) order by a.sort) from cst.permit_authority a),
    'permits', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'authority', p.authority, 'authority_name', p.authority_name, 'kind', p.kind, 'no', p.permit_no, 'issued_on', p.issued_on, 'valid_until', p.valid_until,
        'paper', p.document_ref, 'covers', p.covers, 'item', p.item_code, 'quantity', p.quantity, 'uom', p.uom, 'holder', case when p.holder_id is not null then core.tenant_org(p.holder_id) end, 'holder_name', coalesce(h.legal_name_en, h.legal_name_ar),
        'late', p.valid_until < current_date, 'ended_on', p.ended_at::date, 'ended_why', p.ended_why, 'papers', cst.fn_papers(p.id),
        'uses', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'line', u.shipment_line_id, 'shipment_id', s.id, 'shipment', s.reference, 'item', cst.fn_line_item(x), 'quantity', trim_scale(u.quantity), 'uom', x.uom, 'on', u.created_at::date,
            'by', (select w.full_name from public.users w where w.id = u.created_by), 'back_why', u.taken_back_why) order by u.taken_back_at is not null, u.id desc)
          from cst.permit_use u join ops.shipment_line x on x.id = u.shipment_line_id join public.shipments s on s.id = x.shipment_id where u.permit_id = p.id), '[]'))
      order by p.ended_at is not null, p.valid_until nulls last, p.permit_no) from cst.permit p left join core.organizations h on h.organization_id = p.holder_id where p.tenant_id = v_t), '[]'),
    -- the permits of the zones belong to their customs file and are changed there
    'zones', coalesce((select jsonb_agg(jsonb_build_object('file', z.file_id, 'shipment', s.reference, 'authority', z.authority, 'no', z.permit_no, 'issued_on', z.issued_on, 'valid_until', z.valid_until, 'paper', z.document_ref, 'name', q.name) order by z.issued_on desc, z.permit_no)
      from cst.zone_permit z join cst.customs_file f on f.id = z.file_id join public.shipments s on s.id = f.shipment_id join cst.zone_procedure q on q.no = z.procedure_no where z.tenant_id = v_t), '[]'));
end $$;

create function public.fn_permit_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid; v cst.permit; v_id uuid := nullif(p ->> 'id', '')::uuid; v_holder text := nullif(p ->> 'holder', '');
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY|SHIPMENTS', 'PREPARE');
  if v_id is not null then
    select * into v from cst.permit x where x.id = v_id and x.tenant_id = v_t for update;
    if v.id is null then raise exception 'This permit was not found'; end if;
    if v.ended_at is not null then raise exception 'This permit has ended. Enter the new one.'; end if;
  end if;
  v.authority := nullif(p ->> 'authority', ''); v.kind := nullif(p ->> 'kind', ''); v.permit_no := nullif(btrim(p ->> 'no'), ''); v.issued_on := nullif(p ->> 'issued_on', '')::date; v.valid_until := nullif(p ->> 'valid_until', '')::date;
  v.document_ref := nullif(btrim(p ->> 'paper'), ''); v.covers := nullif(btrim(p ->> 'covers'), ''); v.item_code := nullif(upper(btrim(p ->> 'item')), ''); v.quantity := nullif(p ->> 'quantity', '')::numeric; v.uom := nullif(upper(btrim(p ->> 'uom')), '');
  v.authority_name := case when v.authority = 'OTHER' then nullif(btrim(p ->> 'authority_name'), '') end;
  if v.authority is null or v.kind is null or v.authority = 'OTHER' and v.authority_name is null then raise exception 'Choose the authority and the kind of permit'; end if;
  if v.permit_no is null or v.issued_on is null then raise exception 'Enter the number and the day of the permit'; end if;
  if v.document_ref is null then raise exception 'Enter the paper of the permit'; end if;
  if v.issued_on > ops.fn_today() then raise exception 'The permit cannot be issued in the future'; end if;
  if v.valid_until < v.issued_on then raise exception 'The last day is before the first day'; end if;
  if v.quantity <= 0 or (v.quantity is null) <> (v.uom is null) then raise exception 'Enter the quantity together with its unit'; end if;
  if v.item_code is not null and not exists (select 1 from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = v.item_code) then raise exception 'Choose the goods from the list'; end if;
  if v_holder is not null and v_holder <> core.tenant_org(v_t) then
    select o.organization_id into v.holder_id from core.organization_partners r join core.organizations o on o.org_uid = r.partner_uid where r.organization_uid = core.tenant_org(v_t) and r.partner_uid = v_holder;
    if v.holder_id is null then raise exception 'Choose the holder from your external organizations'; end if;
  else v.holder_id := null; end if;
  if exists (select 1 from cst.permit_use u join ops.shipment_line x on x.id = u.shipment_line_id where u.permit_id = v.id and u.taken_back_at is null and (v.item_code is not null and cst.fn_line_item(x) is distinct from v.item_code or v.uom is not null and x.uom is distinct from v.uom))
    or v.quantity < (select sum(u.quantity) from cst.permit_use u where u.permit_id = v.id and u.taken_back_at is null) then raise exception 'Goods were approved with this permit already. Take them back first.'; end if;
  if v.id is null then
    insert into cst.permit (tenant_id, holder_id, authority, authority_name, kind, permit_no, issued_on, valid_until, document_ref, covers, item_code, quantity, uom)
      values (v_t, v.holder_id, v.authority, v.authority_name, v.kind, v.permit_no, v.issued_on, v.valid_until, v.document_ref, v.covers, v.item_code, v.quantity, v.uom) returning id into v_id;
  else
    update cst.permit set holder_id = v.holder_id, authority = v.authority, authority_name = v.authority_name, kind = v.kind, permit_no = v.permit_no, issued_on = v.issued_on, valid_until = v.valid_until, document_ref = v.document_ref,
      covers = v.covers, item_code = v.item_code, quantity = v.quantity, uom = v.uom, updated_at = now() where id = v.id;
  end if;
  return v_id;
exception
  when unique_violation then raise exception 'A permit with this number is there already';
  when check_violation or foreign_key_violation then raise exception 'Choose the authority and the kind of permit';
end $$;

create function public.fn_permit_end(p_permit uuid, p_why text) returns void language plpgsql security definer set search_path to '' as $$
declare v_t uuid; v cst.permit;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY|SHIPMENTS', 'PREPARE');
  if nullif(btrim(p_why), '') is null then raise exception 'Enter the reason'; end if;
  select * into v from cst.permit x where x.id = p_permit and x.tenant_id = v_t for update;
  if v.id is null then raise exception 'This permit was not found'; end if;
  if v.ended_at is not null then return; end if;
  update cst.permit set ended_at = now(), ended_by = auth.uid(), ended_why = left(btrim(p_why), 1000), updated_at = now() where id = v.id;
end $$;

-- the goods of running shipments that this permit can still cover
create function public.fn_permit_lines(p_permit uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid; v cst.permit;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY|SHIPMENTS', 'SEE');
  select * into v from cst.permit x where x.id = p_permit and x.tenant_id = v_t;
  if v.id is null then raise exception 'This permit was not found'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'shipment', l.reference, 'item', l.item, 'left', trim_scale(l.quantity - l.used), 'uom', l.uom) order by l.reference, l.item, l.id) from (
    select x.id, s.reference, cst.fn_line_item(x) as item, x.quantity, x.uom, cst.fn_approved_qty(x.id, v.authority) as used from ops.shipment_line x join public.shipments s on s.id = x.shipment_id
      where s.tenant_id = v_t and not s.is_request and s.status::text not in ('COMPLETED', 'CANCELLED') and (v.uom is null or x.uom = v.uom) order by s.created_at desc limit 1000) l
    where l.used < l.quantity and (v.item_code is null or l.item = v.item_code)), '[]');
end $$;

create function public.fn_permit_use(p jsonb) returns bigint language plpgsql security definer set search_path to '' as $$
declare v_t uuid; v cst.permit; x ops.shipment_line; v_qty numeric := nullif(p ->> 'quantity', '')::numeric; v_left numeric; v_id bigint; v_key uuid := coalesce(nullif(p ->> 'key', '')::uuid, gen_random_uuid());
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY|SHIPMENTS', 'PREPARE');
  select * into v from cst.permit y where y.id = nullif(p ->> 'permit', '')::uuid and y.tenant_id = v_t for update;
  if v.id is null then raise exception 'This permit was not found'; end if;
  -- the same answer sent twice counts once
  select u.id into v_id from cst.permit_use u where u.request_key = v_key and u.permit_id = v.id;
  if v_id is not null then return v_id; end if;
  if v.ended_at is not null or v.valid_until < current_date then raise exception 'This permit is no longer valid. Enter the new one.'; end if;
  select y.* into x from ops.shipment_line y join public.shipments s on s.id = y.shipment_id where y.id = nullif(p ->> 'line', '')::uuid and s.tenant_id = v_t and not s.is_request and s.status::text <> 'CANCELLED' for update of y;
  if x.id is null then raise exception 'Choose the goods of a shipment'; end if;
  if v_qty is null or v_qty <= 0 then raise exception 'Enter the quantity'; end if;
  if v.item_code is not null and cst.fn_line_item(x) is distinct from v.item_code then raise exception 'This permit is for other goods'; end if;
  if v.uom is not null and x.uom is distinct from v.uom then raise exception 'This permit counts in %, and the goods in %', v.uom, coalesce(x.uom, '—'); end if;
  v_left := x.quantity - cst.fn_approved_qty(x.id, v.authority);
  if v_qty > v_left then raise exception 'Only % of these goods still need an approval of this authority', trim_scale(greatest(v_left, 0)); end if;
  v_left := v.quantity - coalesce((select sum(u.quantity) from cst.permit_use u where u.permit_id = v.id and u.taken_back_at is null), 0);
  if v_qty > v_left then raise exception 'Only % are left on this permit', trim_scale(greatest(v_left, 0)); end if;
  insert into cst.permit_use (tenant_id, permit_id, shipment_line_id, quantity, request_key) values (v_t, v.id, x.id, v_qty, v_key) returning id into v_id;
  return v_id;
end $$;

create function public.fn_permit_use_back(p_use bigint, p_why text) returns void language plpgsql security definer set search_path to '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY|SHIPMENTS', 'PREPARE');
  if nullif(btrim(p_why), '') is null then raise exception 'Enter the reason'; end if;
  if not exists (select 1 from cst.permit_use u where u.id = p_use and u.tenant_id = v_t) then raise exception 'This approval was not found'; end if;
  update cst.permit_use u set taken_back_at = now(), taken_back_by = auth.uid(), taken_back_why = left(btrim(p_why), 1000) where u.id = p_use and u.tenant_id = v_t and u.taken_back_at is null;
end $$;

-- the file of a permit is kept like the other papers of customs
alter table cst.paper drop constraint paper_about_check;
alter table cst.paper add constraint paper_about_check check (about in ('NORM', 'IDA_LICENCE', 'IDA_NEED', 'IDA_CONTENT', 'REGIME_MOVE', 'YEARLY_REPORT', 'SETTLEMENT', 'COST_ADJUSTMENT', 'EXPOSURE_ANSWER', 'GUARANTEE', 'ORDER_SHARE', 'RULE_EXCEPTION', 'CUSTOMS_FILE', 'PERMIT')) not valid;
alter table cst.paper validate constraint paper_about_check;
select pg_temp.change('cst.fn_paper_area(text)', $a$when 'COST_ADJUSTMENT' then 'COST'$a$, $a$when 'COST_ADJUSTMENT' then 'COST' when 'PERMIT' then 'DUTY|SHIPMENTS'$a$);
select pg_temp.change('public.fn_cst_paper_save(jsonb)', $a$when 'CUSTOMS_FILE' then exists$a$, $a$when 'PERMIT' then exists (select 1 from cst.permit n where n.id = v_of and n.tenant_id = v_t)
      when 'CUSTOMS_FILE' then exists$a$);

-- a permit that ends is one of the last days, with its messages; a newer one of the same kind for the same goods takes its place
select pg_temp.change('cst.fn_paper_days(uuid)', $a$  union all select 'IDA_LICENCE',$a$, $a$  union all select 'PERMIT', p.permit_no, p.valid_until from cst.permit p where p.tenant_id = p_tenant and p.ended_at is null and p.valid_until is not null and public.fn_module_on(p_tenant, 'CST')
    and not exists (select 1 from cst.permit n where n.tenant_id = p.tenant_id and n.id <> p.id and n.ended_at is null and (n.authority, n.kind) = (p.authority, p.kind) and n.authority_name is not distinct from p.authority_name and n.holder_id is not distinct from p.holder_id
      and n.item_code is not distinct from p.item_code and coalesce(n.valid_until, 'infinity') > p.valid_until)
  union all select 'IDA_LICENCE',$a$);
select pg_temp.change('cst.fn_last_days_tell(uuid)', $a$when 'CONTRACT' then 'Contract ends'$a$, $a$when 'PERMIT' then 'Permit or approval ends' when 'CONTRACT' then 'Contract ends'$a$);

-- Every open step of the organization that this person may see. Nothing is ticked off here: a step goes when the data shows that it is done, and then it is in "finished" with its day and person.
create function public.fn_open_steps() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); v_customs boolean; v_ships boolean; v_store boolean; v_duty boolean; v_open jsonb; v_done jsonb;
begin
  if auth.uid() is null or v_t is null or not public.fn_has_work() then return null; end if;
  v_customs := public.fn_module_on(v_t, 'CST') and not public.fn_my_module_off('CST');
  v_ships := ops.fn_may('SHIPMENTS|DUTY', 'SEE'); v_duty := v_customs and ops.fn_may('DUTY', 'SEE'); v_store := v_ships or public.fn_can_work_warehouse();
  with s as (select x.id, x.reference, m.code::text as module, x.status::text as status from public.shipments x join public.modules m on m.id = x.module_id
      where x.tenant_id = v_t and not x.is_request and not x.is_test and x.status::text <> 'CANCELLED' and x.module_id <> all (coalesce(public.fn_my_modules_off(), '{}'))),
    f as (select c.*, s.reference || case when exists (select 1 from cst.customs_file y where y.shipment_id = c.shipment_id and y.id <> c.id) then ' / ' || c.part_no else '' end as ref from cst.customs_file c join s on s.id = c.shipment_id where v_duty and c.tenant_id = v_t and c.closed_at is null),
    now as (select distinct on (i.file_id) i.file_id, t.stage from cst.customs_file_item i join f on f.id = i.file_id join cst.file_step t on t.code = i.step where i.status = 'OPEN' order by i.file_id, t.sort),
    a (kind, step, team, ref, detail, due, page, of) as (
      select 'STORE', n.kind, 'WAREHOUSE', s.reference, null, (select max(q.planned_at)::date from ops.milestone q where q.shipment_id = s.id and q.event_code = case n.kind when 'LOAD' then 'SHIPPER_LOADED' else 'ARRIVAL' end), 'WAREHOUSE', s.id::text
        from s cross join lateral ops.fn_next_step(s.id) n where v_store and s.module in ('LIN', 'LOU') and s.status <> 'COMPLETED' and n.state = 'OPEN'
      union all select 'STORE', 'RECEIVE', 'WAREHOUSE', s.reference, null, null, 'WAREHOUSE', s.id::text from s join ops.warehouse_work w on w.shipment_id = s.id where v_store and s.module = 'LIN' and w.done_at is not null and not w.from_before and goods_services.fn_receipt_waits(s.id)
      union all select 'STORE', 'RELEASE', 'LOGISTICS', s.reference, null, null, 'SHIPMENT', s.id::text from s cross join lateral ops.fn_next_step(s.id) n where v_ships and not v_customs and s.module in ('FIN', 'FOU') and s.status <> 'COMPLETED' and n.state = 'OPEN'
      union all select 'BACK', c ->> 'kind', 'LOGISTICS', s.reference, concat_ws(' · ', c ->> 'title', c ->> 'why'), null, 'SHIPMENT', s.id::text
        from s cross join lateral jsonb_array_elements(cst.fn_checks_of(s.id)) c where v_customs and v_ships and s.status <> 'COMPLETED' and c ->> 'state' = 'BACK'
          and exists (select 1 from cst.data_check d where d.tenant_id = v_t and not d.ok)
      union all select 'FILE', case when f.route is null then 'ROUTE' else 'REVIEW' end, 'CUSTOMS', f.ref, null, f.due_on, 'FILE', f.id::text from f where f.route is null or f.review = 'ASKED' or f.verdict = 'PENDING' and f.review is null
      union all select 'FILE', 'ZONE_PERMIT', 'CUSTOMS', f.ref, null, f.due_on, 'FILE', f.id::text from f where (cst.fn_is_zone(f.from_place) or cst.fn_is_zone(f.to_place)) and not (select x.submitted from cst.fn_file_facts(f.id) x)
        and not exists (select 1 from cst.zone_permit z where z.file_id = f.id and (z.valid_until is null or z.valid_until >= current_date))
      union all select 'ITEM', i.step, case t.who when 'BROKER' then 'CUSTOMS' else t.who end, f.ref, null, f.due_on, 'FILE', f.id::text from f join now n on n.file_id = f.id join cst.customs_file_item i on i.file_id = f.id and i.status = 'OPEN' join cst.file_step t on t.code = i.step and t.stage = n.stage
      union all select 'DAY', l.kind, case when l.kind in ('CLAIM', 'GUARANTEE', 'RENEWAL', 'DEFERRAL', 'SETTLEMENT', 'COST_ADJUSTMENT', 'YEAR_CLOSE', 'PERIOD_CLOSE', 'PROGRAMME') then 'FINANCE' when l.kind = 'CONTRACT' then 'LOGISTICS' else 'CUSTOMS' end, l.what, null, l.due, 'DAY', l.kind
        from cst.fn_last_days(v_t) l where (v_duty or l.kind = 'CONTRACT' and v_ships) and l.due <= current_date + 30)
  select coalesce(jsonb_agg(jsonb_build_object('kind', a.kind, 'step', a.step, 'team', a.team, 'ref', a.ref, 'detail', a.detail, 'due', a.due, 'page', a.page, 'of', a.of) order by a.due nulls last, a.ref, a.kind, a.step), '[]') into v_open from (select * from a order by a.due nulls last, a.ref, a.kind, a.step limit 2000) a;
  with s as (select x.id, x.reference from public.shipments x where x.tenant_id = v_t and not x.is_test and x.module_id <> all (coalesce(public.fn_my_modules_off(), '{}'))),
    d (kind, step, team, ref, detail, at, by, page, of) as (
      select 'ITEM', i.step, case t.who when 'BROKER' then 'CUSTOMS' else t.who end, s.reference, i.reference, i.done_at, i.done_by, 'FILE', c.id::text from cst.customs_file_item i join cst.customs_file c on c.id = i.file_id join s on s.id = c.shipment_id join cst.file_step t on t.code = i.step where v_duty and i.status <> 'OPEN' and i.done_at > now() - interval '90 days'
      union all select 'CHECK', k.kind, 'CUSTOMS', coalesce((select s.reference from s where s.id::text = k.subject), (select s.reference from cst.acid q join s on s.id = q.shipment_id where q.id::text = k.subject), (select s.reference from ops.commercial_invoice q join s on s.id = q.shipment_id where q.id::text = k.subject), nullif(split_part(k.subject, ' ', 2), '')), null, k.checked_at, k.checked_by, null, null
        from cst.data_check k where v_duty and k.tenant_id = v_t and k.ok and k.checked_at > now() - interval '90 days'
      union all select 'STORE', w.kind, 'WAREHOUSE', s.reference, null, w.done_at, w.done_by, 'WAREHOUSE', s.id::text from ops.warehouse_work w join s on s.id = w.shipment_id where v_store and w.done_at > now() - interval '90 days'
      union all select 'PERMIT', case when p.ended_at is null then 'ENTERED' else 'ENDED' end, 'CUSTOMS', p.permit_no, p.ended_why, coalesce(p.ended_at, p.created_at), coalesce(p.ended_by, p.created_by), 'PERMIT', p.id::text from cst.permit p where v_customs and v_ships and p.tenant_id = v_t and coalesce(p.ended_at, p.created_at) > now() - interval '90 days')
  select coalesce(jsonb_agg(jsonb_build_object('kind', d.kind, 'step', d.step, 'team', d.team, 'ref', d.ref, 'detail', d.detail, 'at', d.at, 'by', (select u.full_name from public.users u where u.id = d.by), 'page', d.page, 'of', d.of) order by d.at desc, d.ref, d.step), '[]') into v_done from (select * from d order by d.at desc, d.ref, d.step limit 500) d;
  return jsonb_build_object('open', v_open, 'done', v_done, 'permits', v_customs and v_ships);
end $$;

revoke all on function cst.fn_approved_qty(uuid, text), cst.fn_line_item(ops.shipment_line) from public, anon, authenticated;
revoke all on function public.fn_open_steps(), public.fn_permit_home(), public.fn_permit_save(jsonb), public.fn_permit_end(uuid, text), public.fn_permit_lines(uuid), public.fn_permit_use(jsonb), public.fn_permit_use_back(bigint, text) from public, anon;
grant execute on function public.fn_open_steps(), public.fn_permit_home(), public.fn_permit_save(jsonb), public.fn_permit_end(uuid, text), public.fn_permit_lines(uuid), public.fn_permit_use(jsonb), public.fn_permit_use_back(bigint, text) to authenticated;

select public.fn_app_change_note('Open steps', 'The page OPEN STEPS shows in one list what every team has to do now: goods to unload, load or receive, data that Customs sent back, papers and tasks of the customs files, and last days within 30 days. A step leaves the list when the data shows that it is done, and stays under FINISHED for 90 days with its day and person.');
select public.fn_app_change_note('Permits and approvals', 'The tab PERMITS on the page OPEN STEPS keeps the permits and approvals of 17 authorities for goods of every industry: holder, paper, days and what they cover. An approval is given to exact quantities of the goods of a shipment, and the app warns before a permit ends.');
