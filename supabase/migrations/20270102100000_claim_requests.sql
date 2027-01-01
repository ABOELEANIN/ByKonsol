-- CLAIM REQUEST (docs/adr/0108): the service provider that stands at a node pays the tariff charges there for the Portal Customer, and claims the money back with the receipts.
set local lock_timeout = '3s';
create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void language plpgsql as $function$
declare v text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) / 2 loop
    if length(v) - length(replace(v, p_pairs[2 * i - 1], '')) <> length(p_pairs[2 * i - 1]) then raise exception '% is not as expected: %', p_fn, left(p_pairs[2 * i - 1], 120); end if;
    v := replace(v, p_pairs[2 * i - 1], p_pairs[2 * i]);
  end loop;
  execute v;
end $function$;

-- 1. What is kept ------------------------------------------------------------------------------------------------------------------------------------------
alter table ops.shipment_service add column paid_by text check (paid_by in ('MAIN', 'TRUCKING', 'CLEARANCE', 'SUPPLIER', 'OWN'));
comment on column ops.shipment_service.paid_by is 'Who pays this tariff charge for the customer: the service provider of the main transport, the trucking or the clearance, the supplier of the goods (SUPPLIER) or the customer itself (OWN). Empty: the rule of ops.fn_shipment_tariffs';

alter table ops.provider_cost
  add column item_code text check (length(item_code) <= 100),
  add column charge_code text check (length(charge_code) <= 100),
  add column node text check (node in ('POR', 'POL', 'MAIN', 'POD', 'PDL', 'ALL')),
  add column contract_id uuid references ops.contract (id) on delete set null,
  add column expected numeric(18,2) check (expected > 0),
  add column file_path text check (length(file_path) <= 500),
  add column file_name text check (length(file_name) <= 300),
  add constraint provider_cost_file check ((file_path is null) = (file_name is null));
create index ix_provider_cost_contract on ops.provider_cost (contract_id);
comment on column ops.provider_cost.rebill is 'Paid for the customer: it is claimed back on a claim request with the same amount';
comment on column ops.provider_cost.item_code is 'The service of the customer whose tariff charge was paid; empty: a charge that the plan of the shipment does not name';
comment on column ops.provider_cost.node is 'Where on the journey it was paid, as in THE SERVICE (md.icr)';
comment on column ops.provider_cost.contract_id is 'The tariff that was compared';
comment on column ops.provider_cost.expected is 'What the tariff says, with its tax, when the cost was entered; empty: no tariff price, or in another currency';
comment on column ops.provider_cost.file_path is 'The receipt in the bucket documents, in the folder of the service provider';

alter table ops.provider_invoice add column kind text not null default 'INVOICE' check (kind in ('INVOICE', 'CLAIM'));
comment on column ops.provider_invoice.kind is 'INVOICE: the own services of the provider. CLAIM: a claim request for money that it paid for the customer, decided line by line';
comment on table ops.provider_invoice is '[Invoices and claim requests of service providers|Shipments|invoice_no|status,issued_on,currency] What a service provider invoices a Portal Customer for its jobs, or claims back because it paid it for the customer. After it is sent its lines do not change.';

alter table ops.provider_invoice_line
  add column refused_why text check (length(btrim(refused_why)) between 1 and 2000),
  add column landed_id bigint,
  add column landed_why text check (length(landed_why) <= 500),
  add constraint provider_invoice_line_refused check (refused_why is null or cost_id is not null and landed_id is null);
comment on column ops.provider_invoice_line.refused_why is 'Why the customer does not pay this line of a claim request';
comment on column ops.provider_invoice_line.landed_id is 'The cost in the landed cost (goods_services.landed_charge) that the accepted line became';
comment on column ops.provider_invoice_line.landed_why is 'Why the accepted line could not be put into the landed cost';

alter table goods_services.landed_charge drop constraint landed_charge_source_check;
alter table goods_services.landed_charge add constraint landed_charge_source_check check (source ~ '^(DAYS|PRICE|BILL|CLAIM):[0-9a-f-]{36}$');

