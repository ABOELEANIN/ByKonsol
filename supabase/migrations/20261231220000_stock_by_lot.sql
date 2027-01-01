set local lock_timeout = '3s';
-- Stock by lot from local shipments (docs/adr/0085): goods of an LIN come into stock with their GRN and lot numbers, goods of an LOU
-- leave it by lot, damaged goods stand in quarantine, and goods with suspended duty are not loaded before Customs recorded the sale.

-- 1. What happens to a lot at the warehouse ------------------------------------------------------------------------------------------
create table goods_services.lot_entry (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  organization_uid core.org_uid not null,
  item_code text not null,
  lot_no text not null,
  kind text not null check (kind in ('RECEIPT', 'OPENING', 'LOADING', 'HELD', 'USABLE', 'DISCARDED', 'CORRECTION', 'CUSTOMS_OK')),
  qty numeric(28,10) not null check (qty > 0),
  usable numeric(28,10) not null default 0,
  held numeric(28,10) not null default 0,
  on_day date not null,
  paper_no text check (length(btrim(paper_no)) between 1 and 60),
  why text check (length(btrim(why)) between 1 and 2000),
  shipment_id uuid references public.shipments (id),
  shipment_line_id uuid references ops.shipment_line (id),
  reverses_id uuid unique references goods_services.lot_entry (id),
  corrects_id uuid references goods_services.lot_entry (id),
  request_key uuid unique,
  entered_at timestamptz not null default now(),
  entered_by uuid default auth.uid() references public.users (id) on delete set null,
  foreign key (organization_uid, item_code, lot_no) references goods_services.lot (organization_uid, item_code, lot_no) on update cascade deferrable,
  check (kind not in ('RECEIPT', 'OPENING', 'DISCARDED', 'CUSTOMS_OK') or paper_no is not null),
  check (kind not in ('HELD', 'USABLE', 'CORRECTION') and reverses_id is null or why is not null),
  check ((kind in ('RECEIPT', 'LOADING')) = (shipment_line_id is not null) and (shipment_line_id is null) = (shipment_id is null))
);
comment on table goods_services.lot_entry is '[Stock by lot, entries|Goods & Services|lot_no|item_code,kind,qty,on_day,paper_no] What the warehouse did with a lot: received with its GRN number, opening stock, loaded, held in quarantine, usable again, discarded, corrected. Never changed or deleted: a mistake is put right by a linked counter entry.';
comment on column goods_services.lot_entry.usable is 'What this entry changes in the usable quantity beside goods_services.lot.qty, which stays the quantity that was received first';
comment on column goods_services.lot_entry.held is 'What this entry changes in the quantity in quarantine';
comment on column goods_services.lot_entry.request_key is 'Made by the page once: the same entry sent twice counts once';
create index lot_entry_lot_idx on goods_services.lot_entry (organization_uid, item_code, lot_no);
create index lot_entry_shipment_idx on goods_services.lot_entry (shipment_id) where shipment_id is not null;
create index lot_entry_line_idx on goods_services.lot_entry (shipment_line_id) where shipment_line_id is not null;
create index lot_entry_corrects_idx on goods_services.lot_entry (corrects_id) where corrects_id is not null;
create index lot_entry_tenant_idx on goods_services.lot_entry (tenant_id);
create index lot_entry_by_idx on goods_services.lot_entry (entered_by);
alter table goods_services.lot_entry enable row level security;
create policy tenant_read on goods_services.lot_entry for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) and (select public.fn_has_work()));
revoke all on goods_services.lot_entry from anon, authenticated;
grant select on goods_services.lot_entry to authenticated;
select audit.fn_attach('goods_services.lot_entry');

-- a person who leaves is taken out of the entries, nothing else changes in them
create function goods_services.trg_lot_entry_stays() returns trigger language plpgsql set search_path to '' as $$
begin
  if tg_op = 'UPDATE' and to_jsonb(new) - '{organization_uid,item_code,entered_by}'::text[] = to_jsonb(old) - '{organization_uid,item_code,entered_by}'::text[]
    and (new.entered_by is null or new.entered_by is not distinct from old.entered_by) then return new; end if;
  raise exception 'Entries of the stock are never changed or deleted. Correct them with a new entry.' using errcode = '42501';
end $$;
create trigger trg_10_stays before update or delete on goods_services.lot_entry for each row execute function goods_services.trg_lot_entry_stays();

-- Shipments unloaded before today are listed apart: their goods may be used already, so a person decides which ones to take over
alter table ops.warehouse_work add column from_before boolean not null default false;
update ops.warehouse_work set from_before = true where kind = 'UNLOAD' and done_at is not null;
comment on column ops.warehouse_work.from_before is 'Unloaded before stock by lot existed: a person decides whether its goods come into stock';

-- 2. How much of a lot is there ------------------------------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION goods_services.lot_available(p_company text, p_item text, p_lot text)
 RETURNS numeric
 LANGUAGE plpgsql
 STABLE
 SET search_path TO 'goods_services', 'core', 'extensions', 'pg_temp'
AS $function$
declare v numeric;
begin
  select l.qty
         - coalesce((select sum(c.qty) from goods_services.lot_consumption c
                     where c.organization_uid = l.organization_uid and c.input_item = l.item_code and c.input_lot = l.lot_no), 0)
         - coalesce((select sum(a.qty) from goods_services.export_consumption_alloc a
                     where a.organization_uid = l.organization_uid and a.input_item = l.item_code and a.input_lot = l.lot_no
                       and a.lot_consumption_id is null), 0)
         - coalesce((select sum(case when r.kind = 'RELEASE' then r.qty else -r.qty end) from goods_services.custody_release r
                     where r.organization_uid = l.organization_uid and r.item_code = l.item_code and r.lot_no = l.lot_no), 0)
         + coalesce((select sum(e.usable) from goods_services.lot_entry e
                     where e.organization_uid = l.organization_uid and e.item_code = l.item_code and e.lot_no = l.lot_no), 0)
    into v
    from goods_services.lot l where l.organization_uid = p_company and l.item_code = p_item and l.lot_no = p_lot;
  return v;
end;
$function$;
create or replace view goods_services.custody_balance as
 WITH alloc AS (
         SELECT a_1.organization_uid AS company_uid,
            a_1.input_item,
            a_1.input_lot,
            sum(a_1.qty) AS written_off,
            sum(a_1.qty) FILTER (WHERE (a_1.lot_consumption_id IS NULL)) AS unlinked
           FROM goods_services.export_consumption_alloc a_1
          GROUP BY a_1.organization_uid, a_1.input_item, a_1.input_lot
        ), genealogy AS (
         SELECT c.organization_uid AS company_uid,
            c.input_item,
            c.input_lot,
            sum(c.qty) AS consumed
           FROM goods_services.lot_consumption c
          GROUP BY c.organization_uid, c.input_item, c.input_lot
        ), ext AS (
         SELECT e_1.organization_uid AS company_uid,
            e_1.item_code,
            e_1.lot_no,
            sum(e_1.months) AS ext_months
           FROM goods_services.lot_period_extension e_1
          GROUP BY e_1.organization_uid, e_1.item_code, e_1.lot_no
        ), rel AS (
         SELECT r_1.organization_uid AS company_uid,
            r_1.item_code,
            r_1.lot_no,
            sum(
                CASE
                    WHEN (r_1.kind = 'RELEASE'::text) THEN r_1.qty
                    ELSE (- r_1.qty)
                END) AS released
           FROM goods_services.custody_release r_1
          GROUP BY r_1.organization_uid, r_1.item_code, r_1.lot_no
        )
 SELECT l.organization_uid,
    l.item_code,
    l.lot_no,
    l.site_code,
    l.customs_regime,
    l.declaration_ref,
    l.consignment_ref,
    l.origin_country,
    l.qty AS received_qty,
    COALESCE(g.consumed, (0)::numeric) AS consumed_qty,
    COALESCE(a.written_off, (0)::numeric) AS export_written_off_qty,
    (((l.qty - COALESCE(g.consumed, (0)::numeric)) - COALESCE(a.unlinked, (0)::numeric)) - COALESCE(r.released, (0)::numeric)) + COALESCE((SELECT sum(w.usable) FROM goods_services.lot_entry w WHERE w.organization_uid::text = l.organization_uid::text AND w.item_code = l.item_code AND w.lot_no = l.lot_no), (0)::numeric) AS balance_qty,
    l.customs_release_date,
    s.scheme_code AS ta_scheme,
        CASE
            WHEN ((l.customs_release_date IS NOT NULL) AND (s.scheme_code IS NOT NULL) AND ((s.period_months IS NOT NULL) OR (s.period_days IS NOT NULL))) THEN (((l.customs_release_date + make_interval(months => (COALESCE(s.period_months, 0) + (COALESCE(e.ext_months, (0)::bigint))::integer))) + make_interval(days => COALESCE(s.period_days, 0))))::date
            ELSE NULL::date
        END AS deadline,
    COALESCE(r.released, (0)::numeric) AS released_qty,
    l.declaration_line_id
   FROM (((((goods_services.lot l
     LEFT JOIN genealogy g ON ((((g.company_uid)::text = (l.organization_uid)::text) AND (g.input_item = l.item_code) AND (g.input_lot = l.lot_no))))
     LEFT JOIN alloc a ON ((((a.company_uid)::text = (l.organization_uid)::text) AND (a.input_item = l.item_code) AND (a.input_lot = l.lot_no))))
     LEFT JOIN ext e ON ((((e.company_uid)::text = (l.organization_uid)::text) AND (e.item_code = l.item_code) AND (e.lot_no = l.lot_no))))
     LEFT JOIN rel r ON ((((r.company_uid)::text = (l.organization_uid)::text) AND (r.item_code = l.item_code) AND (r.lot_no = l.lot_no))))
     LEFT JOIN LATERAL ( SELECT es.scheme_code,
            es.period_months,
            es.period_days
           FROM goods_services.entitlement_scheme es
          WHERE ((es.kind =
                CASE l.customs_regime
                    WHEN 'TEMPORARY_ADMISSION'::text THEN 'TEMPORARY_ADMISSION'::text
                    WHEN 'DRAWBACK'::text THEN 'DRAWBACK'::text
                    WHEN 'FREE_ZONE'::text THEN 'FREE_ZONE'::text
                    WHEN 'ECONOMIC_ZONE'::text THEN 'ECONOMIC_ZONE'::text
                    ELSE NULL::text
                END) AND (es.scheme_code ~~ ("substring"((l.organization_uid)::text, 1, 2) || '-%'::text)) AND (es.effective_from <= COALESCE(l.customs_release_date, l.received_on)) AND ((es.effective_to IS NULL) OR (es.effective_to >= COALESCE(l.customs_release_date, l.received_on))))
          ORDER BY es.effective_from DESC
         LIMIT 1) s ON (true))
  WHERE ((l.customs_regime = ANY (ARRAY['TEMPORARY_ADMISSION'::text, 'DRAWBACK'::text, 'FREE_ZONE'::text, 'ECONOMIC_ZONE'::text, 'BONDED'::text])) OR (l.declaration_line_id IS NOT NULL));
