-- One invoice or claim request of a service provider is for one shipment (docs/adr/0118). A shipment can have several of them.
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

-- 1. The shipment of each paper ----------------------------------------------------------------------------------------------------------------------------
alter table ops.provider_invoice add column shipment_id uuid references public.shipments (id) on delete cascade;
comment on column ops.provider_invoice.shipment_id is 'The one shipment that this invoice or claim request is for. A shipment can have several of them';

-- The first shipment on a paper keeps the paper and its number
update ops.provider_invoice i set shipment_id = (select j.shipment_id from ops.provider_invoice_line l join ops.provider_job j on j.id = l.job_id where l.invoice_id = i.id order by l.place, l.id limit 1) where i.shipment_id is null;
-- A draft without a line says nothing yet, not even for which shipment
delete from ops.provider_invoice i where i.status = 'DRAFT' and i.shipment_id is null;

-- 2. Every other shipment gets a paper of its own, with the next number, the same days and the same decision -----------------------------------------------
do $$
declare i ops.provider_invoice; s record; p record; v_new uuid; v_pre text; v_no text; v_n integer; v_first boolean; v_papers uuid[];
begin
  for i in select * from ops.provider_invoice x where exists (select 1 from ops.provider_invoice_line l join ops.provider_job j on j.id = l.job_id where l.invoice_id = x.id and j.shipment_id <> x.shipment_id) order by x.issued_on nulls last, x.created_at, x.id loop
    v_papers := array[i.id];
    for s in select j.shipment_id from ops.provider_invoice_line l join ops.provider_job j on j.id = l.job_id where l.invoice_id = i.id and j.shipment_id <> i.shipment_id group by j.shipment_id order by min(l.place), j.shipment_id loop
      v_no := null;
      if i.invoice_no is not null and i.status <> 'DRAFT' then
        v_pre := case i.kind when 'CLAIM' then 'CLM' else 'INV' end || '-' || to_char(i.issued_on, 'YYYY') || '-';
        select coalesce(max(substring(x.invoice_no from '^' || v_pre || '([0-9]{4,9})$')::integer), 0) + 1 into v_n from ops.provider_invoice x where x.provider_organization_id = i.provider_organization_id;
        v_no := v_pre || lpad(v_n::text, greatest(4, length(v_n::text)), '0');
      end if;
      -- the number of the electronic invoice at the tax authority belongs to the first paper only
      insert into ops.provider_invoice (provider_organization_id, tenant_id, kind, shipment_id, status, invoice_no, issued_on, due_days, currency, note, created_by, created_at, sent_at, sent_by, decided_at, decided_by, reason)
        values (i.provider_organization_id, i.tenant_id, i.kind, s.shipment_id, i.status, v_no, i.issued_on, i.due_days, i.currency, i.note, i.created_by, i.created_at, i.sent_at, i.sent_by, i.decided_at, i.decided_by, i.reason) returning id into v_new;
      update ops.provider_invoice_line l set invoice_id = v_new from ops.provider_job j where j.id = l.job_id and l.invoice_id = i.id and j.shipment_id = s.shipment_id;
      v_papers := v_papers || v_new;
    end loop;
    -- the money that came in pays the papers one after the other
    for p in
      with paid as (select y.*, sum(y.amount) over (order by y.received_on, y.created_at, y.id) as upto from ops.provider_payment y where y.invoice_id = i.id and y.undone_at is null),
        owed as (select u.id, u.n, t.total, sum(t.total) over (order by u.n) as upto from unnest(v_papers) with ordinality u (id, n) cross join lateral ops.fn_provider_invoice_sums(u.id) t)
      select x.id as payment, o.id as paper, least(x.upto, case when o.n = cardinality(v_papers) then x.upto else o.upto end) - greatest(x.upto - x.amount, o.upto - o.total) as amount, row_number() over (partition by x.id order by o.n) = 1 as first
        from paid x join owed o on x.upto > o.upto - o.total and (x.upto - x.amount < o.upto or o.n = cardinality(v_papers)) order by x.upto, o.n
    loop
      if p.first then
        update ops.provider_payment y set invoice_id = p.paper, amount = p.amount where y.id = p.payment;
      else
        insert into ops.provider_payment (invoice_id, provider_organization_id, received_on, amount, reference, created_by, created_at)
          select p.paper, y.provider_organization_id, y.received_on, p.amount, y.reference, y.created_by, y.created_at from ops.provider_payment y where y.id = p.payment;
      end if;
    end loop;
    -- a claim request of which every line was refused is refused, and the reason of a refusal stands on the paper that has it
    if i.kind = 'CLAIM' and i.status = 'ACCEPTED' then
      update ops.provider_invoice x set status = 'DISPUTED', reason = (select string_agg(distinct y.refused_why, ' · ') from ops.provider_invoice_line y where y.invoice_id = x.id)
        where x.id = any (v_papers) and not exists (select 1 from ops.provider_invoice_line y where y.invoice_id = x.id and y.refused_why is null);
    end if;
  end loop;
end $$;

-- A draft of the demo that was deleted comes back at the next reset with its shipment
update core.demo_change c set old_row = c.old_row || jsonb_build_object('shipment_id', j.shipment_id)
  from core.demo_change l join ops.provider_job j on j.id::text = l.old_row ->> 'job_id'
  where c.table_name = 'ops.provider_invoice' and c.old_row is not null and not c.old_row ? 'shipment_id' and l.table_name = 'ops.provider_invoice_line' and l.old_row ->> 'invoice_id' = c.old_row ->> 'id';