-- 2. The tariff charges of a shipment and who pays them -----------------------------------------------------------------------------------------------------
-- How many times a price counts on a shipment; empty when that is not known yet
create function ops.fn_price_times(p_shipment uuid, p_basis text, p_code text, p_feet integer) returns numeric language sql stable security definer set search_path to '' as $$
  select case p_basis when 'CONSIGNMENT' then 1 when 'KG' then c.gross_kg when 'M3' then c.volume_m3
      when 'TRUCK' then (select sum(e.quantity) from ops.fn_equipment(p_shipment) e where p_code is null or e.code = p_code)
      when 'CONTAINER' then coalesce((select sum(e.quantity) from ops.fn_equipment(p_shipment) e where e.code ~ '^[24]' and (p_feet is null or left(e.code, 2) = left(p_feet::text, 2))),
        case when p_feet is null or c.container_size like p_feet || '%' then c.container_count end) end
  from (select 1) one left join ops.shipment_cargo c on c.shipment_id = p_shipment
$$;

-- The rule of the owner (1 January 2027): the trucker pays the tolls on its road, the forwarder what the carrier asks, the customs broker everything else at the ports.
-- CargoX and the laboratory test (ILAC) of an import are paid by the supplier of the goods: nobody claims them.
-- A place without a service provider falls to the one of the main transport. Logistics may say otherwise on a shipment (paid_by).
create function ops.fn_shipment_tariffs(p_shipment uuid) returns table (item text, name text, names jsonb, charge text, node text, contract_id uuid, party text, contract_no text, expected numeric, currency text, chosen text, slot text)
  language sql stable security definer set search_path to '' as $$
  with has as (select j.slot from ops.provider_job j where j.shipment_id = p_shipment and j.status not in ('REFUSED', 'CANCELLED')),
  v as (select x.item_code, x.organization_uid, x.contract_id, x.paid_by, coalesce(n.move, 'ALL') as node, coalesce(n.svc, (select min(m.svc_code) from goods_services.goods_services_service y join md.svc m on m.row_key = y.svc_row_key and m.tenant_id = y.svc_tenant_id where y.organization_uid = x.organization_uid and y.item_code = x.item_code)) as svc,
      (select m.code::text from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment) as flow, c.party_kind, c.party_name, c.contract_no, c.currency
      from ops.shipment_service x left join ops.contract c on c.id = x.contract_id left join ops.fn_service_choices(p_shipment) n on n.item = x.item_code where x.shipment_id = p_shipment and x.way = 'TARIFF'),
  p as (select q.service, q.contract_id, min(y.charge_code) as charge, round(sum(q.price * t.n * (1 + coalesce(y.tax_pct, 0) / 100)), 2) as amount from ops.fn_shipment_prices(p_shipment) q join ops.contract_price y on y.id = q.id
      cross join lateral (select ops.fn_price_times(p_shipment, q.basis, q.code, q.feet) as n) t where t.n > 0 group by q.service, q.contract_id),
  r as (select v.*, coalesce(v.paid_by, case when v.flow = 'FIN' and upper(v.svc) in ('CRGX', 'ILAC') then 'SUPPLIER' when v.node in ('POR', 'PDL') then 'TRUCKING' when v.party_kind in ('VOCC', 'NVOC', 'CARRIER') or v.svc ~* '(DEM|DET)$' then 'MAIN' else 'CLEARANCE' end) as who from v)
  select r.item_code, g.description, goods_services.names(g.organization_uid, g.item_code, g.name_i18n), coalesce(p.charge, (select min(k.charge_code) from goods_services.charge_type k where k.organization_uid = r.organization_uid and k.service_code = r.item_code)),
    r.node, r.contract_id, r.party_name, r.contract_no, nullif(p.amount, 0), r.currency, r.paid_by, case when r.who in ('OWN', 'SUPPLIER') or r.who in (select h.slot from has h) then r.who else 'MAIN' end
  from r join goods_services.goods_services g on g.organization_uid = r.organization_uid and g.item_code = r.item_code left join p on p.service = r.item_code and p.contract_id = r.contract_id
$$;