CREATE OR REPLACE FUNCTION cst.fn_lot_places(p_org text, p_item text, p_lot text)
 RETURNS TABLE(raw_qty numeric, wip_qty numeric, made_qty numeric, sold_qty numeric, exported_qty numeric, scrapped_qty numeric, other_qty numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with z as (select l.qty from goods_services.lot l where l.organization_uid = p_org and l.item_code = p_item and l.lot_no = p_lot),
    used as (select coalesce(sum(c.qty), 0) as qty from goods_services.lot_consumption c where c.organization_uid = p_org and c.input_item = p_item and c.input_lot = p_lot),
    gone as (select coalesce(sum(a.qty), 0) as qty from goods_services.export_consumption_alloc a where a.organization_uid = p_org and a.input_item = p_item and a.input_lot = p_lot),
    rel as (select coalesce(sum(r.n) filter (where r.reason = 'LOCAL_USE_DUTY_PAID'), 0) as sold, coalesce(sum(r.n) filter (where r.reason = 'RE_EXPORTED_AS_IS'), 0) as back, coalesce(sum(r.n) filter (where r.reason = 'DESTROYED'), 0) as destroyed, coalesce(sum(r.n) filter (where r.reason = 'OTHER'), 0) as other
      from (select x.reason, case x.kind when 'RELEASE' then x.qty else -x.qty end as n from goods_services.custody_release x where x.organization_uid = p_org and x.item_code = p_item and x.lot_no = p_lot
        -- goods loaded for a local customer are sold; what the warehouse held back, threw away or corrected is something else
        union all select case e.kind when 'LOADING' then 'LOCAL_USE_DUTY_PAID' else 'OTHER' end, -e.usable from goods_services.lot_entry e where e.organization_uid = p_org and e.item_code = p_item and e.lot_no = p_lot and e.usable <> 0) r),
    made as (select coalesce(sum(greatest(cst.fn_making_left(o.id, p_item, p_lot), 0)) filter (where o.status = 'OPEN'), 0) as wip, coalesce(sum(greatest(cst.fn_making_left(o.id, p_item, p_lot), 0)) filter (where o.status = 'FINISHED'), 0) as done,
        coalesce(sum((select coalesce(sum(case when m.reverses_id is null then m.qty else -m.qty end), 0) from cst.making_move m where m.order_id = o.id and m.item_code = p_item and m.lot_no = p_lot and m.kind in ('SCRAP', 'WASTE', 'LOSS'))), 0) as lost
      from cst.making_order o where o.tenant_id = (select g.organization_id from core.organizations g where g.org_uid = p_org) and exists (select 1 from cst.making_move m where m.order_id = o.id and m.item_code = p_item and m.lot_no = p_lot)),
    x as (select z.qty, greatest(used.qty, made.done) as product, made.wip, made.lost + rel.destroyed as lost, gone.qty as exported, rel.* from z, used, gone, rel, made)
  -- goods that left count once: first what was made of the lot, then the lot itself
  select x.qty - greatest(x.product, x.exported) - x.wip - x.lost - x.sold - x.back - x.other, x.wip, greatest(x.product - x.exported, 0), x.sold, x.exported + x.back, x.lost, x.other from x
$function$;
create function goods_services.fn_stock_item(p_org text, p_item text) returns boolean language sql stable set search_path to '' as $$
  select exists (select 1 from goods_services.goods_services g where g.organization_uid = p_org and g.item_code = p_item and not g.is_service and not g.is_template) and not goods_services.is_asset(p_org, p_item)
$$;
comment on function goods_services.fn_stock_item(text, text) is 'Goods that are kept in stock: no service, no template, no machine, tool or sample';

create function goods_services.fn_factor(p_org text, p_item text, p_uom text) returns numeric language plpgsql stable set search_path to '' as $$
declare v_base text := (select g.base_uom from goods_services.goods_services g where g.organization_uid = p_org and g.item_code = p_item);
begin
  return nullif(goods_services.convert_qty(p_org, p_item, 1, coalesce(p_uom, v_base), v_base), 0);
exception when others then return null;
end $$;
comment on function goods_services.fn_factor(text, text, text) is 'How many units of the goods one unit of an order line is; empty when nobody entered how they are counted';

-- Production with imported goods whose duty is not paid: every lot that went into it, and into that one, is looked at
create function goods_services.fn_made_under_customs(p_org text, p_item text, p_lot text) returns boolean language sql stable set search_path to '' as $$
  with recursive z (item_code, lot_no) as (
    select p_item, p_lot
    union select c.input_item, c.input_lot from z join goods_services.lot_consumption c on c.organization_uid = p_org and c.output_item = z.item_code and c.output_lot = z.lot_no)
  select exists (select 1 from z join goods_services.lot l on l.organization_uid = p_org and l.item_code = z.item_code and l.lot_no = z.lot_no where l.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED'))
$$;

create function goods_services.fn_lot_loadable(p_org text, p_item text, p_lot text, out customs boolean, out own boolean, out have numeric, out may numeric) language plpgsql stable set search_path to '' as $$
declare l goods_services.lot; v_loaded numeric; v_ok numeric;
begin
  select * into l from goods_services.lot x where x.organization_uid = p_org and x.item_code = p_item and x.lot_no = p_lot;
  if l.lot_no is null then return; end if;
  have := greatest(0, goods_services.lot_available(p_org, p_item, p_lot));
  own := l.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED');
  customs := own or l.lot_source = 'PRODUCTION' and goods_services.fn_made_under_customs(p_org, p_item, p_lot);
  if not customs then may := have; return; end if;
  select coalesce(sum(case when e.reverses_id is null then e.qty else -e.qty end) filter (where e.kind = 'LOADING'), 0), coalesce(sum(case when e.reverses_id is null then e.qty else -e.qty end) filter (where e.kind = 'CUSTOMS_OK'), 0)
    into v_loaded, v_ok from goods_services.lot_entry e where e.organization_uid = p_org and e.item_code = p_item and e.lot_no = p_lot;
  if own then
    -- what Customs released for the local market has left the lot already; it waits to be loaded
    select coalesce(sum(case r.kind when 'RELEASE' then r.qty else -r.qty end), 0) into v_ok from goods_services.custody_release r where r.organization_uid = p_org and r.item_code = p_item and r.lot_no = p_lot and r.reason = 'LOCAL_USE_DUTY_PAID';
    may := greatest(0, v_ok - v_loaded); have := have + may;
  else may := least(have, greatest(0, v_ok - v_loaded)); end if;
end $$;
comment on function goods_services.fn_lot_loadable(text, text, text) is 'How much of a lot may be loaded for a local customer: all that is usable, or, when its duty is not paid, what Customs recorded and is not loaded yet';

-- 3. The second stock book, goods_services.stock_move, follows every entry -------------------------------------------------------------
create function goods_services.fn_stock_put(p_org text, p_item text, p_lot text, p_site text, p_qty numeric, p_type text, p_held boolean, p_day date, p_ref text, p_note text) returns void language plpgsql set search_path to '' as $$
declare v_left numeric := -p_qty; r record; v_take numeric;
  v_type text := case when p_qty > 0 and p_type in ('OPENING', 'RECEIPT', 'TRANSFER_IN', 'PRODUCE') or p_qty < 0 and p_type in ('ISSUE', 'TRANSFER_OUT', 'CONSUME', 'SCRAP') then p_type else 'ADJUST' end;
begin
  if p_qty > 0 then
    insert into goods_services.stock_move (organization_uid, item_code, site_code, bin_code, lot_no, qty, move_type, moved_at, source_doc_type, source_doc_ref, note)
      values (p_org, p_item, p_site, case when p_held then 'QUARANTINE' end, p_lot, p_qty, v_type, p_day, 'LOT', p_ref, p_note);
    return;
  end if;
  -- goods leave from the site of the lot first, then from where they were moved to
  for r in select m.site_code, m.bin_code, sum(m.qty) as there from goods_services.stock_move m where m.organization_uid = p_org and m.item_code = p_item and m.lot_no = p_lot and (coalesce(m.bin_code, '') = 'QUARANTINE') = p_held
    group by 1, 2 having sum(m.qty) > 0 order by m.site_code = p_site desc, m.bin_code nulls first, m.site_code
  loop
    exit when v_left <= 0;
    v_take := least(v_left, r.there); v_left := v_left - v_take;
    insert into goods_services.stock_move (organization_uid, item_code, site_code, bin_code, lot_no, qty, move_type, moved_at, source_doc_type, source_doc_ref, note)
      values (p_org, p_item, r.site_code, r.bin_code, p_lot, -v_take, v_type, p_day, 'LOT', p_ref, p_note);
  end loop;
end $$;

create function goods_services.trg_stock_follows() returns trigger language plpgsql security definer set search_path to '' as $$
declare n jsonb := to_jsonb(new); v_org text := new.organization_uid; v_item text := coalesce(n ->> 'item_code', n ->> 'input_item'); v_lot text := coalesce(n ->> 'lot_no', n ->> 'input_lot'); v_site text; v_known boolean; v_have numeric; v_held numeric;
begin
  if tg_table_name = 'lot' then
    perform goods_services.fn_stock_put(v_org, v_item, v_lot, new.site_code, new.qty, case new.lot_source when 'PRODUCTION' then 'PRODUCE' else new.lot_source end, false, new.received_on, new.declaration_ref, null);
    return null;
  end if;
  select l.site_code into v_site from goods_services.lot l where l.organization_uid = v_org and l.item_code = v_item and l.lot_no = v_lot;
  v_known := exists (select 1 from goods_services.stock_move m where m.organization_uid = v_org and m.item_code = v_item and m.lot_no = v_lot);
  if tg_table_name = 'lot_entry' then
    if not v_known then
      -- a lot from before this release: the second book takes over what was there
      v_have := goods_services.lot_available(v_org, v_item, v_lot) - new.usable;
      if v_have > 0 then perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, v_have, 'ADJUST', false, new.on_day, null, 'Taken over from the lot'); end if;
    end if;
    if new.usable <> 0 then perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, new.usable, case when new.reverses_id is not null then 'ADJUST' else
      case new.kind when 'LOADING' then 'ISSUE' when 'RECEIPT' then case when new.usable > 0 then 'RECEIPT' else 'TRANSFER_OUT' end when 'HELD' then 'TRANSFER_OUT' when 'USABLE' then 'TRANSFER_IN' else 'ADJUST' end end, false, new.on_day, new.paper_no, new.why); end if;
    if new.held <> 0 then perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, new.held, case when new.reverses_id is not null then 'ADJUST' else
      case new.kind when 'DISCARDED' then 'SCRAP' when 'USABLE' then 'TRANSFER_OUT' else 'TRANSFER_IN' end end, true, new.on_day, new.paper_no, new.why); end if;
    return null;
  end if;
  -- goods in quarantine and goods that were loaded are not used in production or exported
  if goods_services.lot_available(v_org, v_item, v_lot) < 0 and exists (select 1 from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = v_item and e.lot_no = v_lot) then
    raise exception 'Not so much of lot % is usable. Goods in quarantine and goods that were loaded cannot be used.', v_lot using errcode = '23514'; end if;
  if tg_table_name = 'custody_release' and n ->> 'kind' = 'REVERSAL' and n ->> 'reason' = 'LOCAL_USE_DUTY_PAID' then
    select coalesce(sum(case r.kind when 'RELEASE' then r.qty else -r.qty end), 0) into v_have from goods_services.custody_release r where r.organization_uid = v_org and r.item_code = v_item and r.lot_no = v_lot and r.reason = 'LOCAL_USE_DUTY_PAID';
    select coalesce(sum(case when e.reverses_id is null then e.qty else -e.qty end), 0) into v_held from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = v_item and e.lot_no = v_lot and e.kind = 'LOADING';
    if v_have < v_held then raise exception 'These goods were loaded for a local customer already. Open the loading again first.' using errcode = '23514'; end if;
  end if;
  if not v_known then return null; end if;
  if tg_table_name = 'lot_consumption' then
    perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, -new.qty, 'CONSUME', false, (n ->> 'consumed_on')::date, n ->> 'output_lot', null);
  elsif tg_table_name = 'custody_release' then
    perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, case n ->> 'kind' when 'RELEASE' then -new.qty else new.qty end, case n ->> 'reason' when 'DESTROYED' then 'SCRAP' else 'ISSUE' end, false, (n ->> 'released_on')::date, n ->> 'declaration_ref', null);
  elsif n ->> 'lot_consumption_id' is null then
    perform goods_services.fn_stock_put(v_org, v_item, v_lot, v_site, -new.qty, 'ISSUE', false, current_date, null, null);
  end if;
  return null;
