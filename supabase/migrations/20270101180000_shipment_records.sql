set local lock_timeout = '3s';
-- What the tabs of a shipment still had nowhere to keep (docs/adr/0095): the content of each package, how the customs value is built, the answer of each
-- authority, inspections and samples, the value customs accepted, and disputes. A line is never deleted: it is removed with a reason and stays in the history.

create table ops.packing_row (
  id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), shipment_id uuid not null references public.shipments (id) on delete cascade,
  packing_list_no text check (length(packing_list_no) <= 100), package_no text not null check (length(package_no) <= 100), packages integer not null check (packages > 0),
  package_kind text not null check (package_kind in ('CARTON', 'BOX', 'BAG', 'BALE', 'BUNDLE', 'ROLL', 'PALLET', 'CRATE', 'DRUM', 'CAN', 'CYLINDER', 'IBC', 'BULK', 'UNPACKED', 'OTHER')),
  shipment_line_id uuid not null references ops.shipment_line (id) on delete cascade, quantity numeric(18,4) not null check (quantity > 0), net_kg numeric(18,3) check (net_kg >= 0), gross_kg numeric(18,3) check (gross_kg >= net_kg),
  container_no text check (length(container_no) <= 30), note text check (length(note) <= 1000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid, removed_why text check (length(removed_why) <= 1000), check ((removed_at is null) = (removed_why is null))
);
comment on table ops.packing_row is '[Packing list lines|Logistics|id|package_no,packages,package_kind,quantity,container_no] Which goods are in which package and container of a shipment.';

create table cst.valuation (
  id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), shipment_id uuid not null references public.shipments (id) on delete cascade, declaration_id uuid not null references cst.declaration (id) on delete cascade,
  method smallint not null check (method between 1 and 6), method_why text check (length(method_why) <= 1000),
  price numeric(18,2) not null check (price >= 0), freight numeric(18,2) not null default 0 check (freight >= 0), insurance numeric(18,2) not null default 0 check (insurance >= 0), packing numeric(18,2) not null default 0 check (packing >= 0),
  assists numeric(18,2) not null default 0 check (assists >= 0), royalties numeric(18,2) not null default 0 check (royalties >= 0), commissions numeric(18,2) not null default 0 check (commissions >= 0), other_additions numeric(18,2) not null default 0 check (other_additions >= 0),
  discounts numeric(18,2) not null default 0 check (discounts >= 0), other_deductions numeric(18,2) not null default 0 check (other_deductions >= 0),
  total numeric(18,2) generated always as (price + freight + insurance + packing + assists + royalties + commissions + other_additions - discounts - other_deductions) stored check (total >= 0),
  document_ref text check (length(document_ref) <= 200), note text check (length(note) <= 1000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid, removed_why text check (length(removed_why) <= 1000), check ((removed_at is null) = (removed_why is null)), check (method = 1 or method_why is not null)
);
comment on table cst.valuation is '[Customs valuations|Customs|id|method,price,total] How the customs value of a declaration is built: the method, the price, what is added and what is taken off, in the currency of the declaration.';
create unique index valuation_once on cst.valuation (declaration_id) where removed_at is null;

create table cst.approval (
  id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), shipment_id uuid not null references public.shipments (id) on delete cascade,
  authority text not null references cst.permit_authority (code), authority_name text check (length(authority_name) <= 200), status text not null check (status in ('ASKED', 'GRANTED', 'REFUSED', 'NOT_NEEDED')),
  number text check (length(number) <= 100), asked_on date, answered_on date check (answered_on >= asked_on), valid_until date, note text check (length(note) <= 1000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid, removed_why text check (length(removed_why) <= 1000), check ((removed_at is null) = (removed_why is null)),
  check (status <> 'GRANTED' or number is not null), check (status not in ('REFUSED', 'NOT_NEEDED') or note is not null), check (authority <> 'OTHER' or authority_name is not null)
);
comment on table cst.approval is '[Regulatory approvals|Customs|id|authority,status,number,valid_until] What each authority answered for a shipment.';
create unique index approval_once on cst.approval (shipment_id, authority, upper(coalesce(authority_name, ''))) where removed_at is null;

create table cst.inspection (
  id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), shipment_id uuid not null references public.shipments (id) on delete cascade,
  kind text not null check (kind in ('INSPECTION', 'SAMPLE')), authority text not null references cst.permit_authority (code), happened_on date not null, place text check (length(place) <= 200),
  result text not null check (result in ('OPEN', 'PASSED', 'CONDITIONS', 'FAILED')), samples integer check (samples > 0), laboratory text check (length(laboratory) <= 200), answered_on date check (answered_on >= happened_on),
  reference text check (length(reference) <= 200), note text check (length(note) <= 1000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid, removed_why text check (length(removed_why) <= 1000), check ((removed_at is null) = (removed_why is null)),
  check ((kind = 'SAMPLE') = (samples is not null)), check (result not in ('CONDITIONS', 'FAILED') or note is not null)
);
comment on table cst.inspection is '[Inspections and samples|Customs|id|kind,authority,happened_on,result] Inspections of a shipment and samples taken from it, with the answer of the laboratory.';

create table cst.accepted_value (
  id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), shipment_id uuid not null references public.shipments (id) on delete cascade, line_id uuid not null references cst.declaration_line (id) on delete cascade,
  value numeric(18,2) not null check (value >= 0), accepted_on date not null, reference text check (length(reference) <= 200), note text check (length(note) <= 1000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid, removed_why text check (length(removed_why) <= 1000), check ((removed_at is null) = (removed_why is null))
);
comment on table cst.accepted_value is '[Accepted customs values|Customs|id|value,accepted_on] The value customs accepted for a declaration line, beside the one that was declared.';
create unique index accepted_value_once on cst.accepted_value (line_id) where removed_at is null;