alter table ops.provider_invoice alter column shipment_id set not null;
create index ix_provider_invoice_shipment on ops.provider_invoice (shipment_id);

-- 3. The database refuses a second shipment, whoever writes --------------------------------------------------------------------------------------------------
create function ops.fn_one_shipment() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if tg_table_name = 'provider_invoice_line' then
    if (select j.shipment_id from ops.provider_job j where j.id = new.job_id) is distinct from (select i.shipment_id from ops.provider_invoice i where i.id = new.invoice_id) then
      raise exception 'A claim request or an invoice is for one shipment only' using errcode = 'BKORD';
    end if;
  elsif exists (select 1 from ops.provider_invoice_line l join ops.provider_job j on j.id = l.job_id where l.invoice_id = new.id and j.shipment_id <> new.shipment_id) then
    raise exception 'A claim request or an invoice is for one shipment only' using errcode = 'BKORD';
  end if;
  return new;
end $$;
comment on function ops.fn_one_shipment() is 'Keeps every line of an invoice or a claim request on the one shipment of the paper';
revoke all on function ops.fn_one_shipment() from public, anon, authenticated;
create trigger trg_10_one_shipment before insert or update of invoice_id, job_id on ops.provider_invoice_line for each row execute function ops.fn_one_shipment();
create trigger trg_10_one_shipment before update of shipment_id on ops.provider_invoice for each row execute function ops.fn_one_shipment();

-- 4. The functions -----------------------------------------------------------------------------------------------------------------------------------------
select pg_temp.change('ops.fn_provider_invoice_row(ops.provider_invoice)', $a$'kind', i.kind,$a$, $b$'kind', i.kind, 'shipment', i.shipment_id, 'ref', (select x.reference from public.shipments x where x.id = i.shipment_id),$b$);
-- the jobs of the draft itself are always there, also when the customer has many newer ones
select pg_temp.change('public.fn_provider_to_invoice(uuid, uuid)',
  $a$jsonb_build_object('id', j.id, 'no',$a$, $b$jsonb_build_object('id', j.id, 'shipment', j.shipment_id, 'no',$b$,
  $a$order by x.given_at desc, x.seq desc limit 100$a$, $b$order by coalesce(x.shipment_id = (select i.shipment_id from ops.provider_invoice i where i.id = p_invoice and i.provider_organization_id = v), false) desc, x.given_at desc, x.seq desc limit 100$b$);
-- without a shipment, as the app asked until now, it is the one of the first line
select pg_temp.change('public.fn_provider_invoice_save(jsonb)',
  $a$v_kind text := case$a$, $b$v_shipment uuid := nullif(p ->> 'shipment', '')::uuid; v_kind text := case$b$,
  $a$raise exception 'Choose the customer'; end if;$a$, $b$raise exception 'Choose the customer'; end if;
  v_shipment := coalesce(v_shipment, (select x.shipment_id from ops.provider_job x where x.id = nullif(v_lines -> 0 ->> 'job', '')::uuid and x.provider_organization_id = v and x.tenant_id = v_customer), i.shipment_id);
  if v_shipment is null and jsonb_array_length(v_lines) > 0 then raise exception 'Choose a job of this customer for every line'; end if;
  if not exists (select 1 from ops.provider_job x where x.provider_organization_id = v and x.tenant_id = v_customer and x.shipment_id = v_shipment) then raise exception 'Choose the shipment'; end if;$b$,
  $a$(provider_organization_id, tenant_id, kind, invoice_no,$a$, $b$(provider_organization_id, tenant_id, kind, shipment_id, invoice_no,$b$,
  $a$values (v, v_customer, v_kind, v_no,$a$, $b$values (v, v_customer, v_kind, v_shipment, v_no,$b$,
  $a$    update ops.provider_invoice x set invoice_no = v_no,$a$, $b$    delete from ops.provider_invoice_line x where x.invoice_id = v_id;
    update ops.provider_invoice x set shipment_id = v_shipment, invoice_no = v_no,$b$,
  $a$where x.id = v_id;
    delete from ops.provider_invoice_line x where x.invoice_id = v_id;
  end if;$a$, $b$where x.id = v_id;
  end if;$b$,
  $a$raise exception 'Choose a job of this customer for every line'; end if;
    if nullif(btrim$a$, $b$raise exception 'Choose a job of this customer for every line'; end if;
    if j.shipment_id <> v_shipment then raise exception 'A claim request or an invoice is for one shipment only' using errcode = 'BKORD'; end if;
    if nullif(btrim$b$);
select pg_temp.change('public.fn_provider_invoice_cancel(uuid, text)',
  $a$(provider_organization_id, tenant_id, kind, due_days,$a$, $b$(provider_organization_id, tenant_id, kind, shipment_id, due_days,$b$,
  $a$values (i.provider_organization_id, i.tenant_id, i.kind, i.due_days,$a$, $b$values (i.provider_organization_id, i.tenant_id, i.kind, i.shipment_id, i.due_days,$b$);

select public.fn_app_change_note('Service providers', 'One invoice or claim request of a service provider is for one shipment. On NEW INVOICE and NEW CLAIM REQUEST the provider chooses the shipment after the customer, and then only the services or payment receipts of that shipment. A paper can hold many services or receipts, and a shipment can have several invoices and claim requests. Papers that covered more than one shipment were divided: the first shipment kept the number, each other one got the next number.');