-- The paper on which a cost stands. A cancelled paper and a refused line leave it free
create function ops.fn_cost_on(p_cost uuid, p_but uuid default null) returns text language sql stable security definer set search_path to '' as $$
  select coalesce(i.invoice_no, 'DRAFT') from ops.provider_invoice_line l join ops.provider_invoice i on i.id = l.invoice_id where l.cost_id = p_cost and l.refused_why is null and i.status <> 'CANCELLED' and i.id is distinct from p_but limit 1
$$;

-- 3. What the service provider paid ------------------------------------------------------------------------------------------------------------------------
create or replace function public.fn_provider_cost_save(p_job uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me(true); j ops.provider_job := ops.fn_provider_job_mine(p_job, false); v_amount numeric := round(nullif(p ->> 'amount', '')::numeric, 2); v_day date := nullif(p ->> 'on', '')::date; v_text text := nullif(btrim(p ->> 'description'), '');
  v_rebill boolean := coalesce((p ->> 'rebill')::boolean, false); v_item text := nullif(p ->> 'item', ''); v_node text := nullif(p ->> 'node', ''); v_path text := nullif(p ->> 'path', ''); t record;
begin
  if j.status not in ('OPEN', 'DONE') then raise exception 'This job is not open' using errcode = 'BKORD'; end if;
  select null::text as item, null::text as charge, null::uuid as contract_id, null::numeric as expected, null::text as party, null::text as name into t;
  if v_item is not null then
    select x.item, x.charge, x.contract_id, case when x.currency = p ->> 'currency' then x.expected end as expected, x.party, x.name, x.node into t from ops.fn_shipment_tariffs(j.shipment_id) x where x.item = v_item and x.slot = j.slot;
    if t.item is null or not v_rebill then raise exception 'This charge is not paid by you on this shipment' using errcode = 'BKORD'; end if;
    v_node := t.node; v_text := coalesce(v_text, t.name);
  end if;
  if v_text is null then raise exception 'Say what the money was for'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
  if v_day is null then raise exception 'Enter the day'; end if;
  if v_day > public.fn_today() + 1 then raise exception 'This day lies in the future'; end if;
  if not exists (select 1 from md.cur c where c.cur_code = p ->> 'currency') then raise exception 'Choose the currency'; end if;
  if v_rebill and v_node is null then raise exception 'Choose where on the journey it was paid'; end if;
  if v_path is not null and (v_path not like v::text || '/receipts/' || j.id::text || '/%' or nullif(btrim(p ->> 'file'), '') is null) then raise exception 'Choose the file of the receipt' using errcode = 'BKORD'; end if;
  insert into ops.provider_cost (job_id, provider_organization_id, description, supplier, paper_no, spent_on, amount, currency, rebill, item_code, charge_code, node, contract_id, expected, file_path, file_name, created_by)
    values (j.id, v, v_text, coalesce(nullif(btrim(p ->> 'supplier'), ''), t.party), nullif(btrim(p ->> 'paper'), ''), v_day, v_amount, p ->> 'currency', v_rebill, t.item, t.charge, case when v_rebill then v_node end, t.contract_id, t.expected,
      v_path, case when v_path is not null then left(btrim(p ->> 'file'), 300) end, public.fn_me());
  return public.fn_provider_job(j.id);
end $$;

-- The receipt often comes later than the cost is written down; it can change until the claim request is sent
create function public.fn_provider_receipt_save(p_cost uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare v uuid := ops.fn_provider_me(true); c ops.provider_cost; v_path text := nullif(p ->> 'path', '');
begin
  select * into c from ops.provider_cost x where x.id = p_cost and x.provider_organization_id = v for update;
  if c.id is null then raise exception 'Not found'; end if;
  if coalesce(ops.fn_cost_on(c.id), 'DRAFT') <> 'DRAFT' then raise exception 'This money is claimed already' using errcode = 'BKORD'; end if;
  if nullif(btrim(p ->> 'paper'), '') is null then raise exception 'Enter the number of the paper'; end if;
  if v_path is not null and (v_path not like v::text || '/receipts/' || c.job_id::text || '/%' or nullif(btrim(p ->> 'file'), '') is null) then raise exception 'Choose the file of the receipt' using errcode = 'BKORD'; end if;
  update ops.provider_cost x set paper_no = btrim(p ->> 'paper'), file_path = coalesce(v_path, x.file_path), file_name = case when v_path is null then x.file_name else left(btrim(p ->> 'file'), 300) end where x.id = c.id;
  return public.fn_provider_job(c.job_id);
end $$;
select pg_temp.change('public.fn_provider_cost_drop(uuid)', $a$'This cost is on an invoice'$a$, $b$'This money is on an invoice or a claim request'$b$);

select pg_temp.change('public.fn_provider_job(uuid)',
  $a$'rebill', c.rebill,$a$, $b$'rebill', c.rebill, 'node', c.node, 'path', c.file_path, 'file', c.file_name, 'expected', c.expected,$b$,
  $a$(select coalesce(i.invoice_no, 'DRAFT') from ops.provider_invoice_line l join ops.provider_invoice i on i.id = l.invoice_id where l.cost_id = c.id and i.status <> 'CANCELLED' limit 1)$a$, $b$ops.fn_cost_on(c.id)$b$,
  $a$from ops.provider_invoice_line l where l.invoice_id = i.id and l.job_id = j.id)) order by$a$, $b$from ops.provider_invoice_line l where l.invoice_id = i.id and l.job_id = j.id and l.refused_why is null)) order by$b$,
  $a$'prices', case when j.status in$a$, $b$'folder', j.provider_organization_id, 'tariffs', case when j.status in ('REFUSED', 'CANCELLED') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('item', t.item, 'name', t.name, 'names', t.names, 'node', t.node, 'party', t.party, 'no', t.contract_no, 'expected', t.expected, 'currency', t.currency,
          'paid', (select sum(c.amount) from ops.provider_cost c where c.job_id = j.id and c.item_code = t.item and c.currency = t.currency)) order by array_position('{POR,POL,MAIN,POD,PDL,ALL}'::text[], t.node), lower(t.name), t.item) from ops.fn_shipment_tariffs(j.shipment_id) t where t.slot = j.slot), '[]') end,
        'prices', case when j.status in$b$);