create table cst.dispute (
  id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), shipment_id uuid not null references public.shipments (id) on delete cascade, line_id uuid references cst.declaration_line (id) on delete set null,
  about text not null check (about in ('VALUE', 'HS_CODE', 'ORIGIN', 'QUANTITY', 'TREATMENT', 'PENALTY', 'OTHER')), subject text not null check (length(subject) <= 1000), amount numeric(18,2) check (amount >= 0), currency text references md.cur (cur_code) on update cascade,
  opened_on date not null, reference text check (length(reference) <= 200), status text not null check (status in ('OPEN', 'WON', 'LOST', 'SETTLED')), closed_on date check (closed_on >= opened_on), outcome text check (length(outcome) <= 1000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  removed_at timestamptz, removed_by uuid, removed_why text check (length(removed_why) <= 1000), check ((removed_at is null) = (removed_why is null)),
  check ((amount is null) = (currency is null)), check ((status = 'OPEN') = (closed_on is null)), check (status = 'OPEN' or outcome is not null)
);
comment on table cst.dispute is '[Customs disputes|Customs|id|about,subject,status,opened_on] A disagreement with customs about the value, the HS code, the origin or another point of a shipment.';

do $$ declare x text; begin
  foreach x in array array['ops.packing_row', 'cst.valuation', 'cst.approval', 'cst.inspection', 'cst.accepted_value', 'cst.dispute'] loop
    execute format('alter table %s enable row level security; revoke all on %1$s from public, anon, authenticated; grant select on %1$s to authenticated;
      create policy tenant_read on %1$s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()));
      create policy "managers: read" on %1$s as restrictive for select to authenticated using ((select public.fn_is_manager()));
      create index %2$s_shipment_idx on %1$s (shipment_id); create index %2$s_tenant_idx on %1$s (tenant_id)', x, split_part(x, '.', 2));
    if x like 'cst.%' then execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', x); end if;
    perform audit.fn_attach(x);
  end loop;
end $$;
create index packing_row_line_idx on ops.packing_row (shipment_line_id);
create index valuation_declaration_idx on cst.valuation (declaration_id);
create index accepted_value_line_idx on cst.accepted_value (line_id);
create index dispute_line_idx on cst.dispute (line_id);
create index dispute_currency_idx on cst.dispute (currency);
create index approval_authority_idx on cst.approval (authority);
create index inspection_authority_idx on cst.inspection (authority);

-- ---------- writing ----------
-- v holds only the boxes that were filled in. Every one of them writes the whole line: an id that is not there yet is a new line
create function ops.fn_packing_write(v jsonb, s public.shipments) returns boolean language plpgsql set search_path to '' as $$
declare x ops.shipment_line; v_n numeric := (v ->> 'quantity')::numeric; v_rest numeric;
begin
  select * into x from ops.shipment_line l where l.id = (v ->> 'line')::uuid and l.shipment_id = s.id;
  if x.id is null then raise exception 'Choose the goods of this shipment'; end if;
  if v ->> 'package_no' is null then raise exception 'Enter the numbers of the packages'; end if;
  if coalesce((v ->> 'packages')::numeric, 0) <= 0 or v_n is null or v_n <= 0 then raise exception 'Enter the number of packages and the quantity in them'; end if;
  if (v ->> 'gross_kg')::numeric < (v ->> 'net_kg')::numeric then raise exception 'The gross weight is less than the net weight'; end if;
  select x.quantity - coalesce(sum(r.quantity), 0) into v_rest from ops.packing_row r where r.shipment_line_id = x.id and r.removed_at is null and r.id <> (v ->> 'id')::uuid;
  if v_n > v_rest then raise exception 'The packing list holds more than the shipment: % % are left', trim_scale(greatest(v_rest, 0)), coalesce(x.uom, ''); end if;
  insert into ops.packing_row as t (id, tenant_id, shipment_id, packing_list_no, package_no, packages, package_kind, shipment_line_id, quantity, net_kg, gross_kg, container_no, note)
    values ((v ->> 'id')::uuid, s.tenant_id, s.id, left(v ->> 'packing_list_no', 100), left(v ->> 'package_no', 100), (v ->> 'packages')::integer, coalesce(v ->> 'package_kind', 'CARTON'), x.id, v_n, (v ->> 'net_kg')::numeric, (v ->> 'gross_kg')::numeric, left(upper(v ->> 'container_no'), 30), left(v ->> 'note', 1000))
    on conflict (id) do update set packing_list_no = excluded.packing_list_no, package_no = excluded.package_no, packages = excluded.packages, package_kind = excluded.package_kind, shipment_line_id = excluded.shipment_line_id, quantity = excluded.quantity, net_kg = excluded.net_kg,
      gross_kg = excluded.gross_kg, container_no = excluded.container_no, note = excluded.note, updated_at = now() where t.shipment_id = s.id and t.removed_at is null;
  return found;