end $$;
create trigger trg_80_stock_follows after insert on goods_services.lot for each row execute function goods_services.trg_stock_follows();
create trigger trg_80_stock_follows after insert on goods_services.lot_entry for each row execute function goods_services.trg_stock_follows();
create trigger trg_80_stock_follows after insert on goods_services.lot_consumption for each row execute function goods_services.trg_stock_follows();
create trigger trg_80_stock_follows after insert on goods_services.export_consumption_alloc for each row execute function goods_services.trg_stock_follows();
create trigger trg_80_stock_follows after insert on goods_services.custody_release for each row execute function goods_services.trg_stock_follows();

-- 4. Loading an LOU takes the goods out by lot -----------------------------------------------------------------------------------------
create function goods_services.fn_load_lots(s public.shipments, p_line uuid, p_item text, p_uom text, p_qty numeric, p_named jsonb, p_day date, p_paper text) returns void language plpgsql set search_path to '' as $$
declare v_org text := core.tenant_org(s.tenant_id); v_f numeric; v_need numeric; v_named numeric := 0; v_have numeric; v_may numeric; r record; z record; v_qty numeric;
begin
  if p_item is null or not goods_services.fn_stock_item(v_org, p_item) then return; end if;
  perform 1 from goods_services.lot l where l.organization_uid = v_org and l.item_code = p_item order by l.lot_no for update;
  select coalesce(sum(x.have), 0), coalesce(sum(x.may), 0) into v_have, v_may from goods_services.lot l cross join lateral goods_services.fn_lot_loadable(v_org, p_item, l.lot_no) x where l.organization_uid = v_org and l.item_code = p_item;
  if v_have <= 0 and jsonb_array_length(p_named) = 0 then return; end if; -- never brought into stock: loaded, and marked on the page
  v_f := goods_services.fn_factor(v_org, p_item, p_uom);
  if v_f is null then raise exception '% cannot be counted in %. Enter in Goods & Services how many units of the goods one of them is.', p_item, p_uom using errcode = 'BKORD'; end if;
  v_need := least(round(p_qty * v_f, 6), v_have);
  begin
    for r in select x.lot, sum(x.qty::numeric) as qty from jsonb_to_recordset(p_named) x (lot text, qty text) where nullif(btrim(x.qty), '') is not null group by x.lot order by x.lot loop
      v_qty := round(r.qty * v_f, 6);
      if v_qty is null or v_qty = 'NaN' or v_qty < 0 then raise exception 'Enter the quantity of every lot' using errcode = 'BKORD'; end if;
      continue when v_qty = 0;
      select * into z from goods_services.fn_lot_loadable(v_org, p_item, r.lot);
      if z.have is null then raise exception 'There is no lot % of %', r.lot, p_item using errcode = 'BKORD'; end if;
      if v_qty > z.may + 0.000001 then
        if z.customs then raise exception 'The duty of lot % is not paid. Customs has to record the local sale first: % may be loaded now.', r.lot, trim_scale(round(z.may / v_f, 4)) using errcode = 'BKORD'; end if;
        raise exception 'Only % of lot % can be loaded', trim_scale(round(z.may / v_f, 4)), r.lot using errcode = 'BKORD';
      end if;
      insert into goods_services.lot_entry (tenant_id, organization_uid, item_code, lot_no, kind, qty, usable, on_day, paper_no, shipment_id, shipment_line_id)
        values (s.tenant_id, v_org, p_item, r.lot, 'LOADING', v_qty, case when z.own then 0 else -v_qty end, p_day, p_paper, s.id, p_line);
      v_named := v_named + v_qty;
    end loop;
  exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'Enter the quantity of every lot' using errcode = 'BKORD'; end;
  if abs(v_named - v_need) > 0.00001 then
    if v_may < v_need - 0.00001 and v_named < v_need then raise exception 'The duty of % is not paid. Customs has to record the local sale first: % may be loaded now.', p_item, trim_scale(round(v_may / v_f, 4)) using errcode = 'BKORD'; end if;
    raise exception 'Name the lots of %: % are loaded, the lots make %', p_item, trim_scale(round(v_need / v_f, 4)), trim_scale(round(v_named / v_f, 4)) using errcode = 'BKORD';
  end if;
end $$;

-- Opened again, the work of the warehouse takes its entries back; the entries stay and are linked
create function goods_services.fn_lots_undo(p_shipment uuid, p_why text) returns void language plpgsql set search_path to '' as $$
declare e goods_services.lot_entry;
begin
  for e in select * from goods_services.lot_entry x where x.shipment_id = p_shipment and x.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = x.id) order by x.entered_at, x.id loop
    perform 1 from goods_services.lot l where l.organization_uid = e.organization_uid and l.item_code = e.item_code and l.lot_no = e.lot_no for update;
    if e.kind = 'RECEIPT' and (goods_services.lot_available(e.organization_uid, e.item_code, e.lot_no) < e.qty - e.held
      or (select coalesce(sum(h.held), 0) from goods_services.lot_entry h where h.organization_uid = e.organization_uid and h.item_code = e.item_code and h.lot_no = e.lot_no) < e.held) then
      raise exception 'Goods of lot % are used, loaded or corrected already. Correct the quantity of the lot in the tab STOCK instead.', e.lot_no using errcode = 'BKORD'; end if;
    insert into goods_services.lot_entry (tenant_id, organization_uid, item_code, lot_no, kind, qty, usable, held, on_day, paper_no, why, shipment_id, shipment_line_id, reverses_id)
      values (e.tenant_id, e.organization_uid, e.item_code, e.lot_no, e.kind, e.qty, case e.kind when 'RECEIPT' then e.held - e.qty else -e.usable end, -e.held, current_date, e.paper_no, p_why, e.shipment_id, e.shipment_line_id, e.id);
  end loop;
end $$;

-- 5. What the pages show ---------------------------------------------------------------------------------------------------------------
create function goods_services.fn_receipt_waits(p_shipment uuid) returns boolean language sql stable set search_path to '' as $$
  select exists (select 1 from ops.warehouse_work w join ops.warehouse_line k on k.shipment_id = w.shipment_id join ops.shipment_line x on x.id = k.shipment_line_id join public.purchase_order_lines p on p.id = x.po_line_id
    where w.shipment_id = p_shipment and w.kind = 'UNLOAD' and w.done_at is not null and k.quantity > 0 and goods_services.fn_stock_item(core.tenant_org(w.tenant_id), p.item_code)
      and not exists (select 1 from goods_services.lot_entry e where e.shipment_line_id = k.shipment_line_id and e.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id)))
$$;
comment on function goods_services.fn_receipt_waits(uuid) is 'Goods were unloaded and wait for their GRN number and lot numbers';

create function goods_services.fn_sites(p_org text) returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code', x.site_code, 'name', coalesce(x.name_en, x.name_ar), 'customs', x.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED')) order by x.site_code), '[]')
  from goods_services.site x where x.organization_uid = p_org and x.effective_from <= current_date and (x.effective_to is null or x.effective_to >= current_date)