-- 4. The claim request, a paper beside the invoice ---------------------------------------------------------------------------------------------------------
-- A refused line is not owed
select pg_temp.change('ops.fn_provider_invoice_sums(uuid)', $a$where l.invoice_id = p_invoice) x$a$, $b$where l.invoice_id = p_invoice and l.refused_why is null) x$b$);
select pg_temp.change('ops.fn_provider_invoice_row(ops.provider_invoice)', $a$jsonb_build_object('id', i.id, 'no', i.invoice_no,$a$, $b$jsonb_build_object('id', i.id, 'kind', i.kind, 'no', i.invoice_no,$b$);
-- a claim request says nothing about the own work of a job
select pg_temp.change('public.fn_provider_home(text)', $a$and i.status not in ('DRAFT', 'CANCELLED'))$a$, $b$and i.kind = 'INVOICE' and i.status not in ('DRAFT', 'CANCELLED'))$b$);
select pg_temp.change('public.fn_provider_to_invoice(uuid, uuid)',
  $a$'amount', c.amount, 'currency', c.currency) order by c.spent_on$a$, $b$'amount', c.amount, 'currency', c.currency, 'node', c.node, 'supplier', c.supplier, 'paper', c.paper_no, 'on', c.spent_on, 'file', c.file_name, 'path', c.file_path, 'expected', c.expected) order by c.spent_on$b$,
  $a$not exists (select 1 from ops.provider_invoice_line l join ops.provider_invoice i on i.id = l.invoice_id where l.cost_id = c.id and i.status <> 'CANCELLED' and i.id is distinct from p_invoice)$a$, $b$ops.fn_cost_on(c.id, p_invoice) is null$b$,
  $a$where l.job_id = j.id and i.status <> 'CANCELLED'$a$, $b$where l.job_id = j.id and i.kind = 'INVOICE' and i.status <> 'CANCELLED'$b$);