end $$;
create function cst.fn_valuation_write(v jsonb, s public.shipments) returns boolean language plpgsql set search_path to '' as $$
declare d cst.declaration; m smallint := coalesce(v ->> 'method', '1')::smallint;
begin
  select * into d from cst.declaration q where q.id = (v ->> 'declaration')::uuid and q.shipment_id = s.id and q.status <> 'CANCELLED';
  if d.id is null then raise exception 'Choose the declaration'; end if;
  if (v ->> 'price') is null then raise exception 'Enter the price of the goods'; end if;
  if m > 1 and v ->> 'method_why' is null then raise exception 'Say why the methods before this one do not apply'; end if;
  if exists (select 1 from cst.valuation o where o.declaration_id = d.id and o.removed_at is null and o.id <> (v ->> 'id')::uuid) then raise exception 'This declaration has its valuation already. Change that one'; end if;
  insert into cst.valuation as t (id, tenant_id, shipment_id, declaration_id, method, method_why, price, freight, insurance, packing, assists, royalties, commissions, other_additions, discounts, other_deductions, document_ref, note)
    values ((v ->> 'id')::uuid, s.tenant_id, s.id, d.id, m, case when m > 1 then left(v ->> 'method_why', 1000) end, (v ->> 'price')::numeric, coalesce((v ->> 'freight')::numeric, 0), coalesce((v ->> 'insurance')::numeric, 0), coalesce((v ->> 'packing')::numeric, 0), coalesce((v ->> 'assists')::numeric, 0),
      coalesce((v ->> 'royalties')::numeric, 0), coalesce((v ->> 'commissions')::numeric, 0), coalesce((v ->> 'other_additions')::numeric, 0), coalesce((v ->> 'discounts')::numeric, 0), coalesce((v ->> 'other_deductions')::numeric, 0), left(v ->> 'document_ref', 200), left(v ->> 'note', 1000))
    on conflict (id) do update set declaration_id = excluded.declaration_id, method = excluded.method, method_why = excluded.method_why, price = excluded.price, freight = excluded.freight, insurance = excluded.insurance, packing = excluded.packing, assists = excluded.assists, royalties = excluded.royalties,
      commissions = excluded.commissions, other_additions = excluded.other_additions, discounts = excluded.discounts, other_deductions = excluded.other_deductions, document_ref = excluded.document_ref, note = excluded.note, updated_at = now() where t.shipment_id = s.id and t.removed_at is null;
  return found;
end $$;
create function cst.fn_approval_write(v jsonb, s public.shipments) returns boolean language plpgsql set search_path to '' as $$
declare v_state text := coalesce(v ->> 'status', 'ASKED');
begin
  if not exists (select 1 from cst.permit_authority a where a.code = v ->> 'authority') then raise exception 'Choose the authority'; end if;
  if v ->> 'authority' = 'OTHER' and v ->> 'authority_name' is null then raise exception 'Enter the name of the authority'; end if;
  if v_state = 'GRANTED' and v ->> 'number' is null then raise exception 'Enter the number of the approval'; end if;
  if v_state in ('REFUSED', 'NOT_NEEDED') and v ->> 'note' is null then raise exception 'Enter the reason'; end if;
  if exists (select 1 from cst.approval o where o.shipment_id = s.id and o.removed_at is null and o.id <> (v ->> 'id')::uuid and o.authority = v ->> 'authority' and (o.authority <> 'OTHER' or upper(o.authority_name) = upper(v ->> 'authority_name'))) then raise exception 'This authority has its line already. Change that one'; end if;
  insert into cst.approval as t (id, tenant_id, shipment_id, authority, authority_name, status, number, asked_on, answered_on, valid_until, note)
    values ((v ->> 'id')::uuid, s.tenant_id, s.id, v ->> 'authority', case when v ->> 'authority' = 'OTHER' then left(v ->> 'authority_name', 200) end, v_state, left(v ->> 'number', 100), (v ->> 'asked_on')::date, (v ->> 'answered_on')::date, (v ->> 'valid_until')::date, left(v ->> 'note', 1000))
    on conflict (id) do update set authority = excluded.authority, authority_name = excluded.authority_name, status = excluded.status, number = excluded.number, asked_on = excluded.asked_on, answered_on = excluded.answered_on, valid_until = excluded.valid_until, note = excluded.note, updated_at = now()
      where t.shipment_id = s.id and t.removed_at is null;
  return found;
end $$;
create function cst.fn_inspection_write(v jsonb, s public.shipments) returns boolean language plpgsql set search_path to '' as $$
declare v_kind text := coalesce(v ->> 'what', 'INSPECTION'); v_result text := coalesce(v ->> 'result', 'OPEN');
begin
  if v ->> 'happened_on' is null or (v ->> 'happened_on')::date > public.fn_today() then raise exception 'Enter the day it happened, today or before'; end if;
  if v_kind = 'SAMPLE' and coalesce((v ->> 'samples')::integer, 0) <= 0 then raise exception 'Enter how many samples were taken'; end if;
  if v_result in ('CONDITIONS', 'FAILED') and v ->> 'note' is null then raise exception 'Enter what was found'; end if;
  insert into cst.inspection as t (id, tenant_id, shipment_id, kind, authority, happened_on, place, result, samples, laboratory, answered_on, reference, note)
    values ((v ->> 'id')::uuid, s.tenant_id, s.id, v_kind, coalesce(v ->> 'authority', 'CUSTOMS'), (v ->> 'happened_on')::date, left(v ->> 'place', 200), v_result, case when v_kind = 'SAMPLE' then (v ->> 'samples')::integer end, case when v_kind = 'SAMPLE' then left(v ->> 'laboratory', 200) end, (v ->> 'answered_on')::date,
      left(v ->> 'reference', 200), left(v ->> 'note', 1000))
    on conflict (id) do update set kind = excluded.kind, authority = excluded.authority, happened_on = excluded.happened_on, place = excluded.place, result = excluded.result, samples = excluded.samples, laboratory = excluded.laboratory, answered_on = excluded.answered_on, reference = excluded.reference, note = excluded.note,
      updated_at = now() where t.shipment_id = s.id and t.removed_at is null;
  return found;