$$;
create function goods_services.fn_receipt_seen(s public.shipments) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object('waits', goods_services.fn_receipt_waits(s.id), 'earlier', w.from_before, 'may', public.fn_can_work_warehouse() and public.fn_has_work() and (public.is_platform_admin() or s.tenant_id = public.current_tenant_id()),
    'sites', goods_services.fn_sites(core.tenant_org(s.tenant_id)),
    'site', coalesce((select l.site_code from goods_services.lot_entry e join goods_services.lot l on l.organization_uid = e.organization_uid and l.item_code = e.item_code and l.lot_no = e.lot_no where e.shipment_id = s.id and e.kind = 'RECEIPT' order by e.entered_at desc limit 1),
      (select x.site_code from goods_services.site x join core.org_locations o on o.id = x.org_location_id where x.organization_uid = core.tenant_org(s.tenant_id) and o.site_id = s.own_site_id order by x.site_code limit 1),
      (select x.site_code from goods_services.site x where x.organization_uid = core.tenant_org(s.tenant_id) order by x.customs_regime <> 'DOMESTIC', x.site_code limit 1)))
  from ops.warehouse_work w where w.shipment_id = s.id
$$;
create function goods_services.fn_line_stock(p_tenant uuid, p_line uuid, p_item text, p_uom text, p_kind text, p_done boolean) returns jsonb language plpgsql stable set search_path to '' as $$
declare v_org text := core.tenant_org(p_tenant); v_f numeric; v jsonb; v_got jsonb;
begin
  if p_item is null or not goods_services.fn_stock_item(v_org, p_item) then return jsonb_build_object('stocked', false); end if;
  v_f := goods_services.fn_factor(v_org, p_item, p_uom);
  v := jsonb_build_object('stocked', true, 'counted', v_f is not null);
  if p_done then
    select coalesce(jsonb_agg(jsonb_build_object('lot', e.lot_no, 'qty', trim_scale(round(e.qty / coalesce(v_f, 1), 4)), 'damaged', trim_scale(round(e.held / coalesce(v_f, 1), 4))) order by e.lot_no), '[]') into v_got
      from goods_services.lot_entry e where e.shipment_line_id = p_line and e.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id);
    v := v || jsonb_build_object('got', v_got);
  end if;
  -- the lots to choose from, and beside a receipt the ones that are there, so that nothing is counted twice
  if p_kind = 'LOAD' and not p_done or p_kind = 'UNLOAD' and p_done and v_got = '[]' then
    v := v || jsonb_build_object('lots', coalesce((select jsonb_agg(jsonb_build_object('lot', z.lot_no, 'have', trim_scale(round(z.have / coalesce(v_f, 1), 4)), 'may', trim_scale(round(z.may / coalesce(v_f, 1), 4)), 'customs', z.customs, 'day', z.received_on, 'by_hand', z.by_hand, 'own_use', z.own_use) order by z.received_on, z.lot_no)
      from (select l.lot_no, l.received_on, x.have, x.may, x.customs, l.declaration_line_id is null and l.lot_source <> 'PRODUCTION' and not exists (select 1 from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = p_item and e.lot_no = l.lot_no and e.kind in ('RECEIPT', 'OPENING')) as by_hand,
          coalesce((select h.trade_capacity = 'IOU' from cst.declaration_line d join cst.declaration c on c.id = d.declaration_id join public.shipments h on h.id = c.shipment_id where d.id = l.declaration_line_id), false) as own_use
        from goods_services.lot l cross join lateral goods_services.fn_lot_loadable(v_org, p_item, l.lot_no) x where l.organization_uid = v_org and l.item_code = p_item and x.have > 0 order by l.received_on, l.lot_no limit 100) z), '[]'));
  end if;
  return v;
end $$;

CREATE OR REPLACE FUNCTION goods_services.guard_lot()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'goods_services', 'core', 'pg_temp'
AS $function$
declare
  k text;
  v_fill constant text[] := '{invoice_value,invoice_currency,fx_rate,fx_date,pallets,customs_release_date,manufactured_on,expiry_date}';
  v_keys constant text[] := '{organization_uid,item_code,site_code,partner_uid,pack_code}';
  v_life integer;
begin
  if tg_op = 'INSERT' then
    select customs_regime into new.customs_regime from goods_services.site
     where organization_uid = new.organization_uid and site_code = new.site_code;
    -- goods of a local purchase never stand under customs, whatever else is kept at the site
    if current_setting('item.local_receipt', true) = 'on' then new.customs_regime := 'DOMESTIC'; end if;
    if new.declaration_line_id is not null then
      declare dl cst.declaration_line; dc cst.declaration;
      begin
        select * into dl from cst.declaration_line where id = new.declaration_line_id;
        select * into dc from cst.declaration where id = dl.declaration_id;
        if dc.id is null or dc.direction <> 'IMPORT' then
          raise exception 'lot %: not an import customs declaration line', new.lot_no using errcode = '22023';
        end if;
        if dl.item_code is distinct from new.item_code or coalesce(dl.organization_uid, new.organization_uid) <> new.organization_uid then
          raise exception 'lot %: ICD line % is for goods/service %, not %', new.lot_no, dl.line_no, dl.item_code, new.item_code using errcode = '22023';
        end if;
        new.declaration_ref := coalesce(new.declaration_ref, dc.declaration_no);
        new.customs_release_date := coalesce(new.customs_release_date, dc.released_at::date);
        -- the ICD regime wins; economic zone / bonded sites keep their own
        if coalesce(new.customs_regime, '') not in ('ECONOMIC_ZONE', 'BONDED') then
          new.customs_regime := coalesce(case dc.regime when 'TEMP_ADMISSION' then 'TEMPORARY_ADMISSION'
                                  when 'DRAWBACK' then 'DRAWBACK' when 'FREE_ZONE' then 'FREE_ZONE' when 'ECONOMIC_ZONE' then 'ECONOMIC_ZONE'
                                  when 'QIZ' then 'QIZ' when 'HOME_USE' then 'DOMESTIC' end, new.customs_regime);
        end if;
      end;
    end if;
    if new.lot_source = 'PRODUCTION' then
      new.origin_basis   := 'PRODUCED';
      new.origin_country := coalesce(new.origin_country, substring(new.organization_uid, 1, 2));
    end if;
    if new.expiry_date is null and new.manufactured_on is not null then
      select shelf_life_days into v_life from goods_services.goods_services_manufacture
       where organization_uid = new.organization_uid and item_code = new.item_code;
      if v_life is not null then new.expiry_date := new.manufactured_on + v_life; end if;
    end if;
    return new;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'lot %: lots are never deleted', old.lot_no using errcode = '42501';
  end if;

  foreach k in array v_fill loop
    if (to_jsonb(old) ->> k) is not null and (to_jsonb(new) ->> k) is distinct from (to_jsonb(old) ->> k) then
      raise exception 'lot %: % is already recorded and is never changed', old.lot_no, k using errcode = '42501';
    end if;
  end loop;

  if (to_jsonb(new) - v_keys - v_fill) is distinct from (to_jsonb(old) - v_keys - v_fill)
     and coalesce(current_setting('item.origin_correction', true), '') <> 'on' then
    raise exception 'lot %: what was received (quantity, date, origin, consignment) is never edited', old.lot_no
      using errcode = '42501', hint = 'Use goods_services.correct_lot_origin() with a reason.';
  end if;
  return new;
end;
$function$;
CREATE OR REPLACE FUNCTION goods_services.guard_stock_move()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'goods_services', 'public', 'pg_temp'
AS $function$
declare v goods_services.goods_services%rowtype; v_there numeric;
begin
  if tg_op <> 'INSERT' then
    raise exception 'stock moves are never changed or deleted; post a correcting move instead' using errcode = '42501';
  end if;
  select * into v from goods_services.goods_services where organization_uid = new.organization_uid and item_code = new.item_code;
  if v.is_service then
    raise exception 'goods/service %: services have no stock', new.item_code using errcode = '23514';
  end if;
  if v.is_template then
    raise exception 'goods/service %: a template has no stock; move one of its variants', new.item_code using errcode = '23514';
  end if;
  if v.lot_tracked and new.lot_no is null then
    raise exception 'goods/service %: lot number is required (lot-tracked goods/service)', new.item_code using errcode = '23502';
  end if;
  -- a whole lot is counted, its pieces are not
  if v.serial_tracked and new.serial_no is null and new.source_doc_type is distinct from 'LOT' then
    raise exception 'goods/service %: serial number is required (serial-tracked goods/service)', new.item_code using errcode = '23502';
  end if;
  -- goods that are not there
  if new.qty < 0 then
    perform pg_advisory_xact_lock(hashtextextended(concat_ws('|', 'stock', new.organization_uid, new.item_code, new.site_code), 0));
    select coalesce(sum(qty), 0) into v_there from goods_services.stock_move
     where organization_uid = new.organization_uid and item_code = new.item_code and site_code = new.site_code
       and bin_code is not distinct from new.bin_code and lot_no is not distinct from new.lot_no;
    if v_there + new.qty < 0 then
      raise exception 'Not enough stock of % at site %: % in this bin and lot, % needed. Check the quantity, bin and lot.',
        new.item_code, new.site_code, trim_scale(v_there), trim_scale(-new.qty) using errcode = '23514';
    end if;
  end if;
  new.created_by := coalesce((select username from public.users where id = auth.uid()), auth.uid()::text, current_user);
  new.created_at := now();
  return new;