select pg_temp.change('public.fn_provider_invoice(uuid)', $a$'paid_out', l.cost_id is not null)$a$,
  $b$'paid_out', l.cost_id is not null, 'refused', l.refused_why, 'landed', l.landed_id is not null, 'landed_why', l.landed_why) || coalesce((select jsonb_build_object('node', c.node, 'party', c.supplier, 'receipt', c.paper_no, 'on', c.spent_on, 'path', c.file_path, 'file', c.file_name, 'expected', c.expected, 'charge', c.charge_code is not null) from ops.provider_cost c where c.id = l.cost_id), '{}')$b$);

select pg_temp.change('public.fn_provider_invoice_save(jsonb)',
  $a$v_days integer := coalesce(nullif(p ->> 'due_days', '')::integer, 30);$a$, $b$v_days integer := coalesce(nullif(p ->> 'due_days', '')::integer, 30); v_kind text := case when p ->> 'kind' = 'CLAIM' then 'CLAIM' else 'INVOICE' end;$b$,
  $a$v_customer := i.tenant_id;$a$, $b$v_customer := i.tenant_id; v_kind := i.kind;$b$,
  $a$(provider_organization_id, tenant_id, invoice_no,$a$, $b$(provider_organization_id, tenant_id, kind, invoice_no,$b$,
  $a$values (v, v_customer, v_no,$a$, $b$values (v, v_customer, v_kind, v_no,$b$,
  $a$    c := null; v_key := null; v_agreed := null;$a$, $b$    if v_kind = 'INVOICE' and nullif(l.x ->> 'cost', '') is not null then raise exception 'Money paid for the customer is claimed with a claim request, not with an invoice' using errcode = 'BKORD'; end if;
    if v_kind = 'CLAIM' and nullif(l.x ->> 'cost', '') is null then raise exception 'A claim request holds only money that you paid for the customer' using errcode = 'BKORD'; end if;
    c := null; v_key := null; v_agreed := null;$b$,
  $a$if exists (select 1 from ops.provider_invoice_line y join ops.provider_invoice z on z.id = y.invoice_id where y.cost_id = c.id and z.status <> 'CANCELLED') then raise exception 'This cost is on an invoice'$a$, $b$if ops.fn_cost_on(c.id) is not null then raise exception 'This money is claimed already'$b$,
  $a$raise exception 'Money paid out for the customer is invoiced with the same amount and currency'$a$, $b$raise exception 'Money paid for the customer is claimed with the same amount and currency'$b$,
  $a$btrim(l.x ->> 'description'), (l.x ->> 'qty')::numeric, (l.x ->> 'price')::numeric, nullif(l.x ->> 'tax', '')::numeric,$a$, $b$coalesce(c.description, btrim(l.x ->> 'description')), (l.x ->> 'qty')::numeric, (l.x ->> 'price')::numeric, case when v_kind = 'CLAIM' then 0 else nullif(l.x ->> 'tax', '')::numeric end,$b$);

select pg_temp.change('public.fn_provider_invoice_send(uuid, date)',
  $a$v_n integer;$a$, $b$v_n integer; v_claim boolean := i.kind = 'CLAIM'; v_pre text := case when i.kind = 'CLAIM' then 'CLM' else 'INV' end;$b$,
  $a$raise exception 'This invoice is sent already' using errcode = 'BKORD'; end if;$a$, $b$raise exception 'This invoice is sent already' using errcode = 'BKORD'; end if;
  -- a visitor of the demo cannot upload a file
  if v_claim and exists (select 1 from ops.provider_invoice_line l join ops.provider_cost c on c.id = l.cost_id where l.invoice_id = i.id and (c.paper_no is null or c.file_path is null and not core.fn_demo_visitor())) then raise exception 'Every line of a claim request needs its receipt: the number and the file' using errcode = 'BKORD'; end if;$b$,
  $a$'^INV-[0-9]{4}-([0-9]{4,9})$'$a$, $b$'^' || v_pre || '-[0-9]{4}-([0-9]{4,9})$'$b$,
  $a$x.invoice_no like 'INV-' ||$a$, $b$x.invoice_no like v_pre || '-' ||$b$,
  $a$v_no := 'INV-' ||$a$, $b$v_no := v_pre || '-' ||$b$,
  $a$'A service provider sent an invoice'$a$, $b$case when v_claim then 'A service provider sent a claim request' else 'A service provider sent an invoice' end$b$,
  $a$'/provider-invoices/' || i.id$a$, $b$case when v_claim then '/claim-requests/' else '/provider-invoices/' end || i.id$b$);

select pg_temp.change('public.fn_provider_invoice_cancel(uuid, text)',
  $a$(provider_organization_id, tenant_id, due_days,$a$, $b$(provider_organization_id, tenant_id, kind, due_days,$b$,
  $a$values (i.provider_organization_id, i.tenant_id, i.due_days,$a$, $b$values (i.provider_organization_id, i.tenant_id, i.kind, i.due_days,$b$,
  $a$from ops.provider_invoice_line l where l.invoice_id = i.id;$a$, $b$from ops.provider_invoice_line l where l.invoice_id = i.id and (i.kind = 'INVOICE' or ops.fn_cost_on(l.cost_id) is null);$b$,
  $a$'A service provider cancelled an invoice'$a$, $b$case i.kind when 'CLAIM' then 'A service provider cancelled a claim request' else 'A service provider cancelled an invoice' end$b$,
  $a$'/provider-invoices/' || i.id$a$, $b$case i.kind when 'CLAIM' then '/claim-requests/' else '/provider-invoices/' end || i.id$b$);

-- 5. The side of the customer ------------------------------------------------------------------------------------------------------------------------------
select pg_temp.change('public.fn_provider_bill_decide(uuid, boolean, text)', $a$where x.id = p_invoice and x.tenant_id = v and$a$, $b$where x.id = p_invoice and x.tenant_id = v and x.kind = 'INVOICE' and$b$);

-- An accepted line goes into the landed cost once the goods of the shipment are a consignment there
create function ops.fn_claim_book(p_line bigint) returns boolean language plpgsql security definer set search_path to '' as $$
declare x record; v_refs text[]; v_id bigint;
begin
  select l.id, i.tenant_id, i.invoice_no, j.shipment_id, c.id as cost, c.charge_code, c.amount, c.currency, c.spent_on, c.supplier, c.paper_no, core.tenant_org(i.tenant_id) as org into x
    from ops.provider_invoice_line l join ops.provider_invoice i on i.id = l.invoice_id and i.kind = 'CLAIM' and i.status = 'ACCEPTED' join ops.provider_cost c on c.id = l.cost_id join ops.provider_job j on j.id = l.job_id
    where l.id = p_line and l.refused_why is null and l.landed_id is null and c.charge_code is not null for update of l;
  if x.id is null or not public.fn_org_module_on(x.tenant_id, 'LCM') then return false; end if;
  select array_agg(r order by r) into v_refs from cst.fn_consignments_of(x.shipment_id) r;
  if v_refs is null then return false; end if;
  begin
    v_id := goods_services.fn_lcm_add(x.org, jsonb_build_object('consignment', v_refs[1], 'also', to_jsonb(v_refs[2:]), 'charge_code', x.charge_code, 'stage', 'ACTUAL', 'amount', x.amount, 'currency', x.currency, 'charge_date', x.spent_on,
      'invoice_ref', concat_ws(' ', x.invoice_no, x.paper_no), 'note', x.supplier), 'CLAIM:' || x.cost);
    update ops.provider_invoice_line l set landed_id = v_id, landed_why = null where l.id = x.id;
  exception when raise_exception or check_violation or foreign_key_violation then
    -- the decision of the customer stands; the page says why the cost is not there
    update ops.provider_invoice_line l set landed_why = left(sqlerrm, 500) where l.id = x.id;
    return false;
  end;
  return true;
end $$;
create function ops.fn_claims_book_run() returns integer language plpgsql security definer set search_path to '' as $$
declare l record; n integer := 0;
begin
  for l in select y.id from ops.provider_invoice i join ops.provider_invoice_line y on y.invoice_id = i.id where i.kind = 'CLAIM' and i.status = 'ACCEPTED' and i.decided_at > now() - interval '400 days' and y.refused_why is null and y.landed_id is null order by y.id loop
    if ops.fn_claim_book(l.id) then n := n + 1; end if;
  end loop;
  return n;
end $$;
comment on function ops.fn_claims_book_run() is 'Every night: puts accepted lines of claim requests into the landed cost when the goods have arrived there since.';
select cron.schedule('claim-requests-cost', '25 5 * * *', 'select ops.fn_claims_book_run()');

-- The customer decides line by line: what it does not pay needs a reason, the rest is accepted
create function public.fn_claim_decide(p_claim uuid, p_refused jsonb default '{}') returns jsonb language plpgsql security definer set search_path to '' as $$
declare v uuid := public.current_tenant_id(); i ops.provider_invoice; v_left integer; v_ids uuid[]; l record;
begin
  select * into i from ops.provider_invoice x where x.id = p_claim and x.tenant_id = v and x.kind = 'CLAIM' and x.status <> 'DRAFT' for update;
  if i.id is null then raise exception 'Claim request not found'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  if i.status <> 'SENT' then raise exception 'This claim request is answered already' using errcode = 'BKORD'; end if;
  if exists (select 1 from jsonb_each_text(coalesce(p_refused, '{}')) r where nullif(btrim(r.value), '') is null) then raise exception 'Enter the reason'; end if;
  if exists (select 1 from jsonb_object_keys(coalesce(p_refused, '{}')) r where not exists (select 1 from ops.provider_invoice_line y where y.invoice_id = i.id and y.id::text = r)) then raise exception 'Not found'; end if;
  update ops.provider_invoice_line y set refused_why = left(btrim(p_refused ->> y.id::text), 2000) where y.invoice_id = i.id and p_refused ? y.id::text;
  v_left := (select count(*) from ops.provider_invoice_line y where y.invoice_id = i.id and y.refused_why is null);
  update ops.provider_invoice x set status = case when v_left > 0 then 'ACCEPTED' else 'DISPUTED' end, reason = case when v_left = 0 then (select string_agg(distinct y.refused_why, ' · ') from ops.provider_invoice_line y where y.invoice_id = i.id) end,
    decided_at = now(), decided_by = public.fn_me() where x.id = i.id;
  for l in select y.id from ops.provider_invoice_line y where y.invoice_id = i.id and y.refused_why is null order by y.id loop perform ops.fn_claim_book(l.id); end loop;
  v_ids := ops.fn_provider_people(i.provider_organization_id);
  if cardinality(v_ids) > 0 then
    insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
      values (i.provider_organization_id, case when v_left = 0 then 'A customer refused your claim request' when p_refused is null or p_refused = '{}' then 'A customer accepted your claim request' else 'A customer accepted a part of your claim request' end,
        concat_ws(' · ', i.invoice_no, ops.fn_org_name(i.tenant_id)), v_ids, '/provider/claim-requests/' || i.id);
  end if;
  return public.fn_provider_invoice(i.id);
end $$;

-- The card SERVICE PROVIDERS of a shipment: its tariff charges and who pays them
select pg_temp.change('public.fn_shipment_work(uuid)', $a$    'choices', case when v_may then$a$, $b$    'may_pay', public.fn_can_plan_shipments() and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id()) and s.status <> 'CANCELLED',
    'tariffs', coalesce((select jsonb_agg(jsonb_build_object('item', t.item, 'name', t.name, 'names', t.names, 'node', t.node, 'party', t.party, 'no', t.contract_no, 'chosen', t.chosen, 'slot', t.slot, 'currency', t.currency, 'expected', case when public.fn_sees_contract_prices() then t.expected end)
      order by array_position('{POR,POL,MAIN,POD,PDL,ALL}'::text[], t.node), lower(t.name), t.item) from ops.fn_shipment_tariffs(s.id) t), '[]'),
    'choices', case when v_may then$b$);
create function public.fn_shipment_tariff_payer(p_shipment uuid, p_item text, p_slot text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_booking_mine(p_shipment); v text := nullif(p_slot, '');
begin
  if v is not null and v not in ('OWN', 'SUPPLIER') and not exists (select 1 from ops.provider_job j where j.shipment_id = s.id and j.slot = v and j.status not in ('REFUSED', 'CANCELLED')) then raise exception 'Choose a service provider of this shipment' using errcode = 'BKORD'; end if;
  if exists (select 1 from ops.provider_cost c join ops.provider_job j on j.id = c.job_id where j.shipment_id = s.id and c.item_code = p_item and ops.fn_cost_on(c.id) is not null and j.slot is distinct from v) then raise exception 'This charge was claimed already' using errcode = 'BKORD'; end if;
  update ops.shipment_service x set paid_by = v where x.shipment_id = s.id and x.item_code = p_item and x.way = 'TARIFF';
  if not found then raise exception 'Not found'; end if;
  return public.fn_shipment_work(s.id);
end $$;

-- The costs of a shipment: what its service providers claim, not what they noted for themselves
select pg_temp.change('cst.fn_tab_expenses(public.shipments)',
  $a$jsonb_build_object('id', c.id, 'what', c.description,$a$, $b$jsonb_build_object('id', l.id, 'claim', i.id, 'no', i.invoice_no, 'state', case when l.refused_why is not null then 'REFUSED' else i.status end, 'what', c.description,$b$,
  $a$from ops.provider_cost c join ops.provider_job j on j.id = c.job_id where j.shipment_id = s.id)$a$, $b$from ops.provider_invoice i join ops.provider_invoice_line l on l.invoice_id = i.id join ops.provider_cost c on c.id = l.cost_id join ops.provider_job j on j.id = l.job_id where j.shipment_id = s.id and i.tenant_id = s.tenant_id and i.kind = 'CLAIM' and i.status not in ('DRAFT', 'CANCELLED'))$b$);
select pg_temp.change('cst.fn_tab_invoiced(public.shipments)', $a$i.status = 'ACCEPTED')$a$, $b$i.kind = 'INVOICE' and i.status = 'ACCEPTED')$b$);

-- 6. The receipts ------------------------------------------------------------------------------------------------------------------------------------------
-- The customer reads the receipt of a claim request that was sent to it; from then on the file stays
create function public.fn_receipt_open(p_name text, p_any boolean default false) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from ops.provider_cost c join ops.provider_invoice_line l on l.cost_id = c.id join ops.provider_invoice i on i.id = l.invoice_id
    where c.file_path = p_name and i.status <> 'DRAFT' and (p_any or i.tenant_id = public.current_tenant_id() and public.fn_has_work() and public.fn_is_manager()))
$$;
create policy "documents: receipts read" on storage.objects for select to authenticated using (bucket_id = 'documents' and (storage.foldername(name))[2] = 'receipts' and public.fn_receipt_open(name));
create policy "documents: receipts kept" on storage.objects as restrictive for delete to authenticated using (bucket_id <> 'documents' or coalesce((storage.foldername(name))[2], '') <> 'receipts' or not public.fn_receipt_open(name, true));

-- 7. Rights ------------------------------------------------------------------------------------------------------------------------------------------------
revoke all on function ops.fn_price_times(uuid, text, text, integer), ops.fn_shipment_tariffs(uuid), ops.fn_cost_on(uuid, uuid), ops.fn_claim_book(bigint), ops.fn_claims_book_run(),
  public.fn_provider_receipt_save(uuid, jsonb), public.fn_claim_decide(uuid, jsonb), public.fn_shipment_tariff_payer(uuid, text, text), public.fn_receipt_open(text, boolean) from public, anon, authenticated;
grant execute on function public.fn_provider_receipt_save(uuid, jsonb), public.fn_claim_decide(uuid, jsonb), public.fn_shipment_tariff_payer(uuid, text, text), public.fn_receipt_open(text, boolean) to authenticated;

select public.fn_app_change_note('Service providers', 'CLAIM REQUEST, a paper beside the invoice: the service provider that stands at a node pays the tariff charges there for the Portal Customer (the trucker the tolls, the forwarder what the carrier asks, the customs broker everything else at the ports; CargoX and the laboratory test of an import are paid by the supplier and claimed by nobody) and claims the money back with the receipts, the same amount, no margin. On its job it sees which tariff charges it pays and enters what it paid; an invoice holds only its own services. The Logistics Manager decides on CLAIM REQUESTS (/claim-requests) line by line, next to what the tariff says; accepted lines go into the landed cost. Who pays a charge can be changed on the shipment, card SERVICE PROVIDERS.');