end $$;
create function cst.fn_accepted_write(v jsonb, s public.shipments) returns boolean language plpgsql set search_path to '' as $$
declare v_line uuid;
begin
  select l.id into v_line from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = (v ->> 'line')::uuid and d.shipment_id = s.id and d.status <> 'CANCELLED';
  if v_line is null then raise exception 'Choose the line of the declaration'; end if;
  if (v ->> 'value') is null then raise exception 'Enter the value customs accepted'; end if;
  if coalesce((v ->> 'accepted_on')::date, public.fn_today()) > public.fn_today() then raise exception 'Enter the day it happened, today or before'; end if;
  if exists (select 1 from cst.accepted_value o where o.line_id = v_line and o.removed_at is null and o.id <> (v ->> 'id')::uuid) then raise exception 'This line has its accepted value already. Change that one'; end if;
  insert into cst.accepted_value as t (id, tenant_id, shipment_id, line_id, value, accepted_on, reference, note)
    values ((v ->> 'id')::uuid, s.tenant_id, s.id, v_line, (v ->> 'value')::numeric, coalesce((v ->> 'accepted_on')::date, public.fn_today()), left(v ->> 'reference', 200), left(v ->> 'note', 1000))
    on conflict (id) do update set line_id = excluded.line_id, value = excluded.value, accepted_on = excluded.accepted_on, reference = excluded.reference, note = excluded.note, updated_at = now() where t.shipment_id = s.id and t.removed_at is null;
  return found;
end $$;
create function cst.fn_dispute_write(v jsonb, s public.shipments) returns boolean language plpgsql set search_path to '' as $$
declare v_line uuid; v_state text := coalesce(v ->> 'status', 'OPEN'); v_from date := coalesce((v ->> 'opened_on')::date, public.fn_today()); v_cur text;
begin
  if v ->> 'line' is not null then
    select l.id into v_line from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = (v ->> 'line')::uuid and d.shipment_id = s.id;
    if v_line is null then raise exception 'Choose the line of the declaration'; end if;
  end if;
  if v ->> 'subject' is null then raise exception 'Say what the dispute is about'; end if;
  if v_state <> 'OPEN' and v ->> 'outcome' is null then raise exception 'Enter how the dispute ended'; end if;
  if v ->> 'amount' is not null then v_cur := coalesce(upper(v ->> 'currency'), 'EGP'); end if;
  if v_cur is not null and not exists (select 1 from md.cur c where c.cur_code = v_cur) then raise exception 'This currency is not in the list'; end if;
  insert into cst.dispute as t (id, tenant_id, shipment_id, line_id, about, subject, amount, currency, opened_on, reference, status, closed_on, outcome)
    values ((v ->> 'id')::uuid, s.tenant_id, s.id, v_line, coalesce(v ->> 'about', 'OTHER'), left(v ->> 'subject', 1000), (v ->> 'amount')::numeric, v_cur, v_from, left(v ->> 'reference', 200), v_state, case when v_state <> 'OPEN' then greatest(coalesce((v ->> 'closed_on')::date, public.fn_today()), v_from) end, case when v_state <> 'OPEN' then left(v ->> 'outcome', 1000) end)
    on conflict (id) do update set line_id = excluded.line_id, about = excluded.about, subject = excluded.subject, amount = excluded.amount, currency = excluded.currency, opened_on = excluded.opened_on, reference = excluded.reference, status = excluded.status, closed_on = excluded.closed_on, outcome = excluded.outcome,
      updated_at = now() where t.shipment_id = s.id and t.removed_at is null;
  return found;
end $$;

-- one line of one of these lists: SAVE writes it, REMOVE takes it out with a reason. The page gives the id, so that a second press writes nothing twice
create function public.fn_shipment_record_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); k text := p ->> 'kind'; s public.shipments; v_id uuid := (v ->> 'id')::uuid; v_done boolean; v_table text;
begin
  v_table := case k when 'PACKING' then 'ops.packing_row' when 'VALUATION' then 'cst.valuation' when 'APPROVAL' then 'cst.approval' when 'INSPECTION' then 'cst.inspection' when 'ACCEPTED' then 'cst.accepted_value' when 'DISPUTE' then 'cst.dispute' end;
  if v_table is null or v_id is null then raise exception 'Unknown step'; end if;
  if k = 'PACKING' then perform ops.fn_need_work('SHIPMENTS', 'PREPARE'); else perform cst.fn_work_tenant('DUTY', 'PREPARE'); end if;
  select * into s from public.shipments x where x.id = (v ->> 'shipment')::uuid and x.tenant_id = public.current_tenant_id() for update;
  if s.id is null or public.fn_shipment_module_off(s.id) then raise exception 'Shipment not found'; end if;
  if s.is_request then raise exception 'A shipping request has no such list yet'; end if;
  if 'CANCELLED' in (s.status::text, s.flow_status::text) then raise exception 'This shipment is cancelled'; end if;
  if k = 'PACKING' and ops.fn_file_closed(s.id) then raise exception 'The file of this shipment is closed. Open it again first.'; end if;
  if v ->> 'action' = 'REMOVE' then
    if v ->> 'note' is null then raise exception 'Enter the reason'; end if;
    execute format('update %s t set removed_at = coalesce(t.removed_at, now()), removed_by = coalesce(t.removed_by, auth.uid()), removed_why = coalesce(t.removed_why, left($3, 1000)) where t.id = $1 and t.shipment_id = $2 returning true', v_table) into v_done using v_id, s.id, v ->> 'note';
    if v_done is null then raise exception 'This line was not found'; end if;
    return v_id;
  elsif v ->> 'action' is distinct from 'SAVE' then raise exception 'Unknown step'; end if;
  v_done := case k when 'PACKING' then ops.fn_packing_write(v, s) when 'VALUATION' then cst.fn_valuation_write(v, s) when 'APPROVAL' then cst.fn_approval_write(v, s) when 'INSPECTION' then cst.fn_inspection_write(v, s) when 'ACCEPTED' then cst.fn_accepted_write(v, s) else cst.fn_dispute_write(v, s) end;
  if not v_done then raise exception 'This line was removed and stays as it is. Enter a new one'; end if;
  return v_id;