end $function$;
CREATE OR REPLACE FUNCTION public.fn_itemx_stock_post(p_tenant uuid, p_move jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare v_co text := goods_services.x_co(p_tenant, true); v_type text := p_move ->> 'move_type'; v_qty numeric := abs((p_move ->> 'qty')::numeric);
        v_id bigint; v_to text := nullif(p_move ->> 'to_site', '');
begin
  if v_qty is null or v_qty = 0 then raise exception 'Quantity must be more than 0' using errcode = '23514'; end if;
  if v_type is distinct from 'TRANSFER' and nullif(trim(p_move ->> 'lot_no'), '') is not null then raise exception 'The stock of a lot changes on the page WAREHOUSE, tab STOCK' using errcode = '23514'; end if;
  if 'QUARANTINE' in (upper(trim(p_move ->> 'bin_code')), upper(trim(p_move ->> 'to_bin'))) then raise exception 'Goods go in and out of quarantine on the page WAREHOUSE, tab STOCK' using errcode = '23514'; end if;
  if v_type = 'TRANSFER' then
    if v_to is null or v_to = p_move ->> 'site_code' then raise exception 'Pick a different site to move to' using errcode = '23514'; end if;
    insert into goods_services.stock_move (organization_uid, item_code, site_code, bin_code, lot_no, serial_no, qty, move_type, source_doc_type, source_doc_ref, note)
    values (v_co, upper(trim(p_move ->> 'item_code')), p_move ->> 'site_code', nullif(trim(p_move ->> 'bin_code'), ''), nullif(trim(p_move ->> 'lot_no'), ''),
            nullif(trim(p_move ->> 'serial_no'), ''), -v_qty, 'TRANSFER_OUT', 'TRANSFER', nullif(trim(p_move ->> 'ref'), ''), nullif(trim(p_move ->> 'note'), ''));
    insert into goods_services.stock_move (organization_uid, item_code, site_code, bin_code, lot_no, serial_no, qty, move_type, source_doc_type, source_doc_ref, note)
    values (v_co, upper(trim(p_move ->> 'item_code')), v_to, nullif(trim(p_move ->> 'to_bin'), ''), nullif(trim(p_move ->> 'lot_no'), ''),
            nullif(trim(p_move ->> 'serial_no'), ''), v_qty, 'TRANSFER_IN', 'TRANSFER', nullif(trim(p_move ->> 'ref'), ''), nullif(trim(p_move ->> 'note'), ''))
    returning id into v_id;
  else
    insert into goods_services.stock_move (organization_uid, item_code, site_code, bin_code, lot_no, serial_no, qty, move_type, source_doc_type, source_doc_ref,
                                 unit_cost, currency, note)
    values (v_co, upper(trim(p_move ->> 'item_code')), p_move ->> 'site_code', nullif(trim(p_move ->> 'bin_code'), ''), nullif(trim(p_move ->> 'lot_no'), ''),
            nullif(trim(p_move ->> 'serial_no'), ''),
            case when v_type in ('ISSUE','CONSUME','RETURN_OUT','SCRAP') then -v_qty
                 when v_type = 'ADJUST' then (p_move ->> 'qty')::numeric else v_qty end,
            v_type, nullif(trim(p_move ->> 'doc_type'), ''), nullif(trim(p_move ->> 'ref'), ''),
            nullif(p_move ->> 'unit_cost', '')::numeric, case when nullif(p_move ->> 'unit_cost', '') is not null then nullif(p_move ->> 'currency', '') end,
            nullif(trim(p_move ->> 'note'), ''))
    returning id into v_id;
  end if;
  return jsonb_build_object('ok', true, 'id', v_id);
end $function$;
CREATE OR REPLACE FUNCTION public.fn_warehouse_save(p_shipment uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m record; l record; v_at timestamptz := ops.to_ts(p ->> 'at'); v_day timestamptz; v_qty numeric; v_bad numeric; v_differs boolean := false; v_note text := nullif(btrim(left(p ->> 'note', 2000)), ''); d jsonb;
begin
  select * into m from ops.fn_warehouse_mine(p_shipment);
  if m.state = 'WAIT' then raise exception 'STEP 4 is not that far yet' using errcode = 'BKORD'; end if;
  if m.state <> 'OPEN' then raise exception 'This is recorded already, or the goods are gone' using errcode = 'BKORD'; end if;
  if v_at is null then raise exception 'Enter the date and the time' using errcode = 'BKORD'; end if;
  if v_at > now() + interval '5 minutes' then raise exception 'An actual date cannot be in the future'; end if;
  -- the day as the person at the warehouse saw it; every day is saved as its beginning in world time
  v_day := coalesce(ops.fn_booking_day(p ->> 'day'), ops.fn_booking_day(v_at::text));
  if abs(extract(epoch from v_at - v_day - interval '12 hours')) > 26 * 3600 then raise exception 'Enter the date and the time' using errcode = 'BKORD'; end if;
  d := ops.fn_booking_details(p_shipment);
  if m.kind = 'UNLOAD' and v_day < greatest(ops.fn_booking_day(d ->> 'atd'), ops.fn_booking_day(d ->> 'ata')) then raise exception 'The goods cannot be unloaded before they left or arrived' using errcode = 'BKORD'; end if;

  insert into ops.warehouse_work as w (shipment_id, tenant_id, kind, done_at, done_by, paper_no, note) values (p_shipment, (m.s).tenant_id, m.kind, v_at, auth.uid(), nullif(btrim(left(p ->> 'paper', 60)), ''), v_note)
    on conflict (shipment_id) do update set kind = excluded.kind, done_at = excluded.done_at, done_by = excluded.done_by, paper_no = excluded.paper_no, note = excluded.note, from_before = false;
  for l in select f.* from ops.fn_lines_free((select array_agg(x.id) from ops.shipment_line x where x.shipment_id = p_shipment)) f order by f.order_no, f.line_no loop
    begin
      v_qty := nullif(p #>> array['lines', l.shipment_line_id::text, 'qty'], '')::numeric; v_bad := coalesce(nullif(p #>> array['lines', l.shipment_line_id::text, 'damaged'], '')::numeric, 0);
    exception when invalid_text_representation or numeric_value_out_of_range then v_qty := null; end;
    if v_qty is null or v_qty = 'NaN' or v_bad = 'NaN' or v_qty < 0 or v_bad < 0 then raise exception 'Enter the quantity of every line' using errcode = 'BKORD'; end if;
    if v_bad > v_qty then raise exception 'More is damaged than there is' using errcode = 'BKORD'; end if;
    if m.kind = 'LOAD' and v_qty > l.quantity then raise exception 'More is loaded than the shipment has' using errcode = 'BKORD'; end if;
    if m.kind = 'LOAD' and v_qty > 0 and l.why is not null and l.gone < l.quantity then raise exception 'This shipment is on hold: %', ops.fn_why_said(l.order_no, l.line_no, l.why, l.more) using errcode = 'BKORD'; end if;
    v_differs := v_differs or v_qty <> l.quantity or v_bad > 0;
    insert into ops.warehouse_line as k (shipment_line_id, shipment_id, tenant_id, quantity, damaged) values (l.shipment_line_id, p_shipment, (m.s).tenant_id, v_qty, v_bad)
      on conflict (shipment_line_id) do update set quantity = excluded.quantity, damaged = excluded.damaged;
    if m.kind = 'LOAD' and v_qty > 0 then perform goods_services.fn_load_lots(m.s, l.shipment_line_id, l.item_code, l.uom, v_qty, coalesce(p #> array['lots', l.shipment_line_id::text], '[]'), v_day::date, nullif(btrim(left(p ->> 'paper', 60)), '')); end if;
  end loop;
  if v_differs and v_note is null then raise exception 'Say in the note why the quantity differs or what is damaged' using errcode = 'BKORD'; end if;

  if m.kind = 'LOAD' then
    -- the only step of STEP 4 at home
    insert into ops.milestone as x (shipment_id, tenant_id, event_code, actual_at, source) values (p_shipment, (m.s).tenant_id, 'SHIPPER_LOADED', v_day, 'WAREHOUSE')
      on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now();
  else
    -- goods that are unloaded are delivered; without a day of arrival they arrived that day
    insert into ops.milestone as x (shipment_id, tenant_id, event_code, actual_at, source) values (p_shipment, (m.s).tenant_id, 'ARRIVAL', v_day, 'WAREHOUSE'), (p_shipment, (m.s).tenant_id, 'DELIVERED', v_at, 'WAREHOUSE')
      on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now() where x.actual_at is null;
  end if;
  if v_differs then perform cst.fn_tell((m.s).tenant_id, null, case m.kind when 'LOAD' then 'Goods were loaded with a difference' else 'Goods were unloaded with a difference' end, concat_ws(' · ', (m.s).reference, v_note), '/shipments/' || p_shipment); end if;
  return public.fn_shipment_next(p_shipment);
end $function$;
CREATE OR REPLACE FUNCTION public.fn_warehouse_reopen(p_shipment uuid, p_why text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m record; v_why text := nullif(btrim(left(p_why, 2000)), '');
begin
  select * into m from ops.fn_warehouse_mine(p_shipment);
  if m.state <> 'DONE' or m.kind = 'LOAD' and ops.fn_shipment_left(p_shipment) then raise exception 'This cannot be opened again' using errcode = 'BKORD'; end if;
  if v_why is null then raise exception 'Say why it is opened again' using errcode = 'BKORD'; end if;
  perform goods_services.fn_lots_undo(p_shipment, v_why);
  update ops.warehouse_work w set done_at = null, done_by = null, reopened_why = v_why where w.shipment_id = p_shipment;
  update ops.milestone x set actual_at = null, updated_at = now() where x.shipment_id = p_shipment and x.source = 'WAREHOUSE' and x.event_code = any (case m.kind when 'LOAD' then '{SHIPPER_LOADED}' else '{ARRIVAL,DELIVERED}' end::text[]);
  return public.fn_shipment_next(p_shipment);
end $function$;
CREATE OR REPLACE FUNCTION public.fn_warehouse_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  if auth.uid() is null or v_t is null or not public.fn_has_work() then return null; end if;
  return jsonb_build_object('may', public.fn_can_work_warehouse(), 'rows', coalesce((
    with x as (select s.*, m.code::text as module, w.done_at, w.from_before from public.shipments s join public.modules m on m.id = s.module_id and m.code::text in ('LIN', 'LOU') left join ops.warehouse_work w on w.shipment_id = s.id
        where s.tenant_id = v_t and not s.is_request and not s.is_test and s.loaded_on is null and s.module_id <> all (coalesce(public.fn_my_modules_off(), '{}'))),
      open as (select x.*, n.kind, n.state from x cross join lateral ops.fn_next_step(x.id) n where x.done_at is null and x.status::text not in ('COMPLETED', 'CANCELLED') and n.state = 'OPEN'),
      done as (select x.*, case x.module when 'LIN' then 'UNLOAD' else 'LOAD' end as kind, case when g.waits is null then 'DONE' else g.waits end as state
        from x left join lateral (select case when x.from_before then 'EARLIER' else 'RECEIVE' end as waits where x.module = 'LIN' and goods_services.fn_receipt_waits(x.id)) g on true
        where x.done_at is not null order by g.waits = 'RECEIVE' desc nulls last, x.done_at desc limit 200),
      a as (select * from open union all select * from done)
    select jsonb_agg(jsonb_build_object('id', a.id, 'ref', a.reference, 'module', a.module, 'kind', a.kind, 'state', a.state, 'at', a.done_at, 'party', coalesce(c.legal_name_en, c.legal_name_ar), 'equipment', public.fn_equipment_said(a.id),
        'expected', e.day) order by a.done_at desc nulls first, e.day nulls last, a.reference)
      from a left join core.organizations c on c.organization_id = a.counterparty_id
        cross join lateral (select max(q.planned_at) as day from ops.milestone q where q.shipment_id = a.id and q.event_code = case a.kind when 'LOAD' then 'SHIPPER_LOADED' else 'ARRIVAL' end) e), '[]'));
end $function$;
CREATE OR REPLACE FUNCTION public.fn_shipment_next(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.shipments; n record; v jsonb; v_mine boolean;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  v_mine := public.is_platform_admin() or s.tenant_id = public.current_tenant_id();
  if s.id is null or s.is_request or not (v_mine or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or public.fn_shipment_module_off(p_shipment) or not public.fn_has_work() then return null; end if;
  select * into n from ops.fn_next_step(s.id);
  if n.kind is null then return null; end if;
  v := jsonb_build_object('kind', n.kind, 'state', n.state, 'module', (select m.code from public.modules m where m.id = s.module_id));
  if n.kind = 'CUSTOMS' then
    if not public.fn_org_module_on(s.tenant_id, 'CST') then
      v := v || jsonb_build_object('release', jsonb_build_object('may', v_mine and public.fn_can_plan_shipments() and n.state in ('OPEN', 'DONE') and s.status <> 'CANCELLED' and not ops.fn_file_closed(s.id), 'folder', public.current_tenant_id(),
        'at', (select x.actual_at from ops.milestone x where x.shipment_id = s.id and x.event_code = 'RELEASED')) || coalesce((select jsonb_build_object('reference', r.reference, 'path', r.paper_path, 'paper', r.paper_name, 'note', r.note, 'by', (select u.full_name from public.users u where u.id = r.entered_by)) from ops.release_record r where r.shipment_id = s.id), '{}'));
    end if;
    return v || jsonb_build_object('on', public.fn_org_module_on(s.tenant_id, 'CST') and not public.fn_my_module_off('CST'),
      'declarations', case when public.fn_my_module_off('CST') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'status', d.status, 'lodged', d.lodged_at, 'released', d.released_at) order by d.created_at, d.id)
        from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED'), '[]') end);
  end if;
  return v || (select jsonb_build_object('may', v_mine and public.fn_can_work_warehouse() and not ops.fn_file_closed(s.id) and (n.state = 'OPEN' or n.state = 'DONE' and s.status not in ('COMPLETED', 'CANCELLED') and not (n.kind = 'LOAD' and ops.fn_shipment_left(s.id))),
      'place', (select r ->> 'place' from jsonb_array_elements(ops.fn_booking_route(s.id)) r where r ->> 'point' = case n.kind when 'LOAD' then 'OFC' else 'DFC' end),
      'expected', case n.kind when 'LOAD' then d ->> 'loading' else d ->> 'eta' end, 'vessel', d ->> 'vessel', 'equipment', public.fn_equipment_said(s.id),
      'at', w.done_at, 'by', (select u.full_name from public.users u where u.id = w.done_by), 'paper', w.paper_no, 'note', w.note, 'reopened', case when w.done_at is null then w.reopened_why end,
      'receipt', case when n.kind = 'UNLOAD' and w.done_at is not null then goods_services.fn_receipt_seen(s) end,
      'lines', coalesce((select jsonb_agg(jsonb_build_object('id', f.shipment_line_id, 'order', f.order_no, 'line', f.line_no, 'code', f.item_code, 'name', f.description, 'uom', f.uom, 'qty', f.quantity, 'done', k.quantity, 'damaged', k.damaged,
          'held', case when n.kind = 'LOAD' and w.done_at is null and f.why is not null and f.gone < f.quantity then ops.fn_why_said(f.order_no, f.line_no, f.why, f.more) end) || goods_services.fn_line_stock(s.tenant_id, f.shipment_line_id, f.item_code, f.uom, n.kind, w.done_at is not null) order by f.order_no, f.line_no, f.shipment_line_id)
        from ops.fn_lines_free((select array_agg(x.id) from ops.shipment_line x where x.shipment_id = s.id)) f left join ops.warehouse_line k on k.shipment_line_id = f.shipment_line_id), '[]'))
    from (select ops.fn_booking_details(s.id) as d) q left join ops.warehouse_work w on w.shipment_id = s.id);
end $function$;

-- 6. What the warehouse enters ---------------------------------------------------------------------------------------------------------
create function public.fn_receipt_save(p_shipment uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments; w ops.warehouse_work; v_org text; v_paper text := nullif(btrim(left(p ->> 'paper', 60)), ''); v_site text := nullif(p ->> 'site', ''); v_day date; l record; r record; v_f numeric; v_sum numeric; v_bad numeric; v_want jsonb := '[]'; v_there jsonb;
  z goods_services.lot; v_partner text; v_cur text; v_base text; v_rate numeric; v_rate_on date; v_value numeric; x record;
begin
  select * into s from public.shipments q where q.id = p_shipment and (public.is_platform_admin() or q.tenant_id = public.current_tenant_id()) for update;
  if s.id is null or public.fn_shipment_module_off(p_shipment) then raise exception 'Shipment not found'; end if;
  if not public.fn_has_work() or not public.fn_can_work_warehouse() then raise exception 'Only the Warehouse and the Logistics team can load and unload' using errcode = '42501'; end if;
  select * into w from ops.warehouse_work q where q.shipment_id = p_shipment;
  if w.kind is distinct from 'UNLOAD' or w.done_at is null then raise exception 'Goods come into stock after they were unloaded' using errcode = 'BKORD'; end if;
  if v_paper is null then raise exception 'Enter the goods receipt number (GRN)' using errcode = 'BKORD'; end if;
  v_org := core.tenant_org(s.tenant_id); v_day := (w.done_at at time zone 'UTC')::date;
  -- what is asked for, in the units of the goods
  for l in select f.shipment_line_id as id, f.order_no, f.line_no, f.item_code, f.uom, f.order_line_id, k.quantity, k.damaged from ops.fn_lines_free((select array_agg(q.id) from ops.shipment_line q where q.shipment_id = p_shipment)) f
      join ops.warehouse_line k on k.shipment_line_id = f.shipment_line_id where k.quantity > 0 and goods_services.fn_stock_item(v_org, f.item_code) order by f.order_no, f.line_no, f.shipment_line_id loop
    v_f := goods_services.fn_factor(v_org, l.item_code, l.uom); v_sum := 0; v_bad := 0;
    if v_f is null then raise exception '% cannot be counted in %. Enter in Goods & Services how many units of the goods one of them is.', l.item_code, l.uom using errcode = 'BKORD'; end if;
    begin
      for r in select upper(btrim(q.lot)) as lot, sum(q.qty::numeric) as qty, sum(coalesce(nullif(btrim(q.damaged), ''), '0')::numeric) as damaged from jsonb_to_recordset(coalesce(p #> array['lines', l.id::text], '[]')) q (lot text, qty text, damaged text)
          where nullif(btrim(q.lot), '') is not null or nullif(btrim(q.qty), '') is not null group by 1 order by 1 loop
        if nullif(r.lot, '') is null or length(r.lot) > 60 then raise exception 'Enter the lot number of every line' using errcode = 'BKORD'; end if;
        if r.qty is null or r.qty = 'NaN' or r.damaged = 'NaN' or r.qty <= 0 or r.damaged < 0 or r.damaged > r.qty then raise exception 'Enter the quantity of every lot' using errcode = 'BKORD'; end if;
        v_sum := v_sum + r.qty; v_bad := v_bad + r.damaged;
        v_want := v_want || jsonb_build_array(jsonb_build_object('line', l.id, 'order_line', l.order_line_id, 'item', l.item_code, 'lot', r.lot, 'said', r.qty, 'qty', trim_scale(round(r.qty * v_f, 6)), 'damaged', trim_scale(round(r.damaged * v_f, 6))));
      end loop;
    exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'Enter the quantity of every lot' using errcode = 'BKORD'; end;
    if v_sum = 0 then raise exception 'Enter the lot number of every line' using errcode = 'BKORD'; end if;
    if v_sum <> l.quantity or v_bad <> l.damaged then raise exception 'Order % / %: % were unloaded and % of them are damaged. The lots make % and %.', l.order_no, l.line_no, trim_scale(l.quantity), trim_scale(l.damaged), trim_scale(v_sum), trim_scale(v_bad) using errcode = 'BKORD'; end if;
  end loop;
  if v_want = '[]' then raise exception 'None of these goods are kept in stock' using errcode = 'BKORD'; end if;
  -- the same receipt sent twice counts once
  select jsonb_agg(jsonb_build_object('line', e.shipment_line_id, 'lot', e.lot_no, 'qty', trim_scale(e.qty), 'damaged', trim_scale(e.held), 'paper', e.paper_no) order by e.shipment_line_id, e.lot_no) into v_there
    from goods_services.lot_entry e where e.shipment_id = p_shipment and e.kind = 'RECEIPT' and e.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id);
  if v_there is not null then
    if v_there = (select jsonb_agg(jsonb_build_object('line', q ->> 'line', 'lot', q ->> 'lot', 'qty', q -> 'qty', 'damaged', q -> 'damaged', 'paper', v_paper) order by (q ->> 'line')::uuid, q ->> 'lot') from jsonb_array_elements(v_want) q) then return public.fn_shipment_next(p_shipment); end if;
    raise exception 'These goods are in stock already. Open the unloading again to correct it.' using errcode = 'BKORD';
  end if;
  if not exists (select 1 from goods_services.site q where q.organization_uid = v_org) then
    -- an organization that never kept stock gets its first site by itself
    insert into goods_services.site (organization_uid, site_code, name_en, name_ar, org_location_id) select v_org, 'MAIN', coalesce(o.name_en, o.name_ar, 'Main warehouse'), coalesce(o.name_ar, o.name_en, 'Main warehouse'), o.id
      from (select 1) one left join core.org_locations o on o.site_id = s.own_site_id;
    v_site := 'MAIN';
  end if;
  if not exists (select 1 from goods_services.site q where q.organization_uid = v_org and q.site_code = v_site) then raise exception 'Choose the site where the goods are kept' using errcode = 'BKORD'; end if;
  select q.partner_uid::text into v_partner from core.organization_partners q join core.organizations o on o.org_uid = q.partner_uid where q.organization_uid = v_org and o.organization_id = s.counterparty_id;
  v_base := coalesce(cst.fn_base_currency(v_org), (select c.cur_code from core.organizations o join md.cnt c on c.cnt_code = o.country_code where o.org_uid = v_org and c.cur_code is not null order by c.cur_code limit 1));
  for x in select q.* from jsonb_to_recordset(v_want) q (line uuid, order_line uuid, item text, lot text, said numeric, qty numeric, damaged numeric) order by q.item, q.lot loop
    select * into z from goods_services.lot q where q.organization_uid = v_org and q.item_code = x.item and q.lot_no = x.lot for update;
    if z.lot_no is null then
      -- price and currency come from the purchase order; without an exchange rate the value stays open
      select o.currency, round(b.unit_price * x.said, 4) into v_cur, v_value from public.purchase_order_lines b join public.purchase_orders o on o.id = b.order_id where b.id = x.order_line;
      v_rate := null; v_rate_on := null;
      if v_cur = v_base then v_rate := 1; v_rate_on := v_day;
      elsif v_cur is not null then select case q.how when 'MULTIPLY' then q.rate else round(1 / nullif(q.rate, 0), 10) end, q.rate_on into v_rate, v_rate_on from cst.fn_rate_on(s.tenant_id, v_cur, v_base, v_day) q; end if;
      if v_rate is null or coalesce(v_value, 0) <= 0 then v_value := null; v_cur := null; v_rate := null; v_rate_on := null; end if;
      perform set_config('item.local_receipt', 'on', true);
      insert into goods_services.lot (organization_uid, item_code, lot_no, site_code, lot_source, qty, received_on, partner_uid, origin_basis, consignment_ref, invoice_value, invoice_currency, fx_rate, fx_date)
        values (v_org, x.item, x.lot, v_site, case when v_partner is null then 'OPENING' else 'RECEIPT' end, x.qty, v_day, v_partner, 'UNKNOWN', s.reference, v_value, v_cur, v_rate, v_rate_on);
      perform set_config('item.local_receipt', '', true);
    elsif z.declaration_line_id is not null or z.lot_source = 'PRODUCTION' or z.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED') or z.partner_uid::text is distinct from v_partner then
      raise exception 'Lot % of % is there already, from another vendor, an import or production. Give these goods another lot number.', x.lot, x.item using errcode = 'BKORD';
    end if;
    insert into goods_services.lot_entry (tenant_id, organization_uid, item_code, lot_no, kind, qty, usable, held, on_day, paper_no, shipment_id, shipment_line_id)
      values (s.tenant_id, v_org, x.item, x.lot, 'RECEIPT', x.qty, case when z.lot_no is null then 0 else x.qty end - x.damaged, x.damaged, v_day, v_paper, p_shipment, x.line);
  end loop;
  update ops.warehouse_work q set paper_no = v_paper where q.shipment_id = p_shipment and q.paper_no is distinct from v_paper;
  return public.fn_shipment_next(p_shipment);
end $$;
comment on function public.fn_receipt_save(uuid, jsonb) is 'WAREHOUSE: the goods of an unloaded LIN come into stock with their GRN number and lot numbers';

create function goods_services.fn_stock_mine() returns uuid language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if auth.uid() is null or v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_has_work() or not public.fn_can_work_warehouse() then raise exception 'Only the Warehouse and the Logistics team can change the stock' using errcode = '42501'; end if;
  if not (public.fn_org_module_on(v_t, 'LIN') or public.fn_org_module_on(v_t, 'LOU')) then raise exception 'Stock by lot belongs to LIN and LOU. Switch one of them on first.' using errcode = 'BKORD'; end if;
  return v_t;
end $$;
create function goods_services.fn_said_qty(p text) returns numeric language plpgsql immutable set search_path to '' as $$
declare v numeric := nullif(btrim(p), '')::numeric;
begin
  if v is null or v = 'NaN' or abs(v) >= 1e15 then raise exception 'Enter the quantity' using errcode = 'BKORD'; end if;
  return round(v, 6);
exception when invalid_text_representation or numeric_value_out_of_range then raise exception 'Enter the quantity' using errcode = 'BKORD';
end $$;

create function public.fn_stock_open(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := goods_services.fn_stock_mine(); v_org text := core.tenant_org(v_t); v_key uuid := (p ->> 'key')::uuid; v_id uuid; v_item text := upper(btrim(p ->> 'item')); v_lot text := nullif(upper(btrim(p ->> 'lot')), ''); v_qty numeric; v_paper text := nullif(btrim(left(p ->> 'paper', 60)), ''); v_day date := coalesce(ops.fn_booking_day(p ->> 'day')::date, current_date); v_site text := nullif(p ->> 'site', '');
begin
  perform pg_advisory_xact_lock(hashtextextended('lot_entry|' || v_key, 0));
  select e.id into v_id from goods_services.lot_entry e where e.request_key = v_key and e.tenant_id = v_t;
  if v_id is not null then return v_id; end if;
  v_qty := goods_services.fn_said_qty(p ->> 'qty');
  if v_qty <= 0 then raise exception 'Enter the quantity' using errcode = 'BKORD'; end if;
  if not goods_services.fn_stock_item(v_org, v_item) then raise exception 'Choose goods that are kept in stock' using errcode = 'BKORD'; end if;
  if v_lot is null or length(v_lot) > 60 then raise exception 'Enter the lot number' using errcode = 'BKORD'; end if;
  if v_paper is null then raise exception 'Enter the paper that proves the opening stock, such as the number of the stock count' using errcode = 'BKORD'; end if;
  if v_day > current_date then raise exception 'An actual date cannot be in the future'; end if;
  if not exists (select 1 from goods_services.site x where x.organization_uid = v_org) then
    insert into goods_services.site (organization_uid, site_code, name_en, name_ar) values (v_org, 'MAIN', 'Main warehouse', 'المخزن الرئيسي'); v_site := 'MAIN';
  end if;
  if not exists (select 1 from goods_services.site x where x.organization_uid = v_org and x.site_code = v_site) then raise exception 'Choose the site where the goods are kept' using errcode = 'BKORD'; end if;
  if exists (select 1 from goods_services.site x where x.organization_uid = v_org and x.site_code = v_site and x.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED')) then raise exception 'Goods at this site are under customs. The customs team enters them on the custody page.' using errcode = 'BKORD'; end if;
  if exists (select 1 from goods_services.lot x where x.organization_uid = v_org and x.item_code = v_item and x.lot_no = v_lot) then raise exception 'Lot % of % is there already. Correct its quantity instead.', v_lot, v_item using errcode = 'BKORD'; end if;
  insert into goods_services.lot (organization_uid, item_code, lot_no, site_code, lot_source, qty, received_on, origin_basis) values (v_org, v_item, v_lot, v_site, 'OPENING', v_qty, v_day, 'UNKNOWN');
  insert into goods_services.lot_entry (tenant_id, organization_uid, item_code, lot_no, kind, qty, on_day, paper_no, request_key) values (v_t, v_org, v_item, v_lot, 'OPENING', v_qty, v_day, v_paper, v_key) returning id into v_id;
  return v_id;
end $$;
comment on function public.fn_stock_open(jsonb) is 'WAREHOUSE, tab STOCK: goods that were there before the app, with the paper that proves them';

create function public.fn_stock_step(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := goods_services.fn_stock_mine(); v_org text := core.tenant_org(v_t); v_key uuid := (p ->> 'key')::uuid; v_id uuid; v_way text := p ->> 'way'; l goods_services.lot; v_qty numeric; v_paper text := nullif(btrim(left(p ->> 'paper', 60)), ''); v_why text := nullif(btrim(left(p ->> 'why', 2000)), ''); v_have numeric; v_held numeric; v_first uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('lot_entry|' || v_key, 0));
  select e.id into v_id from goods_services.lot_entry e where e.request_key = v_key and e.tenant_id = v_t;
  if v_id is not null then return v_id; end if;
  if v_way is null or v_way not in ('HELD', 'USABLE', 'DISCARDED', 'CORRECTION') then raise exception 'Choose what happened to the goods' using errcode = 'BKORD'; end if;
  v_qty := goods_services.fn_said_qty(p ->> 'qty');
  if v_qty = 0 or v_qty < 0 and v_way <> 'CORRECTION' then raise exception 'Enter the quantity' using errcode = 'BKORD'; end if;
  select * into l from goods_services.lot x where x.organization_uid = v_org and x.item_code = p ->> 'item' and x.lot_no = p ->> 'lot' for update;
  if l.lot_no is null then raise exception 'Lot not found' using errcode = 'P0002'; end if;
  if l.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED') then raise exception 'This lot is under customs. The customs team records what happens to it on the custody page.' using errcode = 'BKORD'; end if;
  if v_way = 'DISCARDED' and v_paper is null then raise exception 'Enter the paper with which the goods left' using errcode = 'BKORD'; end if;
  if v_way <> 'DISCARDED' and v_why is null then raise exception 'Say why' using errcode = 'BKORD'; end if;
  v_have := goods_services.lot_available(v_org, l.item_code, l.lot_no);
  select coalesce(sum(e.held), 0) into v_held from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = l.item_code and e.lot_no = l.lot_no;
  if v_way in ('USABLE', 'DISCARDED') and v_qty > v_held then raise exception 'Only % of lot % are in quarantine', trim_scale(v_held), l.lot_no using errcode = 'BKORD'; end if;
  if v_way = 'HELD' and v_qty > v_have or v_way = 'CORRECTION' and v_have + v_qty < 0 then raise exception 'Only % of lot % are usable', trim_scale(v_have), l.lot_no using errcode = 'BKORD'; end if;
  if v_way = 'CORRECTION' then
    select e.id into v_first from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = l.item_code and e.lot_no = l.lot_no and e.kind in ('RECEIPT', 'OPENING') and e.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id) order by e.entered_at desc, e.id limit 1;
    if v_first is null then raise exception 'The quantity of this lot comes from customs or production and is corrected there' using errcode = 'BKORD'; end if;
  end if;
  insert into goods_services.lot_entry (tenant_id, organization_uid, item_code, lot_no, kind, qty, usable, held, on_day, paper_no, why, corrects_id, request_key)
    values (v_t, v_org, l.item_code, l.lot_no, v_way, abs(v_qty), case v_way when 'HELD' then -v_qty when 'DISCARDED' then 0 else v_qty end, case v_way when 'HELD' then v_qty when 'CORRECTION' then 0 else -v_qty end, current_date, v_paper, v_why, v_first, v_key) returning id into v_id;
  return v_id;
end $$;
comment on function public.fn_stock_step(jsonb) is 'WAREHOUSE, tab STOCK: goods go into quarantine, are usable again, leave with a paper, or a quantity is corrected with a reason';

create function public.fn_stock_customs(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); v_org text; v_key uuid := (p ->> 'key')::uuid; v_id uuid; l goods_services.lot; z record; v_qty numeric; v_paper text := nullif(btrim(left(p ->> 'paper', 60)), ''); v_why text := nullif(btrim(left(p ->> 'why', 2000)), '');
begin
  perform public.fn_need_module('CST');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  perform ops.fn_need_work('DUTY', 'PREPARE');
  v_org := core.tenant_org(v_t);
  perform pg_advisory_xact_lock(hashtextextended('lot_entry|' || v_key, 0));
  select e.id into v_id from goods_services.lot_entry e where e.request_key = v_key and e.tenant_id = v_t;
  if v_id is not null then return v_id; end if;
  v_qty := goods_services.fn_said_qty(p ->> 'qty');
  if v_qty <= 0 then raise exception 'Enter the quantity' using errcode = 'BKORD'; end if;
  if v_paper is null then raise exception 'Enter the number of the declaration with which the duty was settled' using errcode = 'BKORD'; end if;
  select * into l from goods_services.lot x where x.organization_uid = v_org and x.item_code = p ->> 'item' and x.lot_no = p ->> 'lot' for update;
  if l.lot_no is null then raise exception 'Lot not found' using errcode = 'P0002'; end if;
  select * into z from goods_services.fn_lot_loadable(v_org, l.item_code, l.lot_no);
  if not z.customs then raise exception 'The goods of this lot are free. They can be loaded without this.' using errcode = 'BKORD'; end if;
  if v_qty > z.have - z.may then raise exception 'Only % of lot % wait for customs', trim_scale(z.have - z.may), l.lot_no using errcode = 'BKORD'; end if;
  if z.own then
    insert into goods_services.custody_release (organization_uid, item_code, lot_no, reason, qty, released_on, declaration_ref, note) values (v_org, l.item_code, l.lot_no, 'LOCAL_USE_DUTY_PAID', v_qty, current_date, v_paper, v_why);
  end if;
  insert into goods_services.lot_entry (tenant_id, organization_uid, item_code, lot_no, kind, qty, on_day, paper_no, why, request_key) values (v_t, v_org, l.item_code, l.lot_no, 'CUSTOMS_OK', v_qty, current_date, v_paper, v_why, v_key) returning id into v_id;
  return v_id;
end $$;
comment on function public.fn_stock_customs(jsonb) is 'WAREHOUSE, tab STOCK: Customs records that the duty of goods for a local customer is settled, so that they may be loaded';

create function public.fn_stock_home(p_q text default null) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); v_org text; v_q text := nullif(btrim(p_q), '');
begin
  if auth.uid() is null or v_t is null or not public.fn_has_work() then return null; end if;
  v_org := core.tenant_org(v_t);
  return jsonb_build_object('may', public.fn_can_work_warehouse() and (public.fn_org_module_on(v_t, 'LIN') or public.fn_org_module_on(v_t, 'LOU')), 'customs', public.fn_org_module_on(v_t, 'CST') and not public.fn_my_module_off('CST') and ops.fn_may('DUTY', 'PREPARE'),
    'sites', goods_services.fn_sites(v_org), 'lots', coalesce((
      select jsonb_agg(jsonb_build_object('item', l.item_code, 'name', g.description, 'uom', g.base_uom, 'lot', l.lot_no, 'site', l.site_code, 'day', l.received_on, 'source', case when l.declaration_line_id is not null then 'IMPORT' when l.lot_source = 'PRODUCTION' then 'PRODUCTION' when b.kind is null then 'BY_HAND' else b.kind end,
          'party', (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.org_uid = l.partner_uid), 'paper', coalesce(b.paper_no, l.declaration_ref), 'got', trim_scale(l.qty + coalesce(m.more, 0)), 'loaded', trim_scale(coalesce(m.loaded, 0)),
          'usable', trim_scale(z.have), 'held', trim_scale(coalesce(m.held, 0)), 'may', trim_scale(z.may), 'under_customs', z.customs, 'fixed', b.kind is null, 'own', z.own, 'origin', l.origin_country, 'proven', l.origin_country is not null and l.origin_document_ref is not null,
          'value', l.invoice_value, 'currency', l.invoice_currency,
          'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'back', e.reverses_id is not null, 'qty', trim_scale(case when e.kind = 'CORRECTION' then e.usable else e.qty end), 'damaged', trim_scale(case when e.kind = 'RECEIPT' then abs(e.held) else 0 end), 'day', e.on_day, 'at', e.entered_at, 'paper', e.paper_no, 'why', e.why, 'by', (select u.full_name from public.users u where u.id = e.entered_by), 'shipment', e.shipment_id, 'ref', (select h.reference from public.shipments h where h.id = e.shipment_id)) order by e.entered_at desc, e.id)
            from (select * from goods_services.lot_entry y where y.organization_uid = v_org and y.item_code = l.item_code and y.lot_no = l.lot_no order by y.entered_at desc limit 50) e), '[]')) order by l.received_on desc, l.item_code, l.lot_no)
      from (select x.* from goods_services.lot x join goods_services.goods_services i on i.organization_uid = x.organization_uid and i.item_code = x.item_code
          where x.organization_uid = v_org and (v_q is null or x.item_code ilike '%' || v_q || '%' or x.lot_no ilike '%' || v_q || '%' or i.description ilike '%' || v_q || '%') order by x.received_on desc, x.item_code, x.lot_no limit 500) l
        join goods_services.goods_services g on g.organization_uid = l.organization_uid and g.item_code = l.item_code
        cross join lateral goods_services.fn_lot_loadable(v_org, l.item_code, l.lot_no) z
        left join lateral (select e.kind, e.paper_no from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = l.item_code and e.lot_no = l.lot_no and e.kind in ('RECEIPT', 'OPENING') and e.reverses_id is null order by e.entered_at desc, e.id limit 1) b on true
        cross join lateral (select sum(e.held) as held, sum(case when e.reverses_id is null then e.qty else -e.qty end) filter (where e.kind = 'LOADING') as loaded, sum(e.usable + e.held) filter (where e.kind in ('RECEIPT', 'CORRECTION')) as more
          from goods_services.lot_entry e where e.organization_uid = v_org and e.item_code = l.item_code and e.lot_no = l.lot_no) m
      where v_q is not null or z.have > 0 or m.held > 0), '[]'));
end $$;
comment on function public.fn_stock_home(text) is 'WAREHOUSE, tab STOCK: every lot that is there, with what is usable, in quarantine, loaded, and what waits for customs';

-- 7. Local content: the page proposes the lines from the lots, a person checks and saves them ------------------------------------------
create function public.fn_ida_content_propose(p_item text) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); v_org text; v_recipe goods_services.recipe; v_base text;
begin
  perform public.fn_need_module('IDA');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  perform ops.fn_need_work('INDUSTRY', 'PREPARE');
  v_org := core.tenant_org(v_t); v_base := cst.fn_base_currency(v_org);
  select * into v_recipe from goods_services.recipe r where r.organization_uid = v_org and r.item_code = p_item and r.status = 'APPROVED' and r.effective_from <= current_date and (r.effective_to is null or r.effective_to >= current_date) order by r.alternative, r.version desc limit 1;
  if v_recipe.recipe_id is null then raise exception 'This product has no approved bill of material' using errcode = 'BKORD'; end if;
  return jsonb_build_object('currency', v_base, 'lines', (select coalesce(jsonb_agg(jsonb_build_object('item_code', c.component_code, 'name', g.description, 'lot', l.lot_no, 'value', round(l.invoice_value * l.fx_rate / l.qty * c.qty / v_recipe.base_qty, 4), 'made_in', l.origin_country,
      'local_pct', case when l.origin_country = 'EG' and l.origin_document_ref is not null then 100 else 0 end, 'evidence', case when l.origin_document_ref is not null then left(l.origin_document_ref || ' / ' || l.lot_no, 500) end,
      'supplier', coalesce(o.legal_name_en, o.legal_name_ar), 'supplier_local', o.country_code = 'EG') order by c.line_no), '[]')
    from goods_services.recipe_line c join goods_services.goods_services g on g.organization_uid = v_org and g.item_code = c.component_code
      -- the newest lot of the material, one with a value and a proven origin first
      left join lateral (select x.* from goods_services.lot x where x.organization_uid = v_org and x.item_code = c.component_code order by x.origin_document_ref is not null desc, x.invoice_value is not null desc, x.received_on desc, x.lot_no limit 1) l on true
      left join core.organizations o on o.org_uid = l.partner_uid
    where c.recipe_id = v_recipe.recipe_id and c.line_role = 'INPUT' and coalesce(c.alt_priority, 1) = 1 and (c.effective_from is null or c.effective_from <= current_date) and (c.effective_to is null or c.effective_to >= current_date)));
end $$;
comment on function public.fn_ida_content_propose(text) is 'INDUSTRIAL DEVELOPMENT AUTHORITY, LOCAL CONTENT: one line per material of the product, with the value and the proven origin of its newest lot';

revoke all on function goods_services.fn_stock_put(text, text, text, text, numeric, text, boolean, date, text, text), goods_services.fn_load_lots(public.shipments, uuid, text, text, numeric, jsonb, date, text), goods_services.fn_lots_undo(uuid, text), goods_services.fn_stock_mine() from public, anon, authenticated;
revoke all on function public.fn_receipt_save(uuid, jsonb), public.fn_stock_open(jsonb), public.fn_stock_step(jsonb), public.fn_stock_customs(jsonb), public.fn_stock_home(text), public.fn_ida_content_propose(text) from public, anon;
grant execute on function public.fn_receipt_save(uuid, jsonb), public.fn_stock_open(jsonb), public.fn_stock_step(jsonb), public.fn_stock_customs(jsonb), public.fn_stock_home(text), public.fn_ida_content_propose(text) to authenticated, service_role;

select public.fn_app_change_note('Warehouse', 'Goods of a local purchase (LIN) come into stock with their GRN number and lot numbers on the page WAREHOUSE. A local sale (LOU) takes them out by lot. Damaged goods stand in quarantine, and goods whose duty is not paid are loaded only after Customs recorded the local sale. The tab STOCK shows every lot and takes the opening stock. The local content of the Industrial Development Authority proposes its lines from the lots.');