end $$;

-- ---------- reading ----------
-- the declaration lines of a shipment, with what was declared and what customs accepted
create function cst.fn_declared_lines(p_shipment uuid) returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'declaration', d.id, 'no', concat_ws(' / ', coalesce(d.declaration_no, '—'), l.line_no), 'item', l.item_code, 'name', l.description, 'hs', l.hs_code, 'origin', l.origin_country, 'quantity', trim_scale(l.quantity), 'uom', l.uom, 'value', l.customs_value, 'currency', d.currency,
      'purpose', g.name_en, 'treatment', l.treatment, 'accepted_id', a.id, 'accepted', a.value, 'accepted_on', a.accepted_on, 'reference', a.reference, 'note', a.note) order by d.created_at, d.id, l.line_no), '[]')
  from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id left join cst.import_purpose g on g.code = l.import_purpose left join cst.accepted_value a on a.line_id = l.id and a.removed_at is null where d.shipment_id = p_shipment and d.status <> 'CANCELLED'
$$;
-- supplier and manufacturer of the goods, and why they are imported
create function cst.fn_tab_sources(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'item', cst.fn_line_item(x), 'name', coalesce(p.description_en, o.description_en), 'order', r.order_no, 'supplier', ops.fn_org_name(r.party_organization_id), 'maker', (select coalesce(m.trade_name_en, m.legal_name_en, m.org_uid) from core.organizations m where m.org_uid = g.manufacturer_partner_uid),
      'maker_no', g.manufacturer_part_no, 'origin', g.default_origin_country, 'purpose', (select min(i.name_en) from cst.declaration_line l join cst.import_purpose i on i.code = l.import_purpose where l.shipment_line_id = x.id)) order by x.created_at, x.id)
    from ops.shipment_line x left join public.purchase_order_lines p on p.id = ops.fn_line_order(x) left join public.purchase_orders r on r.id = p.order_id left join public.sales_order_lines o on o.id = ops.fn_line_order(x)
      left join goods_services.goods_services g on g.organization_uid = core.tenant_org(s.tenant_id) and g.item_code = cst.fn_line_item(x) where x.shipment_id = s.id), '[]'))
$$;
create function cst.fn_tab_packing(s public.shipments, p_customs boolean) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('may', ops.fn_may('SHIPMENTS', 'PREPARE') and not coalesce(ops.fn_file_closed(s.id), false), 'rows', case when p_customs then cst.fn_checks_of(s.id) else '[]' end,
    'packs', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'packing_list_no', r.packing_list_no, 'package_no', r.package_no, 'packages', r.packages, 'package_kind', r.package_kind, 'line', r.shipment_line_id, 'item', cst.fn_line_item(x), 'quantity', trim_scale(r.quantity), 'uom', x.uom, 'net_kg', trim_scale(r.net_kg), 'gross_kg', trim_scale(r.gross_kg), 'container_no', r.container_no, 'note', r.note) order by r.created_at, r.id)
      from ops.packing_row r join ops.shipment_line x on x.id = r.shipment_line_id where r.shipment_id = s.id and r.removed_at is null), '[]'),
    'goods', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'item', cst.fn_line_item(x), 'quantity', trim_scale(x.quantity), 'uom', x.uom, 'packed', trim_scale(coalesce((select sum(r.quantity) from ops.packing_row r where r.shipment_line_id = x.id and r.removed_at is null), 0))) order by x.created_at, x.id) from ops.shipment_line x where x.shipment_id = s.id), '[]'),
    'containers', coalesce((select jsonb_agg(distinct u.container_no) from ops.consignment_unit u where u.shipment_id = s.id and u.container_no is not null), '[]'))
$$;
create function cst.fn_tab_values(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'rows', cst.fn_declared_lines(s.id),
    'values', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'declaration', d.id, 'no', d.declaration_no, 'currency', d.currency, 'method', w.method, 'method_why', w.method_why, 'price', w.price, 'freight', w.freight, 'insurance', w.insurance, 'packing', w.packing, 'assists', w.assists, 'royalties', w.royalties, 'commissions', w.commissions,
        'other_additions', w.other_additions, 'discounts', w.discounts, 'other_deductions', w.other_deductions, 'total', w.total, 'declared', (select coalesce(sum(l.customs_value), 0) from cst.declaration_line l where l.declaration_id = d.id), 'document_ref', w.document_ref, 'note', w.note) order by w.created_at, w.id)
      from cst.valuation w join cst.declaration d on d.id = w.declaration_id where w.shipment_id = s.id and w.removed_at is null and d.status <> 'CANCELLED'), '[]'),
    'corrections', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'no', d.declaration_no, 'kind', c.kind, 'paper', c.authority_ref, 'on', c.authority_on, 'reason', c.reason, 'accepted', c.accepted) order by c.asked_at, c.id) from cst.declaration_correction c join cst.declaration d on d.id = c.declaration_id where d.shipment_id = s.id), '[]'))
$$;
create function cst.fn_tab_asked(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'authorities', (select jsonb_agg(jsonb_build_object('value', a.code, 'label', a.code || ' · ' || a.name) order by a.sort) from cst.permit_authority a),
    'asked', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'authority', q.authority, 'authority_name', q.authority_name, 'name', coalesce(q.authority_name, a.name), 'status', q.status, 'late', q.status = 'GRANTED' and q.valid_until < public.fn_today(), 'number', q.number, 'asked_on', q.asked_on, 'answered_on', q.answered_on, 'valid_until', q.valid_until, 'note', q.note) order by a.sort, q.created_at)
      from cst.approval q join cst.permit_authority a on a.code = q.authority where q.shipment_id = s.id and q.removed_at is null), '[]'))
$$;
create function cst.fn_tab_inspections(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'authorities', (select jsonb_agg(jsonb_build_object('value', a.code, 'label', a.code || ' · ' || a.name) order by a.sort) from cst.permit_authority a), 'lines', cst.fn_declared_lines(s.id),
    'inspections', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'what', q.kind, 'authority', q.authority, 'happened_on', q.happened_on, 'place', q.place, 'result', q.result, 'samples', q.samples, 'laboratory', q.laboratory, 'answered_on', q.answered_on, 'reference', q.reference, 'note', q.note) order by q.happened_on, q.created_at)
      from cst.inspection q where q.shipment_id = s.id and q.removed_at is null), '[]'))
$$;
-- goods under customs control, drawback that can still be asked for, what is stopped, and the disputes
create function cst.fn_tab_exceptions(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'lines', cst.fn_declared_lines(s.id),
    'control', coalesce((select jsonb_agg(jsonb_build_object('id', b.item_code || b.lot_no, 'item', b.item_code, 'lot', b.lot_no, 'regime', b.customs_regime, 'quantity', trim_scale(b.balance_qty), 'until', b.deadline, 'late', b.deadline < public.fn_today()) order by b.deadline nulls last, b.item_code, b.lot_no)
      from goods_services.custody_balance b join cst.declaration_line l on l.id = b.declaration_line_id join cst.declaration d on d.id = l.declaration_id where b.organization_uid = core.tenant_org(s.tenant_id) and d.shipment_id = s.id and b.balance_qty > 0 and b.customs_regime <> 'DOMESTIC'), '[]'),
    'entitled', coalesce((select jsonb_agg(jsonb_build_object('id', e.line_id, 'no', concat_ws(' / ', d.declaration_no, l.line_no), 'item', l.item_code, 'on', e.opened_at::date, 'closed', e.closed_why) order by e.opened_at, e.line_id) from cst.drawback_entitlement e join cst.declaration_line l on l.id = e.line_id join cst.declaration d on d.id = l.declaration_id where d.shipment_id = s.id and public.fn_module_on(s.tenant_id, 'DRW')), '[]'),
    'stops', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'what', q.what, 'on', q.day, 'note', q.note) order by q.day, q.id) from (
        select 'H' || e.id as id, 'HOLD' as kind, e.reference as what, e.happened_on as day, e.note from cst.customs_file f join cst.customs_file_event e on e.file_id = f.id where f.shipment_id = s.id and e.kind = 'HOLD'
          and not exists (select 1 from cst.customs_file_event b where b.file_id = f.id and (b.takes_back = e.id or b.kind = 'HOLD_OVER' and b.id > e.id and not exists (select 1 from cst.customs_file_event c where c.takes_back = b.id)))
        union all select 'C' || (c ->> 'kind') || (c ->> 'subject'), 'BACK', c ->> 'title', (c ->> 'on')::date, c ->> 'why' from jsonb_array_elements(cst.fn_checks_of(s.id)) c where c ->> 'state' = 'BACK'
        union all select 'I' || i.id, 'MOVED', cst.fn_line_item(x), i.happened_at::date, i.held_because from ops.movement_incident i join ops.shipment_line x on x.id = i.shipment_line_id where x.shipment_id = s.id and i.settled_at is null
        union all select 'F' || i.id, 'FAILED', i.reference, i.happened_on, i.note from cst.inspection i where i.shipment_id = s.id and i.removed_at is null and i.result = 'FAILED'
        union all select 'A' || i.id, 'REFUSED', coalesce(i.authority_name, i.authority), i.answered_on, i.note from cst.approval i where i.shipment_id = s.id and i.removed_at is null and i.status = 'REFUSED') q), '[]'),
    'disputes', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'line', q.line_id, 'no', (select concat_ws(' / ', d.declaration_no, l.line_no) from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = q.line_id), 'about', q.about, 'subject', q.subject, 'amount', q.amount, 'currency', q.currency, 'opened_on', q.opened_on, 'reference', q.reference, 'status', q.status,
        'closed_on', q.closed_on, 'outcome', q.outcome) order by q.status <> 'OPEN', q.opened_on, q.created_at) from cst.dispute q where q.shipment_id = s.id and q.removed_at is null), '[]'))
$$;
-- may this company import or export at all: its registers and licences, and who files for it
create function cst.fn_tab_company(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('company', coalesce((select jsonb_agg(jsonb_build_object('id', q.n || coalesce(q.what, ''), 'kind', q.kind, 'what', q.what, 'until', q.until, 'state', case when q.what is null then 'MISSING' when q.until < public.fn_today() then 'EXPIRED' else 'VALID' end) order by q.n, q.what) from (
      select 1 as n, 'REGIME' as kind, g.name_en as what, null::date as until from core.operating_regime g where g.code = o.operating_regime
      union all select 2, 'CAPACITY', s.trade_capacity, null where s.trade_capacity is not null
      union all select 3, case m.code::text when 'FIN' then 'IMPORTERS' else 'EXPORTERS' end, case m.code::text when 'FIN' then c.importers_no else c.exporters_no end, case m.code::text when 'FIN' then c.importers_until else c.exporters_until end where m.code::text in ('FIN', 'FOU')
      union all select 4, 'ZONE', concat_ws(' · ', l.licence_no, l.zone_name), l.valid_to from cst.zone_licence l where l.tenant_id = s.tenant_id and coalesce(l.valid_to, 'infinity') >= public.fn_today()
      union all select 5, 'IDA', l.licence_no, l.valid_to from cst.ida_licence l where l.tenant_id = s.tenant_id and l.status = 'ACTIVE'
      union all select distinct 6, 'BROKER', coalesce(b.trade_name_en, b.legal_name_en, b.org_uid::text), null::date from cst.declaration d join core.organizations b on b.org_uid = d.broker_org_uid where d.shipment_id = s.id and d.status <> 'CANCELLED') q), '[]'))
  from core.organizations o join public.modules m on m.id = s.module_id left join core.company_profile c on c.organization_id = o.organization_id where o.organization_id = s.tenant_id
$$;
create function cst.fn_tab_invoiced(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('invoiced', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'no', i.invoice_no, 'on', i.issued_on, 'by', ops.fn_org_name(i.provider_organization_id), 'what', l.description, 'amount', round(l.quantity * l.unit_price * (1 + coalesce(l.tax_pct, 0) / 100), 2), 'currency', i.currency) order by i.issued_on, l.id)
    from ops.provider_invoice i join ops.provider_invoice_line l on l.invoice_id = i.id join ops.provider_job j on j.id = l.job_id where j.shipment_id = s.id and i.tenant_id = s.tenant_id and i.status = 'ACCEPTED'), '[]'))
$$;

-- DONE, OPEN, or NONE: not needed. The page says why in words
create function cst.fn_tab_states(s public.shipments, p_customs boolean) returns jsonb language plpgsql stable set search_path to '' as $$
declare r jsonb; c record; v_checks jsonb; v_no text; v_exempt boolean;
begin
  r := jsonb_build_object('ORDERS', case when exists (select 1 from ops.shipment_line x where x.shipment_id = s.id) then 'DONE' else 'OPEN' end, 'INVOICES', case when exists (select 1 from ops.commercial_invoice i where i.shipment_id = s.id) then 'DONE' else 'OPEN' end,
    'PACKING', case when exists (select 1 from ops.packing_row x where x.shipment_id = s.id and x.removed_at is null) and not exists (select 1 from ops.shipment_line x where x.shipment_id = s.id and x.quantity > coalesce((select sum(k.quantity) from ops.packing_row k where k.shipment_line_id = x.id and k.removed_at is null), 0)) then 'DONE' else 'OPEN' end,
    'SHIPPING', case when exists (select 1 from ops.shipment_reference x where x.shipment_id = s.id and x.ref_type = 'BL') then 'DONE' else 'OPEN' end,
    'CONTAINERS', case when exists (select 1 from ops.consignment_unit u where u.shipment_id = s.id and u.container_no is not null) then 'DONE' when (select l.load_type from ops.leg l where l.shipment_id = s.id and l.seq = 1) = 'FCL' then 'OPEN' else 'NONE' end);
  if not p_customs then return r; end if;
  v_checks := cst.fn_checks_of(s.id); select * into c from cst.fn_cleared(s.id);
  v_exempt := cst.fn_acid_exempt(s.id) is not null; v_no := ops.fn_customs_ref(s.id, case (select m.code::text from public.modules m where m.id = s.module_id) when 'FIN' then 'ACID' else 'UCR' end);
  return r || jsonb_build_object('CST_READINESS', case when not exists (select 1 from cst.customs_file f where f.shipment_id = s.id) or exists (select 1 from cst.customs_file f where f.shipment_id = s.id and cst.fn_file_state(f) in ('QUESTION', 'REVIEW', 'PREPARE')) then 'OPEN' else 'DONE' end,
    'CST_NUMBERS', case when v_no is not null then 'DONE' when v_exempt then 'NONE' else 'OPEN' end, 'HS', case when exists (select 1 from jsonb_array_elements(v_checks) x where x ->> 'kind' = 'HS') and not exists (select 1 from jsonb_array_elements(v_checks) x where x ->> 'kind' = 'HS' and x ->> 'state' <> 'OK') then 'DONE' else 'OPEN' end,
    'DECLARATIONS', case when c.n > 0 and not c.goods_left then 'DONE' else 'OPEN' end,
    'APPROVALS', case when exists (select 1 from cst.approval q where q.shipment_id = s.id and q.removed_at is null and (q.status in ('ASKED', 'REFUSED') or q.status = 'GRANTED' and q.valid_until < public.fn_today() and not c.done)) or cst.fn_registers_short(s.id) <> '[]' then 'OPEN'
      when exists (select 1 from cst.approval q where q.shipment_id = s.id and q.removed_at is null) or exists (select 1 from cst.permit_use u join ops.shipment_line x on x.id = u.shipment_line_id where x.shipment_id = s.id and u.taken_back_at is null) then 'DONE' else 'NONE' end,
    'ASSESSMENT', case when exists (select 1 from cst.inspection q where q.shipment_id = s.id and q.removed_at is null and q.result = 'OPEN') then 'OPEN' when c.n > 0 and not exists (select 1 from cst.declaration d where d.shipment_id = s.id and d.status not in ('CANCELLED', 'ASSESSED', 'PAID', 'RELEASED')) then 'DONE' else 'OPEN' end,
    'RELEASE', case when c.done then 'DONE' else 'OPEN' end,
    'OBLIGATIONS', case when exists (select 1 from cst.dispute q where q.shipment_id = s.id and q.removed_at is null and q.status = 'OPEN') or exists (select 1 from jsonb_array_elements(cst.fn_tab_exceptions(s) -> 'stops')) or exists (select 1 from jsonb_array_elements(cst.fn_tab_exceptions(s) -> 'control'))
        or exists (select 1 from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id cross join lateral cst.fn_obligations(s.tenant_id, l.id) o where d.shipment_id = s.id and d.status <> 'CANCELLED' and greatest(o.payable, o.suspended, o.deferred) > 0) then 'OPEN' when c.n > 0 then 'DONE' else 'NONE' end);
end $$;

create function pg_temp.change(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if (length(v) - length(replace(v, p_old, ''))) / length(p_old) <> 1 then raise exception '% does not hold this text once: %', p_fn, left(p_old, 80); end if;
  execute replace(v, p_old, p_new);
end $$;
select pg_temp.change('public.fn_shipment_tab(uuid, text)', $a$then cst.fn_tab_expenses(s)$a$, $a$then cst.fn_tab_expenses(s) || cst.fn_tab_invoiced(s)$a$);
select pg_temp.change('public.fn_shipment_tab(uuid, text)', $a$elsif p_tab = 'HISTORY'$a$, $a$elsif p_tab = 'ORDERS' then return cst.fn_tab_sources(s);
  elsif p_tab = 'PACKING' then return cst.fn_tab_packing(s, v_customs);
  elsif p_tab = 'HISTORY'$a$);
select pg_temp.change('public.fn_shipment_tab(uuid, text)', $a$cst.fn_tab_readiness(s)$a$, $a$cst.fn_tab_readiness(s) || cst.fn_tab_company(s)$a$);
select pg_temp.change('public.fn_shipment_tab(uuid, text)', $a$cst.fn_whole_file(s.id)$a$, $a$cst.fn_whole_file(s.id) || cst.fn_tab_values(s)$a$);
select pg_temp.change('public.fn_shipment_tab(uuid, text)', $a$cst.fn_tab_approvals(s)$a$, $a$cst.fn_tab_approvals(s) || cst.fn_tab_asked(s)$a$);
select pg_temp.change('public.fn_shipment_tab(uuid, text)', $a$cst.fn_tab_assessment(s)$a$, $a$cst.fn_tab_assessment(s) || cst.fn_tab_inspections(s)$a$);
select pg_temp.change('public.fn_shipment_tab(uuid, text)', $a$cst.fn_tab_obligations(s)$a$, $a$cst.fn_tab_obligations(s) || cst.fn_tab_exceptions(s)$a$);
select pg_temp.change('public.fn_shipment_tabs(uuid)', $a$'more', not s.is_request$a$, $a$'states', case when not s.is_request and ops.fn_may('SHIPMENTS|DUTY|COST', 'SEE') then cst.fn_tab_states(s, m.code::text in ('FIN', 'FOU') and public.fn_module_on(s.tenant_id, 'CST') and not public.fn_my_module_off('CST') and ops.fn_may('SHIPMENTS|DUTY', 'SEE')) end, 'more', not s.is_request$a$);
-- Customs confirmed the packing list: a later change of its packages asks for a new look. Without a packing list the check stays as it was
select pg_temp.change('cst.fn_checkable(uuid)', $a$trim_scale(x.volume_m3)), '|' order by x.created_at, x.id))$a$, $a$trim_scale(x.volume_m3)), '|' order by x.created_at, x.id) || coalesce((select string_agg(concat_ws('~', r.package_no, r.packages, r.package_kind, r.shipment_line_id, trim_scale(r.quantity), trim_scale(r.net_kg), trim_scale(r.gross_kg), r.container_no), '|' order by r.created_at, r.id) from ops.packing_row r where r.shipment_id = p_shipment and r.removed_at is null), ''))$a$);
-- the last day of an approval is told like that of a permit, as long as its shipment is not released
select pg_temp.change('cst.fn_paper_days(uuid)', $a$union all select 'AUTHORIZATION',$a$, $a$union all select 'APPROVAL', concat_ws(' · ', q.authority, q.number, s.reference), q.valid_until from cst.approval q join public.shipments s on s.id = q.shipment_id where q.tenant_id = p_tenant and q.removed_at is null and q.status = 'GRANTED' and q.valid_until is not null and public.fn_module_on(p_tenant, 'CST') and not (cst.fn_cleared(s.id)).done
  union all select 'AUTHORIZATION',$a$);
select pg_temp.change('cst.fn_last_days_tell'::regproc::regprocedure, $a$when 'CONTRACT' then 'Contract ends'$a$, $a$when 'CONTRACT' then 'Contract ends' when 'APPROVAL' then 'Approval of an authority ends'$a$);

revoke all on function public.fn_shipment_record_save(jsonb), ops.fn_packing_write(jsonb, public.shipments), cst.fn_valuation_write(jsonb, public.shipments), cst.fn_approval_write(jsonb, public.shipments), cst.fn_inspection_write(jsonb, public.shipments), cst.fn_accepted_write(jsonb, public.shipments), cst.fn_dispute_write(jsonb, public.shipments),
  cst.fn_declared_lines(uuid), cst.fn_tab_sources(public.shipments), cst.fn_tab_packing(public.shipments, boolean), cst.fn_tab_values(public.shipments), cst.fn_tab_asked(public.shipments), cst.fn_tab_inspections(public.shipments), cst.fn_tab_exceptions(public.shipments), cst.fn_tab_company(public.shipments), cst.fn_tab_invoiced(public.shipments),
  cst.fn_tab_states(public.shipments, boolean) from public, anon, authenticated;
grant execute on function public.fn_shipment_record_save(jsonb) to authenticated;
select ops.fn_text_fields_add(array['ops.packing_row|tenant_id|note,removed_why', 'cst.valuation|tenant_id|method_why,note,removed_why', 'cst.approval|tenant_id|note,removed_why', 'cst.inspection|tenant_id|note,removed_why', 'cst.accepted_value|tenant_id|note,removed_why', 'cst.dispute|tenant_id|outcome,removed_why,subject']);
select public.fn_app_change_note('Shipments', 'The tabs of a shipment show whether they are done, open or not needed, and each group counts its open tabs. PACKING LISTS keeps the content of each package, and the app stops a packing list that holds more than the shipment.');
select public.fn_app_change_note('Customs', 'The tabs of a shipment keep the customs valuation with its method, one line for each authority, inspections and samples with the answer of the laboratory, the value customs accepted beside the declared one, and disputes with customs.');
