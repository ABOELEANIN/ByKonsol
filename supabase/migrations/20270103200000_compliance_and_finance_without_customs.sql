set local lock_timeout = '3s';
-- Compliance (IDA, ICA, QIZ, COO) and finance (LCM, EDF) modules work without Customs (docs/adr/0127).

-- ---------- they need the four logistics modules, and no longer Customs ----------
-- a choice that slept because Customs is off does not wake up by itself: the Logistics Manager switches it on
update public.organization_module_settings s set enabled = false, updated_at = now() where s.enabled and s.module_code::text in ('IDA', 'ICA', 'QIZ', 'COO', 'LCM', 'EDF') and not public.fn_org_module_on(s.organization_id, 'CST');
delete from public.module_needs where module_code::text in ('IDA', 'ICA', 'QIZ', 'COO', 'LCM', 'EDF') and needs_code::text = 'CST';

-- ---------- what stands in for a declaration ----------
alter table cst.declaration add column typed boolean not null default false;
comment on column cst.declaration.typed is 'The released declaration of an export as Logistics typed it, in an organization without Customs (docs/adr/0127). It is no work of Customs and moves no step of the shipment.';
alter table cst.declaration add constraint declaration_typed_check check (not typed or direction = 'EXPORT' and status in ('RELEASED', 'CANCELLED')) not valid;
create unique index ux_declaration_typed on cst.declaration (shipment_id) where typed;
alter table cst.ida_take add column lot_no text;
comment on column cst.ida_take.lot_no is 'The lot that used this part of the approval, when the goods came into stock with a GRN and no declaration';
alter table cst.ida_take drop constraint ida_take_check;
alter table cst.ida_take add constraint ida_take_check check (stage not in ('DECLARED', 'USED') or num_nonnulls(declaration_line_id, lot_no) = 1) not valid;

-- the lots that came into stock with the GRN of an import
create function cst.fn_ida_lots(p_tenant uuid) returns table (item_code text, lot_no text, qty numeric, uom text, paper text, on_day date)
language sql stable set search_path to '' as $function$
  select z.item_code, z.lot_no, sum(e.qty), min(g.base_uom), string_agg(distinct e.paper_no, ', ' order by e.paper_no), max(e.on_day)
  from goods_services.lot z join goods_services.goods_services g on g.organization_uid = z.organization_uid and g.item_code = z.item_code
    join goods_services.lot_entry e on e.organization_uid = z.organization_uid and e.item_code = z.item_code and e.lot_no = z.lot_no and e.kind = 'RECEIPT' and e.reverses_id is null
    join public.shipments s on s.id = e.shipment_id join public.modules m on m.id = s.module_id and m.code::text = 'FIN'
  where z.organization_uid = core.tenant_org(p_tenant) and z.declaration_line_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id)
  group by z.item_code, z.lot_no
$function$;

-- the declaration of an export as Logistics may type it, filled in from the sales order until it is saved; null where nobody needs it
create function cst.fn_export_record(s public.shipments) returns jsonb
language sql stable set search_path to '' as $function$
  with d as (select x.* from cst.declaration x where x.shipment_id = s.id and x.typed),
  l as (select x.id, o.currency, b.item_code, coalesce(nullif(btrim(b.description_en), ''), b.description_ar) as description, b.hs_code, x.quantity, x.uom, round(b.unit_price * x.quantity, 2) as value, g.hs_code as own_hs, row_number() over (order by o.order_no, b.line_no, x.id) as n
    from ops.shipment_line x join public.sales_order_lines b on b.id = x.so_line_id join public.sales_orders o on o.id = b.order_id
      left join goods_services.goods_services g on g.organization_uid = core.tenant_org(s.tenant_id) and g.item_code = goods_services.norm_code(b.item_code) where x.shipment_id = s.id and x.quantity > 0 and not coalesce(g.is_service, false))
  select case when (select m.code::text from public.modules m where m.id = s.module_id) = 'FOU' and exists (select 1 from l)
      and (exists (select 1 from d) or exists (select 1 from unnest(array['EDF', 'COO', 'QIZ']) m where public.fn_org_module_on(s.tenant_id, m))) then
    jsonb_build_object('saved', exists (select 1 from d), 'no', (select d.declaration_no from d), 'rate', (select d.fx_rate from d), 'base', 'EGP',
      'currency', coalesce((select d.currency from d), (select case when count(distinct l.currency) = 1 then min(l.currency) end from l)),
      'ucrd', exists (select 1 from ops.shipment_reference r where r.shipment_id = s.id and r.ref_type = 'UCR' and r.ref_value ~ '^[0-9]{19}$'),
      'lines', (select jsonb_agg(jsonb_build_object('id', l.id, 'code', l.item_code, 'name', l.description, 'qty', l.quantity, 'uom', l.uom, 'hs', coalesce(k.hs_code, nullif(l.hs_code, ''), l.own_hs),
          'value', case when exists (select 1 from d) then k.customs_value else l.value end) order by l.n) from l left join cst.declaration_line k on k.shipment_line_id = l.id and k.declaration_id = (select d.id from d))) end
$function$;

create function public.fn_export_record_save(p_shipment uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $function$
declare s public.shipments := ops.fn_booking_mine(p_shipment); v_org text; v_now jsonb; d cst.declaration; l record; g record; v_at timestamptz; v_no text := nullif(btrim(left(p ->> 'no', 60)), ''); v_cur text := nullif(upper(btrim(p ->> 'currency')), ''); v_rate numeric; v_ucr text; n int := 0; v_keep uuid[] := '{}'; v_value numeric; v_hs text;
begin
  if public.fn_org_module_on(s.tenant_id, 'CST') then raise exception 'Customs is switched on: the release comes from its declaration' using errcode = 'BKORD'; end if;
  v_now := cst.fn_export_record(s); v_org := core.tenant_org(s.tenant_id);
  if v_now is null then raise exception 'This shipment needs no declaration here' using errcode = 'BKORD'; end if;
  if ops.fn_file_closed(s.id) then raise exception 'The file of this shipment is closed. Open it again first.' using errcode = 'BKORD'; end if;
  select x.actual_at into v_at from ops.milestone x where x.shipment_id = s.id and x.event_code = 'RELEASED';
  if v_at is null then raise exception 'Enter the release by customs first' using errcode = 'BKORD'; end if;
  if v_no is null then raise exception 'Enter the number of the export declaration' using errcode = 'BKORD'; end if;
  if v_cur is null or not exists (select 1 from md.cur c where c.cur_code = v_cur) then raise exception 'Enter a currency, for example EGP' using errcode = 'BKORD'; end if;
  select r.ref_value into v_ucr from ops.shipment_reference r where r.shipment_id = s.id and r.ref_type = 'UCR' and r.ref_value ~ '^[0-9]{19}$';
  if v_ucr is null then raise exception 'Enter the UCRD number of this shipment first' using errcode = 'BKORD'; end if;
  begin v_rate := nullif(p ->> 'rate', '')::numeric; exception when others then raise exception 'Enter the exchange rate' using errcode = 'BKORD'; end;
  if v_cur = 'EGP' then v_rate := 1;
  elsif v_rate is null then select case q.how when 'MULTIPLY' then q.rate else round(1 / nullif(q.rate, 0), 10) end into v_rate from cst.fn_rate_on(s.tenant_id, v_cur, 'EGP', (v_at at time zone 'Africa/Cairo')::date) q; end if;
  if v_rate is null or v_rate = 'NaN' or v_rate <= 0 then raise exception 'Enter the exchange rate' using errcode = 'BKORD'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.claims ' || s.tenant_id, 0));
  begin
    select * into d from cst.declaration x where x.shipment_id = s.id and x.typed for update;
    if d.id is null then
      insert into cst.declaration (tenant_id, shipment_id, direction, regime, declaration_no, currency, fx_rate, status, released_at, ucr_no, loading_place, discharge_place, typed)
        values (s.tenant_id, s.id, 'EXPORT', 'EXPORT', v_no, v_cur, v_rate, 'RELEASED', v_at, v_ucr, (select u.unl_code from md.unl u where u.unl_code = upper(btrim(s.port_of_loading))), (select u.unl_code from md.unl u where u.unl_code = upper(btrim(s.port_of_discharge))), true) returning * into d;
    else
      update cst.declaration x set declaration_no = v_no, currency = v_cur, fx_rate = v_rate, released_at = v_at, ucr_no = v_ucr where x.id = d.id and (x.declaration_no, x.currency, x.fx_rate, x.released_at, x.ucr_no) is distinct from (v_no, v_cur, v_rate, v_at, v_ucr);
    end if;
  exception when unique_violation then raise exception 'This declaration number belongs to another shipment' using errcode = 'BKORD'; end;
  update cst.declaration_line x set line_no = -x.line_no where x.declaration_id = d.id;
  for l in select * from jsonb_to_recordset(v_now -> 'lines') q (id uuid, code text, name text, qty numeric, uom text) loop
    begin v_value := nullif(p #>> array['lines', l.id::text, 'value'], '')::numeric; exception when others then v_value := -1; end;
    continue when v_value is null or v_value = 0;
    n := n + 1; v_hs := regexp_replace(coalesce(p #>> array['lines', l.id::text, 'hs'], ''), '[^0-9]', '', 'g');
    if v_value = 'NaN' or v_value < 0 then raise exception 'Line %: enter an amount above 0', n using errcode = 'BKORD'; end if;
    select h.hs_code into v_hs from md.hsc h where regexp_replace(h.hs_code, '[^0-9]', '', 'g') = v_hs order by h.hs_code limit 1;
    if v_hs is null then raise exception 'Line %: choose the HS code', n using errcode = 'BKORD'; end if;
    select q.item_code into g from goods_services.goods_services q where q.organization_uid = v_org and q.item_code = goods_services.norm_code(l.code);
    update cst.declaration_line x set line_no = n, hs_code = v_hs, customs_value = round(v_value, 2), quantity = l.qty, uom = l.uom, item_code = g.item_code, organization_uid = case when g.item_code is not null then v_org end, description = l.name where x.declaration_id = d.id and x.shipment_line_id = l.id;
    if not found then
      insert into cst.declaration_line (declaration_id, tenant_id, line_no, shipment_line_id, organization_uid, item_code, description, hs_code, quantity, uom, customs_value, preference)
        values (d.id, s.tenant_id, n, l.id, case when g.item_code is not null then v_org end, g.item_code, l.name, v_hs, l.qty, l.uom, round(v_value, 2), 'NONE');
    end if;
    v_keep := v_keep || l.id;
  end loop;
  if n = 0 then raise exception 'Enter the value of the goods' using errcode = 'BKORD'; end if;
  begin delete from cst.declaration_line x where x.declaration_id = d.id and not coalesce(x.shipment_line_id = any (v_keep), false);
  exception when foreign_key_violation then raise exception 'These goods are in a claim, a proof of origin or a QIZ period already. Their value stays.' using errcode = 'BKORD'; end;
  return public.fn_shipment_next(s.id);
end $function$;
revoke all on function public.fn_export_record_save(uuid, jsonb) from public, anon;
grant execute on function public.fn_export_record_save(uuid, jsonb) to authenticated, service_role;

-- ---------- who may open and change what ----------

CREATE OR REPLACE FUNCTION public.fn_my_module_off(p_code text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.modules m
                  where m.id = any(public.fn_my_modules_off())
                    and (m.code::text = upper(p_code)
                         or (m.code::text = 'CST' and exists (select 1 from public.module_needs n where n.module_code::text = upper(p_code) and n.needs_code::text = 'CST'))))
$function$;

CREATE OR REPLACE FUNCTION cst.fn_work_tenant(p_areas text, p_level text, p_modules text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may(p_areas, p_level) and not ops.fn_pass_now() then
    if p_level = 'APPROVE' then perform ops.fn_need_approver(); end if;
    if p_level = 'APPROVE' and ops.fn_may(p_areas, 'PREPARE') then raise exception 'Your work role prepares this. A person who may approve has to decide.' using errcode = '42501'; end if;
    if ops.fn_may(p_areas, 'SEE') then raise exception 'Your work role lets you see this, not change it' using errcode = '42501'; end if;
    raise exception 'Only a manager, or a person whose work role allows it, can do this' using errcode = '42501';
  end if;
  if p_modules is null and not public.fn_module_on(v_t, 'CST') then raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if p_modules is not null and not exists (select 1 from unnest(string_to_array(p_modules, '|')) m where public.fn_module_on(v_t, m)) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.claims ' || v_t, 0));
  return v_t;
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_manager_tenant()
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() and not ops.fn_pass_now() then raise exception 'Only a manager can change guarantees and claims' using errcode = '42501'; end if;
  if not exists (select 1 from unnest(array['CST', 'IDA', 'ICA', 'QIZ', 'COO', 'LCM', 'EDF']) m where public.fn_module_on(v_t, m)) then raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.claims ' || v_t, 0));
  return v_t;
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_module_open_work(p_company uuid, p_code text)
 RETURNS TABLE(kind text, n bigint, refs text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with flow as (
    select s.is_request, s.reference from public.shipments s join public.modules m on m.id = s.module_id
    where p_code in ('FIN', 'FOU', 'LIN', 'LOU') and m.code::text = p_code and s.tenant_id = p_company and not s.is_test and s.status not in ('COMPLETED', 'CANCELLED')
  ), regime as (select r.regime from (values ('TAD', 'TEMPORARY_ADMISSION'), ('FZN', 'FREE_ZONE'), ('EZN', 'ECONOMIC_ZONE')) r (code, regime) where p_code in (r.code, 'CST')
    union all select 'BONDED' where p_code = 'CST'),
  w (nr, kind, ref) as (
    select 1, 'REQUESTS', f.reference from flow f where f.is_request
    union all select 2, 'SHIPMENTS', f.reference from flow f where not f.is_request
    union all select 3, 'DECLARATIONS', coalesce(d.declaration_no, s.reference) from cst.declaration d left join public.shipments s on s.id = d.shipment_id
      where d.tenant_id = p_company and d.status not in ('RELEASED', 'CANCELLED') and (p_code = 'CST' or p_code = 'TAD' and d.regime = 'TEMP_ADMISSION' or p_code = 'DRW' and d.regime = 'DRAWBACK'
        or p_code = 'TMP' and d.regime = 'TEMP_IMPORT' or p_code = 'FZN' and d.regime = 'FREE_ZONE' or p_code = 'EZN' and d.regime = 'ECONOMIC_ZONE' or p_code = 'QIZ' and d.regime = 'QIZ' or p_code = 'BWH' and d.regime = 'BONDED' or p_code = 'TRN' and d.regime = 'TRANSIT' or p_code = 'EXT' and d.regime = 'TEMP_EXPORT' or p_code = 'REX' and d.regime = 'RE_EXPORT' or p_code = 'RIM' and d.regime = 'RE_IMPORT')
    union all select 17, 'FILE_GOODS', s.reference from cst.file_lot l join cst.customs_file f on f.id = l.file_id join public.shipments s on s.id = f.shipment_id
      where l.tenant_id = p_company and (p_code = 'BWH' and l.place = 'BONDED' or p_code = 'TRN' and l.account like 'TR%' or p_code = 'EXT' and l.account in ('EX02', 'EX03')) and cst.fn_lot_live(l) and cst.fn_lot_open(l) > 0
    -- a file that nobody worked on counts only while its shipment is on the way
    union all select 4, 'CUSTOMS_FILES', s.reference from cst.customs_file f join public.shipments s on s.id = f.shipment_id
      where p_code = 'CST' and f.tenant_id = p_company and f.closed_at is null and s.status <> 'CANCELLED' and (f.chosen_at is not null or s.status <> 'COMPLETED' and exists (select 1 from ops.shipment_handover h where h.shipment_id = s.id and h.goes_to = 'CUSTOMS'))
    union all select 5, 'GUARANTEES', g.guarantee_no from cst.guarantee g where p_code = 'CST' and g.tenant_id = p_company and g.ended_on is null
    union all select 6, 'CLAIMS', c.claim_no from cst.claim c where c.tenant_id = p_company and (p_code = c.module or p_code = 'CST' and c.module <> 'EDF') and c.status not in ('CLOSED', 'CANCELLED', 'REJECTED')
    union all select 7, 'SETTLEMENTS', t.settlement_no from cst.settlement t where p_code in ('CST', 'ICA') and t.tenant_id = p_company and t.internal <> 'WITHDRAWN' and t.customs <> 'CLOSED'
    union all select 8, 'DUTIES', coalesce(d.declaration_no, '—') || ' / ' || l.line_no from (select distinct o.line_id from cst.fn_obligations(p_company) o where p_code = 'CST' and (o.suspended > 0 or o.payable > 0)) o
      join cst.declaration_line l on l.id = o.line_id join cst.declaration d on d.id = l.declaration_id
    union all select 9, 'LOTS', b.item_code || ' / ' || b.lot_no from goods_services.custody_balance b join regime r on r.regime = b.customs_regime where b.organization_uid::text = core.tenant_org(p_company) and b.balance_qty > 0
    union all select 10, 'MACHINES', m.name from cst.machine_stay m where p_code in ('TMP', 'CST') and m.tenant_id = p_company and m.left_on is null and m.removed_why is null
    union all select 11, 'ZONE_ORDERS', z.order_no from cst.v_zone_order z join regime r on r.regime = z.regime where z.tenant_id = p_company and z.status = 'OPEN'
    union all select 18, 'ZONE_OUTSIDE', o.item_code || ' · ' || o.holder from cst.zone_outside o where p_code = 'FZN' and o.tenant_id = p_company and o.undone_on is null and o.qty > coalesce((select sum(m.qty) from cst.zone_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)
    union all select 18, 'ZONE_OUTSIDE', o.item_code || ' · ' || o.holder from cst.ez_outside o where p_code = 'EZN' and o.tenant_id = p_company and o.undone_on is null and o.qty > coalesce((select sum(m.qty) from cst.ez_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)
    union all select 12, 'PERIODS', y.first_day::text || ' – ' || y.last_day::text from cst.v_custody_period y join regime r on r.regime = y.regime where y.tenant_id = p_company and y.status = 'OPEN'
    union all select 18, 'ZONE_OUTSIDE', o.item_code || ' · ' || o.holder from cst.zone_outside o where p_code = 'FZN' and o.tenant_id = p_company and o.undone_on is null and o.qty > coalesce((select sum(m.qty) from cst.zone_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)
    union all select 18, 'ZONE_OUTSIDE', o.item_code || ' · ' || o.holder from cst.ez_outside o where p_code = 'EZN' and o.tenant_id = p_company and o.undone_on is null and o.qty > coalesce((select sum(m.qty) from cst.ez_outside_move m where m.outside_id = o.id and m.undone_why is null), 0)
    union all select 12, 'PERIODS', q.first_day::text || ' – ' || q.last_day::text from cst.qiz_period q where p_code = 'QIZ' and q.tenant_id = p_company and q.status = 'OPEN'
    union all select 13, 'ADJUSTMENTS', left(a.id::text, 8) from cst.cost_adjustment a where p_code = 'LCM' and a.tenant_id = p_company and a.status not in ('CLOSED', 'WITHDRAWN', 'RECONCILED')
    union all select 14, 'PROOFS', left(o.id::text, 8) from cst.origin_proof o where p_code = 'COO' and o.tenant_id = p_company and o.status = 'DRAFT'
    union all select 15, 'APPLICATIONS', left(o.id::text, 8) from cst.norm o where p_code = 'ICA' and o.tenant_id = p_company and o.status = 'SENT'
    union all select 15, 'APPLICATIONS', left(o.id::text, 8) from cst.ida_need o where p_code = 'IDA' and o.tenant_id = p_company and o.status in ('SENT', 'ACKNOWLEDGED')
    union all select 16, 'DISPUTES', o.material from cst.norm_dispute o where p_code = 'ICA' and o.tenant_id = p_company and o.status <> 'CLOSED')
  select x.kind, x.n, x.refs from (select w.nr, w.kind, count(*) as n, string_agg(w.ref, ', ' order by w.ref) filter (where w.place <= 10) as refs
    from (select w.*, row_number() over (partition by w.nr, w.kind order by w.ref) as place from w) w group by w.nr, w.kind) x order by x.nr
$function$;

CREATE OR REPLACE FUNCTION ops.fn_waiting(p_tenant uuid)
 RETURNS TABLE(kind text, item text, label text, amount numeric, currency text, prepared_by uuid, since timestamp with time zone, page text, yes text, no text)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select w.* from (
    select case c.module when 'EDF' then 'EDF' else 'CUSTOMS' end as module, 'CLAIM'::text as kind, c.id::text as item, concat_ws(' · ', c.claim_no, c.programme) as label, (select m.claimed from cst.fn_claim_money(c.id) m) as amount, c.currency, c.prepared_by,
        coalesce((select max(e.created_at) from cst.claim_event e where e.claim_id = c.id and e.action = 'REVIEW'), c.updated_at) as since, '/customs/claims' as page, 'APPROVE' as yes, 'BACK' as no from cst.claim c where c.tenant_id = p_tenant and c.status = 'REVIEW'
    union all select 'CUSTOMS', 'SETTLEMENT', s.id::text, concat_ws(' · ', s.settlement_no, s.product), s.principal + s.vat_on_duty + s.other_duty, s.currency, s.prepared_by, s.updated_at, '/customs/settlements',
        case when s.internal = 'REVIEWED' then 'APPROVE' when s.customs = 'ASSESSED' then 'ACCEPT' else 'AUTHORISE' end, case when s.internal = 'REVIEWED' then 'BACK' when s.customs = 'ASSESSED' then 'DISPUTE' end
      from cst.settlement s where s.tenant_id = p_tenant and (s.internal = 'REVIEWED' or s.internal = 'APPROVED' and (s.customs = 'ASSESSED' or s.customs = 'ACCEPTED' and s.authorised_at is null))
    union all select 'CUSTOMS', 'CHARGE_RULE', r.id::text, concat_ws(' · ', r.regime, trim_scale(r.month_pct) || ' %', r.valid_from), null, null, r.created_by, r.created_at, '/customs/settlements', 'APPROVE', 'REFUSE' from cst.charge_rule r where r.tenant_id = p_tenant and r.status = 'PROPOSED'
    union all select 'EXCEPTION', 'EXCEPTION', e.id::text, concat_ws(' · ', e.exception_no, e.valid_until), null, null, e.prepared_by, e.created_at, '/customs/settlements', 'APPROVE', 'REFUSE' from cst.rule_exception e where e.tenant_id = p_tenant and e.status = 'PROPOSED'
    union all select 'CUSTOMS', 'GUARANTEE', q.id::text, concat_ws(' · ', g.guarantee_no, q.move ->> 'kind', q.move ->> 'reference'), nullif(q.move ->> 'amount', '')::numeric, g.currency, q.prepared_by, q.created_at, '/customs/claims', 'APPROVE', 'REFUSE'
      from cst.guarantee_request q join cst.guarantee g on g.id = q.guarantee_id where q.tenant_id = p_tenant and q.status = 'PROPOSED'
    union all select 'CUSTOMS', 'OBLIGATION', m.id::text, concat_ws(' · ', d.declaration_no, m.reference), m.amount, 'EGP', m.created_by, m.created_at, '/customs/obligations', 'APPROVE', 'REFUSE'
      from cst.obligation_move m join cst.declaration_line l on l.id = m.line_id join cst.declaration d on d.id = l.declaration_id where m.tenant_id = p_tenant and m.status = 'DRAFT'
    union all select 'CUSTOMS', 'DIFFERENCE', a.id::text, concat_ws(' · ', e.exposure_no, a.reference), a.duty + a.vat, e.currency, a.prepared_by, a.created_at, '/customs/settlements', 'APPROVE', 'REFUSE' from cst.exposure_answer a join cst.exposure e on e.id = a.exposure_id where a.tenant_id = p_tenant and a.status = 'PROPOSED'
    union all select 'CUSTOMS', 'REGIME', m.id::text, concat_ws(' · ', m.move_no, m.item_code, m.lot_no), null, null, m.prepared_by, m.created_at, '/customs/obligations', 'APPROVE', 'WITHDRAW' from cst.regime_move m where m.tenant_id = p_tenant and m.status = 'DRAFT'
    union all select 'LCM', 'COST', a.id::text, concat_ws(' · ', a.adjustment_no, a.reference), null, a.currency, coalesce(a.prepared_by, a.reviewed_by), a.updated_at, '/customs/cost-adjustments', 'APPROVED', 'BACK' from cst.cost_adjustment a where a.tenant_id = p_tenant and a.status = 'REVIEWED'
    union all select 'LCM', 'FX_RATE', r.id::text, concat_ws(' · ', '1 ' || r.from_currency || ' = ' || trim_scale(r.rate) || ' ' || r.to_currency, r.rate_on, r.source), null, null, r.created_by, r.created_at, '/customs/cost-adjustments', 'APPROVE', 'REFUSE' from cst.fx_rate r where r.tenant_id = p_tenant and r.status = 'PROPOSED'
    union all select 'LCM', 'FX_RULE', r.id::text, concat_ws(' · ', r.valid_from, r.loss_account, r.gain_account, r.other_account, r.basis), null, null, r.created_by, r.created_at, '/customs/books', 'APPROVE', 'REFUSE' from cst.fx_rule r where r.tenant_id = p_tenant and r.status = 'PROPOSED'
    union all select 'LCM', 'FX_ENTRY', e.id::text, concat_ws(' · ', e.reference, e.debit_account || ' / ' || e.credit_account, e.booked_on), abs(e.amount), e.currency, e.prepared_by, e.created_at, '/customs/books', 'APPROVE', 'REFUSE' from cst.fx_entry e where e.tenant_id = p_tenant and e.status = 'PREPARED'
    union all select 'LCM', 'BILL', b.id::text, concat_ws(' · ', c.party_name, b.bill_no, b.consignment_ref), b.amount, b.currency, b.prepared_by, b.created_at, '/customs/landed-cost', 'ACCEPT', 'DISPUTE' from ops.service_bill b join ops.contract c on c.id = b.contract_id where b.tenant_id = p_tenant and b.status = 'DIFFERS'
    union all select 'ICA', 'NORM', n.id::text, concat_ws(' · ', n.norm_no, n.item_code), null, null, n.prepared_by, n.created_at, '/customs/ica', 'APPROVE', 'WITHDRAW' from cst.norm n where n.tenant_id = p_tenant and n.status = 'DRAFT' and n.layer <> 'SUBMITTED'
    union all select 'ICA', 'SHARE', h.id::text, concat_ws(' · ', h.order_no, h.material, h.version), null, null, h.prepared_by, h.created_at, '/customs/yearly', 'APPROVE', 'REFUSE' from cst.order_share h where h.tenant_id = p_tenant and h.status = 'PROPOSED'
    union all select 'ICA', 'YEAR', r.id::text, concat_ws(' · ', y.code, r.version), null, null, r.prepared_by, (select max(s.created_at) from cst.yearly_step s where s.report_id = r.id and s.undone_why is null), '/customs/yearly', 'APPROVAL', null
      from cst.yearly_report r join cst.fiscal_year y on y.id = r.year_id where r.tenant_id = p_tenant and r.status = 'CURRENT' and y.status = 'OPEN' and (select count(*) from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and cst.fn_step_rank(s.step) = 1) = 5
        and not exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and s.step = 'APPROVAL')
    union all select 'IDA', 'LICENCE', l.id::text, concat_ws(' · ', l.licence_no, l.activity), null, null, l.prepared_by, l.created_at, '/customs/ida', 'APPROVE', 'WITHDRAW' from cst.ida_licence l where l.tenant_id = p_tenant and l.status = 'DRAFT'
    union all select 'IDA', 'NEED', n.id::text, concat_ws(' · ', n.need_no, n.first_day), null, null, n.prepared_by, n.created_at, '/customs/ida', 'APPROVE', 'WITHDRAW' from cst.ida_need n where n.tenant_id = p_tenant and n.status = 'DRAFT' and n.layer <> 'SUBMITTED'
    union all select 'IDA', 'CONTENT', c.id::text, concat_ws(' · ', c.content_no, c.item_code), null, null, c.prepared_by, c.created_at, '/customs/ida', 'APPROVE', 'WITHDRAW' from cst.ida_content c where c.tenant_id = p_tenant and c.status = 'DRAFT'
    union all select 'ZONES', 'CERTIFICATE', c.id::text, concat_ws(' · ', c.certificate_no, c.item_code), null, c.currency, c.prepared_by, c.created_at, '/customs/zones', 'APPROVE', 'CANCEL' from cst.component_certificate c where c.tenant_id = p_tenant and c.status = 'DRAFT'
    union all select 'ZONES', 'CERTIFICATE', c.id::text, concat_ws(' · ', c.certificate_no, c.item_code), null, c.currency, c.prepared_by, c.created_at, '/customs/economic-zones', 'APPROVE', 'CANCEL' from cst.ez_certificate c where c.tenant_id = p_tenant and c.status = 'DRAFT'
    union all select 'COO', 'PROOF', o.id::text, concat_ws(' · ', o.proof_no, o.origin_country), null, null, o.prepared_by, o.created_at, '/customs/origin', 'CONFIRM', 'REVOKE' from cst.origin_proof o where o.tenant_id = p_tenant and o.status = 'DRAFT'
    union all select 'ORDERS', 'LOAD', l.id::text, ops.fn_load_label(l.id), null, null, l.sent_by, l.sent_at, '/shipments/load/' || l.id, 'APPROVE', 'REFUSE' from ops.load_plan l where l.tenant_id = p_tenant and l.status = 'SENT'
    union all select 'ORDERS', 'TENDER', c.id::text, concat_ws(' · ', t.tender_no, s.reference, coalesce(o.legal_name_en, o.legal_name_ar), coalesce(k.legal_name_en, k.legal_name_ar)), null, null, c.sent_by, c.sent_at, '/shipments/' || s.id || '/comparison/' || t.id, 'APPROVE', 'REFUSE'
      from ops.tender_comparison c join ops.tender t on t.id = c.tender_id join public.shipments s on s.id = t.shipment_id join core.organizations o on o.organization_id = c.provider_organization_id join core.organizations k on k.organization_id = c.carrier_organization_id
      where c.tenant_id = p_tenant and c.status = 'SENT' and t.status = 'OPEN' and s.status not in ('COMPLETED', 'CANCELLED')
  ) v cross join lateral (select v.kind, v.item, v.label, round(v.amount, 2), v.currency, v.prepared_by, v.since, v.page, v.yes, v.no) w (kind, item, label, amount, currency, prepared_by, since, page, yes, no)
  where v.module = 'ORDERS' or case v.module when 'CUSTOMS' then public.fn_module_on(p_tenant, 'CST') when 'EXCEPTION' then public.fn_module_on(p_tenant, 'CST') or public.fn_module_on(p_tenant, 'EDF') when 'ZONES' then public.fn_module_on(p_tenant, 'FZN') or public.fn_module_on(p_tenant, 'EZN') else public.fn_module_on(p_tenant, v.module) end
$function$;

CREATE OR REPLACE FUNCTION public.fn_open_steps()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_customs boolean; v_ships boolean; v_store boolean; v_duty boolean; v_cost boolean; v_open jsonb; v_done jsonb;
begin
  if auth.uid() is null or v_t is null or not public.fn_has_work() then return null; end if;
  v_customs := public.fn_module_on(v_t, 'CST') and not public.fn_my_module_off('CST');
  v_ships := ops.fn_may('SHIPMENTS|DUTY', 'SEE'); v_duty := v_customs and ops.fn_may('DUTY', 'SEE'); v_store := v_ships or public.fn_can_work_warehouse();
  v_cost := public.fn_module_on(v_t, 'LCM') and not public.fn_my_module_off('LCM') and ops.fn_may('COST', 'SEE');
  with s as (select x.id, x.reference, m.code::text as module, x.status::text as status from public.shipments x join public.modules m on m.id = x.module_id
      where x.tenant_id = v_t and not x.is_request and not x.is_test and x.status::text <> 'CANCELLED' and x.module_id <> all (coalesce(public.fn_my_modules_off(), '{}'))),
    f as (select c.*, s.reference || case when exists (select 1 from cst.customs_file y where y.shipment_id = c.shipment_id and y.id <> c.id) then ' / ' || c.part_no else '' end as ref from cst.customs_file c join s on s.id = c.shipment_id where v_duty and c.tenant_id = v_t and c.closed_at is null),
    now as (select distinct on (i.file_id) i.file_id, t.stage from cst.customs_file_item i join f on f.id = i.file_id join cst.file_step t on t.code = i.step where i.status = 'OPEN' order by i.file_id, t.sort),
    a (kind, step, team, ref, detail, due, page, of) as (
      select 'STORE', n.kind, 'WAREHOUSE', s.reference, null, (select max(q.planned_at)::date from ops.milestone q where q.shipment_id = s.id and q.event_code = case n.kind when 'LOAD' then 'SHIPPER_LOADED' else 'ARRIVAL' end), 'WAREHOUSE', s.id::text
        from s cross join lateral ops.fn_store_step(s.id) n where v_store and s.module in ('LIN', 'LOU', 'FIN') and s.status <> 'COMPLETED' and n.state = 'OPEN'
      union all select 'STORE', 'RECEIVE', 'WAREHOUSE', s.reference, null, null, 'WAREHOUSE', s.id::text from s join ops.warehouse_work w on w.shipment_id = s.id where v_store and s.module in ('LIN', 'FIN') and w.done_at is not null and not w.from_before and goods_services.fn_receipt_waits(s.id)
      union all select 'STORE', 'RELEASE', 'LOGISTICS', s.reference, null, null, 'SHIPMENT', s.id::text from s cross join lateral ops.fn_next_step(s.id) n where v_ships and not v_customs and s.module in ('FIN', 'FOU') and s.status <> 'COMPLETED' and n.state = 'OPEN'
      union all select 'REMIND', case z.state when 'NOTE' then 'RETURN_NOTE' else 'RETURN_SETTLE' end, 'FINANCE', s.reference, null, null, 'SHIPMENT', s.id::text from s join ops.shipment_return r on r.shipment_id = s.id cross join lateral (select ops.fn_return_money_state(s.id) as state) z
        where z.state in ('NOTE', 'SETTLE') and ops.fn_may_return_money(s.id, 'PREPARE')
      union all select 'REMIND', case z.state when 'CHANGED' then 'AUTHORIZE_AGAIN' else 'AUTHORIZE_IMPORT' end, 'CUSTOMS', s.reference, null, null, 'SHIPMENT', s.id::text from s join ops.shipment_plan p on p.shipment_id = s.id cross join lateral cst.fn_authorization(s.id) z
        where v_customs and v_ships and s.module = 'FIN' and s.status <> 'COMPLETED' and z.state <> 'GIVEN' and not exists (select 1 from ops.booking q where q.shipment_id = s.id and q.answered_at is not null) and not ops.fn_shipment_left(s.id)
      union all select 'REMIND', 'DECIDE_HS', 'CUSTOMS', s.reference, null, null, 'SHIPMENT', s.id::text from s where v_duty and exists (select 1 from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id join cst.hs_accepted h on h.line_id = l.id where d.shipment_id = s.id and d.status <> 'CANCELLED' and h.hs_code <> l.hs_code and h.decision is null)
      union all select 'REMIND', case w.why when 'PART' then 'ASK_AUTHORITY' else 'OPEN_AUTHORITY' end, 'CUSTOMS', w.shipment, w.authority || ' · ' || string_agg(distinct coalesce(w.item, w.name), ', '), null, 'AUTHORITY', w.shipment_id::text from cst.fn_authority_open(v_t) w join s on s.id = w.shipment_id where v_duty and s.module = 'FIN' group by w.why = 'PART', w.why, w.shipment, w.authority, w.shipment_id
      union all select 'REMIND', 'START_DECLARATION', 'CUSTOMS', s.reference, null, null, 'DECLARE', s.id::text from s join ops.shipment_handover h on h.shipment_id = s.id and h.goes_to = 'CUSTOMS' where v_duty and s.status <> 'COMPLETED' and not exists (select 1 from cst.fn_ship_declarations(s.id))
      union all select 'REMIND', 'EXIT_EVIDENCE', 'CUSTOMS', f.ref, null, null, 'FILE', f.id::text from f join s on s.id = f.shipment_id left join now n on n.file_id = f.id where s.module = 'FOU' and ops.fn_shipment_left(s.id) and n.stage is distinct from 'RELEASE' and not exists (select 1 from cst.customs_file_item i where i.file_id = f.id and i.step = 'EXIT' and i.status <> 'OPEN')
      union all select 'REMIND', 'TAKE_INTO_STOCK', 'CUSTOMS', s.reference, null, null, 'DECLARE', s.id::text from s join ops.warehouse_work w on w.shipment_id = s.id and w.done_at is not null where v_duty and s.module = 'FIN'
        and exists (select 1 from cst.fn_ship_declarations(s.id) d join cst.declaration_line l on l.declaration_id = d.id where d.status = 'RELEASED' and goods_services.fn_stock_item(core.tenant_org(v_t), l.item_code) and not exists (select 1 from goods_services.lot b where b.declaration_line_id = l.id) and not goods_services.fn_received(s.id, l.item_code))
      union all select 'BACK', c ->> 'kind', 'LOGISTICS', s.reference, concat_ws(' · ', c ->> 'title', c ->> 'why'), null, 'SHIPMENT', s.id::text
        from s cross join lateral jsonb_array_elements(cst.fn_checks_of(s.id)) c where v_customs and v_ships and s.status <> 'COMPLETED' and c ->> 'state' = 'BACK'
          and exists (select 1 from cst.data_check d where d.tenant_id = v_t and not d.ok)
      union all select 'FILE', case when f.route is null then 'ROUTE' else 'REVIEW' end, 'CUSTOMS', f.ref, null, f.due_on, 'FILE', f.id::text from f where f.route is null or f.review = 'ASKED' or f.verdict = 'PENDING' and f.review is null
      union all select 'FILE', 'ZONE_PERMIT', 'CUSTOMS', f.ref, null, f.due_on, 'FILE', f.id::text from f where (cst.fn_is_zone(f.from_place) or cst.fn_is_zone(f.to_place)) and not (select x.submitted from cst.fn_file_facts(f.id) x)
        and not exists (select 1 from cst.zone_permit z where z.file_id = f.id and (z.valid_until is null or z.valid_until >= public.fn_today()))
      union all select 'ITEM', i.step, case t.who when 'BROKER' then 'CUSTOMS' else t.who end, f.ref, null, f.due_on, 'FILE', f.id::text from f join now n on n.file_id = f.id join cst.customs_file_item i on i.file_id = f.id and i.status = 'OPEN' join cst.file_step t on t.code = i.step and t.stage = n.stage
      union all select 'REMIND', 'SETTLE_TAD', 'CUSTOMS', d.declaration_no, null, null, 'TAD', d.id::text from cst.fn_tad_exports(v_t) e join cst.declaration d on d.id = e.declaration_id
        where v_duty and public.fn_module_on(v_t, 'TAD') and not public.fn_my_module_off('TAD') and e.why is null and e.ready > 0 and not exists (select 1 from cst.tad_application_export x join cst.tad_application a on a.id = x.application_id where x.declaration_id = d.id and a.status = 'DRAFT')
      union all select 'REMIND', 'PLACE_GOODS', 'CUSTOMS', s.reference, l.description, null, 'BWH', l.id::text from cst.file_lot l join cst.customs_file c on c.id = l.file_id join s on s.id = c.shipment_id
        where v_duty and public.fn_module_on(v_t, 'BWH') and not public.fn_my_module_off('BWH') and l.tenant_id = v_t and l.place = 'BONDED' and l.earlier_ref is null and cst.fn_lot_live(l) and cst.fn_lot_open(l) > 0 and (select x.released from cst.fn_file_facts(c.id) x) and not exists (select 1 from cst.warehouse_stay q where q.lot_id = l.id)
      union all select 'REMIND', 'COUNT_DECISION', 'CUSTOMS', w.name, c.counted_on::text, null, 'BWH', c.id::text from cst.warehouse_count c join cst.warehouse w on w.id = c.warehouse_id
        where v_duty and public.fn_module_on(v_t, 'BWH') and not public.fn_my_module_off('BWH') and c.tenant_id = v_t and c.closed_at is not null and exists (select 1 from cst.warehouse_count_line n where n.count_id = c.id and n.found <> n.book and n.decision is null)
      union all select 'REMIND', 'PLAN_TRANSIT', 'CUSTOMS', x.ref, null, null, 'TRN', x.file_id::text from cst.fn_transits(v_t) x where v_duty and public.fn_module_on(v_t, 'TRN') and not public.fn_my_module_off('TRN') and x.state <> 'ARRIVED' and x.expected_on is null
      union all select 'REMIND', 'PAY_ASSESSMENT', 'FINANCE', coalesce(d.declaration_no, d.decl_type), (select x.reference from s x where x.id = d.shipment_id), null, 'TAX', d.id::text from cst.declaration d where v_duty and d.tenant_id = v_t and d.direction = 'IMPORT' and d.status = 'ASSESSED'
      union all select 'REMIND', 'USE_INVOICE', 'CUSTOMS', s.reference, i.invoice_no, null, 'DECLARE', s.id::text from s join ops.commercial_invoice i on i.shipment_id = s.id and i.tenant_id = v_t where v_duty and s.module = 'FIN'
        and exists (select 1 from ops.commercial_invoice_line y where y.invoice_id = i.id) and exists (select 1 from cst.fn_ship_declarations(s.id) d where d.status = 'DRAFT')
        and not exists (select 1 from ops.commercial_invoice_line y join cst.declaration_line_invoice x on x.invoice_line_id = y.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id where y.invoice_id = i.id and d.status <> 'CANCELLED')
      union all select distinct 'REMIND', 'ENTER_COSTS', 'FINANCE', z.consignment_ref, d.declaration_no, null::date, 'COST', z.consignment_ref from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
        where v_cost and z.organization_uid = core.tenant_org(v_t) and z.consignment_ref is not null and d.tenant_id = v_t and d.status = 'RELEASED' and d.released_at > now() - interval '90 days'
          and not exists (select 1 from goods_services.landed_charge c where c.organization_uid = z.organization_uid and c.consignment_ref = z.consignment_ref and c.stage in ('ACCRUED', 'ACTUAL'))
      union all select 'DRAWBACK', 'OPEN_RIGHT', 'FINANCE', r.declaration_no || ' / ' || r.line_no, r.item_code, r.last_day, 'DRAWBACK', r.line_id::text from cst.fn_drawback_rights(v_t) r where v_duty and public.fn_module_on(v_t, 'DRW') and not public.fn_my_module_off('DRW') and r.opened_at is null
      union all select 'DAY', l.kind, case when l.kind in ('CLAIM', 'GUARANTEE', 'RENEWAL', 'DEFERRAL', 'SETTLEMENT', 'COST_ADJUSTMENT', 'YEAR_CLOSE', 'PERIOD_CLOSE', 'PROGRAMME') then 'FINANCE' when l.kind = 'CONTRACT' then 'LOGISTICS' else 'CUSTOMS' end, l.what, null, l.due, 'DAY', l.kind
        from cst.fn_last_days(v_t) l where (v_duty or l.kind = 'CONTRACT' and v_ships) and l.due <= public.fn_today() + 30)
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
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_last_days_tell(p_tenant uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_days integer[] := coalesce((select s.notice_days from cst.compliance_setting s where s.tenant_id = p_tenant), '{90,60,30,15,7,1}'); v_users uuid[]; v_lines text[]; v_kinds text[]; v_customs boolean := public.fn_module_on(p_tenant, 'CST');
  v_open text[] := array['CONTRACT'] || case when public.fn_module_on(p_tenant, 'EDF') then array['CLAIM', 'PROGRAMME'] else '{}' end || case when public.fn_module_on(p_tenant, 'COO') then array['ORIGIN', 'ORIGIN_CHECK'] else '{}' end || case when public.fn_module_on(p_tenant, 'QIZ') then array['QIZ'] else '{}' end
    || case when public.fn_module_on(p_tenant, 'IDA') then array['IDA_LICENCE', 'IDA_FOLLOW_UP', 'IDA_ANSWER', 'IDA_APPROVAL'] else '{}' end || case when public.fn_module_on(p_tenant, 'ICA') then array['YEAR_CLOSE', 'PERIOD_CLOSE'] else '{}' end || case when public.fn_module_on(p_tenant, 'LCM') then array['COST_ADJUSTMENT'] else '{}' end;
begin
  if cardinality(v_days) = 0 then return 0; end if;
  select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null
    and (u.tenant_id = p_tenant and u.portal_role in ('logistics_manager', 'stakeholder_admin')
      or u.portal_role = 'logistics_director' and exists (select 1 from public.director_organizations d where d.user_id = u.id and d.tenant_id = p_tenant and d.ended_at is null));
  -- an organization without a manager is looked after by the portal admins
  if v_users is null then select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null and u.portal_role in ('super_admin', 'portal_admin'); end if;
  -- a message to nobody would be read by everyone
  if v_users is null then return 0; end if;
  with told as (
    insert into cst.last_day_notice as n (tenant_id, kind, what, due, step)
      select distinct p_tenant, l.kind, l.what, l.due, case when l.due < current_date then -1 - greatest(0, (current_date - date '2000-01-02') / 7 - (l.due - date '2000-01-02') / 7) else (select min(d) from unnest(v_days) d where d >= l.due - current_date) end
      from cst.fn_last_days(p_tenant) l where (v_customs or l.kind = any (v_open)) and (l.due < current_date or l.due - current_date <= (select max(d) from unnest(v_days) d))
    on conflict do nothing returning n.kind, n.what, n.due)
  select array_agg(concat_ws(' · ', t.due, t.what, case t.kind when 'CUSTODY' then 'Goods in customs custody' when 'GUARANTEE' then 'Guarantee ends' when 'ACID' then 'ACID number ends' when 'CLAIM' then 'Claim' when 'RETURN' then 'Goods exported again: release by'
      when 'PROGRAMME' then 'Support programme: apply by' when 'LICENCE' then 'Licence of a free zone ends' when 'ORIGIN' then 'Proof of origin ends' when 'QIZ' then 'Qualified zone period ends' when 'IDA_LICENCE' then 'Industrial licence or register ends'
      when 'IDA_FOLLOW_UP' then 'Industrial licence: look again' when 'IDA_ANSWER' then 'Answer to the industrial authority is due' when 'IDA_APPROVAL' then 'Import approval ends' when 'MACHINE' then 'Machine has to leave' when 'DEFERRAL' then 'Deferred charge is due' when 'RENEWAL' then 'Renew the guarantee' when 'PERMIT' then 'Permit or approval ends' when 'CONTRACT' then 'Contract ends' when 'APPROVAL' then 'Approval of an authority ends' when 'AUTHORIZATION' then 'Customs authorization ends' when 'DISPUTE' then 'Dispute with customs: appeal by' when 'FINDING' then 'Finding has to be closed' when 'ACTION' then 'Corrective action is due' when 'ORIGIN_CHECK' then 'Check of a proof of origin: answer by' when 'EZ_LICENCE' then 'Licence of an economic zone ends'
      when 'ZONE_ENTRY' then 'Entry permit of a free zone ends' when 'EZ_ENTRY' then 'Entry permit of an economic zone ends' when 'ZONE_APPROVAL' then 'Approval of a free zone ends' when 'EZ_APPROVAL' then 'Approval of an economic zone ends'
      when 'ZONE_OUTSIDE' then 'Goods have to be back in the free zone' when 'EZ_OUTSIDE' then 'Goods have to be back in the economic zone' end, cst.fn_last_day_level(t.due - current_date)) order by t.due, t.kind, t.what), array_agg(distinct t.kind)
    into v_lines, v_kinds from told t;
  if v_lines is null then return 0; end if;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
    values (p_tenant, case when v_kinds = '{CONTRACT}' then 'Contracts that end' when v_customs then 'Last days at customs' else 'Last days of compliance and finance' end, array_to_string(v_lines[1:15], chr(10)) || case when cardinality(v_lines) > 15 then chr(10) || '+' || cardinality(v_lines) - 15 else '' end, v_users, case when v_kinds = '{CONTRACT}' then '/contracts' when v_customs or public.fn_module_on(p_tenant, 'EDF') then '/customs/claims' when v_kinds && array['ORIGIN', 'ORIGIN_CHECK'] then '/customs/origin' when v_kinds && array['QIZ'] then '/customs/qiz'
      when v_kinds && array['IDA_LICENCE', 'IDA_FOLLOW_UP', 'IDA_ANSWER', 'IDA_APPROVAL'] then '/customs/ida' when v_kinds && array['YEAR_CLOSE', 'PERIOD_CLOSE'] then '/customs/yearly' else '/customs/landed-cost' end);
  return cardinality(v_lines);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_setting_save(p_two_people boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_manager_tenant();
begin
  perform public.fn_need_module('CST', 'EDF');
  if not coalesce(p_two_people, true) and exists (select 1 from ops.fn_role_approvers(v_t)) then raise exception 'A person with a work role can approve here, so every approval keeps its second person'; end if;
  insert into cst.compliance_setting (tenant_id, two_people) values (v_t, coalesce(p_two_people, true))
  on conflict (tenant_id) do update set two_people = excluded.two_people, updated_at = now();
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cst_paper_save(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; v_about text := p ->> 'about'; v_of uuid := nullif(p ->> 'about_id', '')::uuid; o record; v_path text := p ->> 'storage_path'; v_id bigint;
begin
  perform public.fn_need_module('CST', 'IDA', 'ICA', 'QIZ', 'COO', 'LCM', 'EDF');
  v_t := cst.fn_work_tenant(cst.fn_paper_area(p ->> 'about'), 'PREPARE', 'CST|IDA|ICA|QIZ|COO|LCM|EDF');
  if not coalesce(case v_about when 'NORM' then exists (select 1 from cst.norm n where n.id = v_of and n.tenant_id = v_t) when 'IDA_LICENCE' then exists (select 1 from cst.ida_licence n where n.id = v_of and n.tenant_id = v_t)
      when 'IDA_NEED' then exists (select 1 from cst.ida_need n where n.id = v_of and n.tenant_id = v_t) when 'IDA_CONTENT' then exists (select 1 from cst.ida_content n where n.id = v_of and n.tenant_id = v_t)
      when 'REGIME_MOVE' then exists (select 1 from cst.regime_move n where n.id = v_of and n.tenant_id = v_t)
      when 'YEARLY_REPORT' then exists (select 1 from cst.yearly_report n where n.id = v_of and n.tenant_id = v_t) when 'SETTLEMENT' then exists (select 1 from cst.settlement n where n.id = v_of and n.tenant_id = v_t)
      when 'EXPOSURE_ANSWER' then exists (select 1 from cst.exposure_answer n where n.id = v_of and n.tenant_id = v_t)
      when 'ORDER_SHARE' then exists (select 1 from cst.order_share n where n.id = v_of and n.tenant_id = v_t)
      when 'RULE_EXCEPTION' then exists (select 1 from cst.rule_exception n where n.id = v_of and n.tenant_id = v_t)
      when 'GUARANTEE' then exists (select 1 from cst.guarantee n where n.id = v_of and n.tenant_id = v_t)
      when 'TAD_APPLICATION' then exists (select 1 from cst.tad_application n where n.id = v_of and n.tenant_id = v_t)
      when 'WAREHOUSE' then exists (select 1 from cst.warehouse n where n.id = v_of and n.tenant_id = v_t)
      when 'WAREHOUSE_COUNT' then exists (select 1 from cst.warehouse_count n where n.id = v_of and n.tenant_id = v_t)
      when 'PERMIT' then exists (select 1 from cst.permit n where n.id = v_of and n.tenant_id = v_t)
      when 'CUSTOMS_FILE' then exists (select 1 from cst.customs_file n where n.id = v_of and n.tenant_id = v_t)
      when 'COST_ADJUSTMENT' then exists (select 1 from cst.cost_adjustment n where n.id = v_of and n.tenant_id = v_t) end, false) then raise exception 'The record of this paper was not found'; end if;
  if nullif(trim(p ->> 'file_name'), '') is null then raise exception 'The file has no name'; end if;
  if v_path is null or not starts_with(v_path, v_t || '/papers/' || v_of || '/') then raise exception 'The file is not in the folder of this record' using errcode = '42501'; end if;
  select (s.metadata ->> 'size')::bigint as size, s.metadata ->> 'mimetype' as mime into o from storage.objects s where s.bucket_id = 'documents' and s.name = v_path;
  if not found then raise exception 'The file did not arrive. Send it again.'; end if;
  if nullif(p ->> 'replaces', '') is not null then
    if not exists (select 1 from cst.paper x where x.id = (p ->> 'replaces')::bigint and x.tenant_id = v_t and x.about = v_about and x.about_id = v_of and x.removed_at is null) then raise exception 'The paper to replace was not found'; end if;
    if exists (select 1 from cst.paper x where x.replaces_id = (p ->> 'replaces')::bigint) then raise exception 'This paper has a newer version already'; end if;
  end if;
  insert into cst.paper (tenant_id, about, about_id, kind, file_name, storage_path, mime_type, size_bytes, replaces_id, version)
    values (v_t, v_about, v_of, coalesce((select x.kind from cst.paper x where x.id = nullif(p ->> 'replaces', '')::bigint), p ->> 'kind'), left(trim(p ->> 'file_name'), 255), v_path, o.mime, o.size, nullif(p ->> 'replaces', '')::bigint, coalesce((select x.version + 1 from cst.paper x where x.id = nullif(p ->> 'replaces', '')::bigint), 1)) returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception 'This file is already with the record';
  when check_violation or not_null_violation then raise exception 'Choose the kind of paper';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cst_paper_remove(p_id bigint, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; f cst.paper;
begin
  perform public.fn_need_module('CST', 'IDA', 'ICA', 'QIZ', 'COO', 'LCM', 'EDF');
  v_t := cst.fn_work_tenant(cst.fn_paper_area((select k.about from cst.paper k where k.id = p_id)), 'PREPARE', 'CST|IDA|ICA|QIZ|COO|LCM|EDF');
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  select * into f from cst.paper where id = p_id and tenant_id = v_t and removed_at is null for update;
  if f.id is null then raise exception 'This paper is not with the record any more'; end if;
  -- figures that count as accepted stand on the document of the authority
  if f.kind = 'DECISION' and exists (select 1 from cst.norm n where n.id = f.about_id and n.layer = 'ACCEPTED' and n.status in ('APPROVED', 'REPLACED'))
    and not exists (select 1 from cst.paper x where x.about_id = f.about_id and x.kind = 'DECISION' and x.removed_at is null and x.id <> f.id) then
    raise exception 'The accepted figures stand on this document. Add the right one first.'; end if;
  if f.kind in ('DECISION', 'LICENCE', 'CERTIFICATE') and (exists (select 1 from cst.ida_licence n where n.id = f.about_id and n.status not in ('DRAFT', 'WITHDRAWN')) or exists (select 1 from cst.ida_need n where n.id = f.about_id and n.layer = 'APPROVED' and n.status in ('APPROVED', 'REPLACED'))
      or exists (select 1 from cst.ida_content n where n.id = f.about_id and n.layer in ('ASSESSMENT', 'CERTIFICATE') and n.status in ('APPROVED', 'REPLACED'))
      or exists (select 1 from cst.regime_move n where n.id = f.about_id and n.status in ('APPROVED', 'DONE'))
      or exists (select 1 from cst.exposure_answer n where n.id = f.about_id and n.status = 'APPROVED')
      or exists (select 1 from cst.settlement n where n.id = f.about_id and n.customs = 'CLOSED') or exists (select 1 from cst.yearly_step n where n.report_id = f.about_id and n.step = 'CUSTOMS_CLOSED' and n.undone_why is null))
    and not exists (select 1 from cst.paper x where x.about_id = f.about_id and x.kind in ('DECISION', 'LICENCE', 'CERTIFICATE') and x.removed_at is null and x.id <> f.id) then
    raise exception 'This record stands on this document. Add the right one first.'; end if;
  if f.kind in ('LETTER', 'DECISION') and exists (select 1 from cst.tad_application n where n.id = f.about_id and n.status = 'APPROVED')
    and not exists (select 1 from cst.paper x where x.about_id = f.about_id and x.kind in ('LETTER', 'DECISION') and x.removed_at is null and x.id <> f.id) then
    raise exception 'This record stands on this document. Add the right one first.'; end if;
  if f.about = 'WAREHOUSE_COUNT' and exists (select 1 from cst.warehouse_count n where n.id = f.about_id and n.closed_at is not null)
    and not exists (select 1 from cst.paper x where x.about = f.about and x.about_id = f.about_id and x.removed_at is null and x.id <> f.id) then
    raise exception 'This record stands on this document. Add the right one first.'; end if;
  update cst.paper set removed_at = now(), removed_by = auth.uid(), removed_why = left(trim(p_note), 2000) where id = f.id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_exc_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid;
begin
  perform public.fn_need_module('CST', 'EDF');
  v_t := cst.fn_work_tenant('SETTLEMENTS', 'SEE', 'CST|EDF');
  return jsonb_build_object('organization', v_t,
    'exceptions', coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'prepared_by' - 'decided_by' - 'decided_at' - 'created_at' || jsonb_build_object('ended', e.valid_until < public.fn_today(), 'mine', e.prepared_by = auth.uid() and not ops.fn_super_decides(), 'day', e.created_at::date, 'by', (select u.full_name from public.users u where u.id = e.prepared_by), 'decider', (select u.full_name from public.users u where u.id = e.decided_by),
        'items', (select jsonb_agg(jsonb_build_object('about', i.about, 'label', i.label) order by i.id) from cst.rule_exception_item i where i.exception_id = e.id), 'papers', cst.fn_papers(e.id),
        'events', (select jsonb_agg(jsonb_build_object('id', h.id, 'action', h.action, 'day', h.created_at::date, 'note', h.note, 'by', (select u.full_name from public.users u where u.id = h.created_by)) order by h.id desc) from cst.rule_exception_event h where h.exception_id = e.id)) order by e.created_at desc)
      from cst.rule_exception e where e.tenant_id = v_t), '[]'),
    'waiting', coalesce((select jsonb_agg(to_jsonb(x) - 'prepared_by' - 'rule' || jsonb_build_object('covered', cst.fn_exception_of(x.about_id, x.rule, public.fn_today()) is not null) order by x.about, x.label) from cst.fn_unconfirmed(v_t) x), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_exc_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; v_id uuid; v_until date := nullif(p ->> 'valid_until', '')::date; v_n integer;
begin
  perform public.fn_need_module('CST', 'EDF');
  v_t := cst.fn_work_tenant('SETTLEMENTS', 'PREPARE', 'CST|EDF');
  if nullif(trim(p ->> 'exception_no'), '') is null then raise exception 'Enter a number'; end if;
  if nullif(trim(p ->> 'legal_basis'), '') is null then raise exception 'Enter the legal basis: the law, decree or letter that allows it'; end if;
  if nullif(trim(p ->> 'reason'), '') is null then raise exception 'Enter the reason'; end if;
  if v_until is null or v_until < public.fn_today() then raise exception 'Enter the last day of the exception. It is not in the past.'; end if;
  if jsonb_typeof(p -> 'records') is distinct from 'array' or jsonb_array_length(p -> 'records') = 0 then raise exception 'Choose the records it is for'; end if;
  insert into cst.rule_exception (tenant_id, exception_no, legal_basis, reason, valid_until) values (v_t, left(trim(p ->> 'exception_no'), 60), left(trim(p ->> 'legal_basis'), 2000), left(trim(p ->> 'reason'), 2000), v_until) returning id into v_id;
  insert into cst.rule_exception_item (exception_id, tenant_id, about, about_id, rule, label) select v_id, v_t, x.about, x.about_id, x.rule, x.label from cst.fn_unconfirmed(v_t) x where x.about_id::text in (select r from jsonb_array_elements_text(p -> 'records') r);
  get diagnostics v_n = row_count;
  if v_n <> (select count(distinct r) from jsonb_array_elements_text(p -> 'records') r) then raise exception 'One of these records needs no exception, or was sent already'; end if;
  insert into cst.rule_exception_event (exception_id, tenant_id, action) values (v_id, v_t, 'PREPARED');
  return v_id;
exception when unique_violation then raise exception 'This number is already used';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_exc_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; e cst.rule_exception; act text := p ->> 'action'; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000); v_to text;
begin
  perform public.fn_need_module('CST', 'EDF');
  v_t := cst.fn_work_tenant('SETTLEMENTS', ops.fn_step_level(p ->> 'action'), 'CST|EDF');
  select * into e from cst.rule_exception where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if e.id is null then raise exception 'Exception not found'; end if;
  if act = 'APPROVE' and e.status = 'PROPOSED' then
    -- always another person or the Portal Super Admin, also where an organization switched the second person off for other work
    if auth.uid() is null or e.prepared_by = auth.uid() and not ops.fn_super_decides() then raise exception 'Another person than the one who prepared it has to approve it' using errcode = '42501'; end if;
    if exists (select 1 from cst.rule_exception_item i join cst.fn_unconfirmed(v_t) x on x.about_id = i.about_id where i.exception_id = e.id and x.prepared_by = auth.uid()) and not ops.fn_super_decides() then raise exception 'You prepared one of the records of this exception. Another person has to approve it.' using errcode = '42501'; end if;
    if e.valid_until < public.fn_today() then raise exception 'The last day of this exception is over. Refuse it and write a new one.'; end if;
    if not exists (select 1 from cst.paper f where f.about_id = e.id and f.removed_at is null) then raise exception 'Add the evidence first: the letter, decision or opinion it stands on'; end if;
    v_to := 'APPROVED';
  elsif act = 'REFUSE' and e.status = 'PROPOSED' or act = 'TAKE_BACK' and e.status = 'APPROVED' then
    if v_note is null then raise exception 'Enter the reason'; end if;
    v_to := case act when 'REFUSE' then 'REFUSED' else 'TAKEN_BACK' end;
  else raise exception 'This step does not fit the exception as it is now'; end if;
  update cst.rule_exception set status = v_to, decided_by = auth.uid(), decided_at = now() where id = e.id;
  insert into cst.rule_exception_event (exception_id, tenant_id, action, note) values (e.id, v_t, v_to, v_note);
end $function$;

-- ---------- yearly report and background work ----------

CREATE OR REPLACE FUNCTION public.fn_fyr_rows(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_work_tenant('YEAR', 'SEE', 'ICA|CST');
  if p_from is null or p_to is null or p_to < p_from then raise exception 'The last day is before the first'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) - 'norm_ids' - 'orders' || jsonb_build_object('declaration_no', d.declaration_no, 'line_no', l.line_no, 'registered_on', d.lodged_at::date, 'figures', (select string_agg(n.norm_no || ' v' || n.version, ', ' order by n.norm_no, n.version) from cst.norm n where n.id = any (r.norm_ids))))
    from cst.fn_year_rows(v_t, p_from, p_to) r left join cst.declaration_line l on l.id = r.line_id left join cst.declaration d on d.id = l.declaration_id), '[]');
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_work_tenant('YEAR', 'SEE', 'ICA|CST');
  return jsonb_build_object('organization', v_t, 'me', auth.uid(),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name) from public.users u where u.tenant_id = v_t and coalesce(u.is_active, true)), '[]'),
    'years', coalesce((select jsonb_agg(to_jsonb(y) - 'tenant_id' - 'created_by' - 'updated_at' || jsonb_build_object('person', (select u.full_name from public.users u where u.id = y.responsible),
        'periods', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'starts_on', p.starts_on, 'ends_on', p.ends_on, 'close_by', p.close_by, 'locked_on', p.locked_at::date, 'by', (select u.full_name from public.users u where u.id = p.locked_by)) order by p.starts_on, p.kind desc) from cst.fiscal_period p where p.year_id = y.id), '[]'),
        'events', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'what', e.what, 'kind', e.kind, 'starts_on', e.starts_on, 'note', e.note, 'day', e.created_at::date, 'by', (select u.full_name from public.users u where u.id = e.created_by)) order by e.id desc) from cst.fiscal_event e where e.year_id = y.id), '[]'),
        'reports', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status, 'note', r.note, 'day', r.created_at::date, 'mine', r.prepared_by = auth.uid(), 'by', (select u.full_name from public.users u where u.id = r.prepared_by), 'papers', cst.fn_papers(r.id),
            'steps', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'step', s.step, 'done_on', s.done_on, 'reference', s.reference, 'note', s.note, 'undone_why', s.undone_why, 'by', (select u.full_name from public.users u where u.id = s.created_by)) order by s.id) from cst.yearly_step s where s.report_id = r.id), '[]')) order by r.version desc) from cst.yearly_report r where r.year_id = y.id), '[]'),
        'settlements', (select jsonb_build_object('all', count(*), 'open', count(*) filter (where cst.fn_settlement_paid(z.id) <> 'PAID'), 'authorised', count(*) filter (where z.authorised_at is not null), 'assessed', count(*) filter (where z.assessed_on is not null),
            'adjusted', count(*) filter (where cst.fn_adjusted(z.id) >= 2), 'informed', count(*) filter (where cst.fn_adjusted(z.id) >= 3)) from cst.settlement z where z.year_id = y.id and z.internal <> 'WITHDRAWN'),
        'still_open', case when y.status = 'OPEN' and y.ends_on < public.fn_today() then (select coalesce(jsonb_agg(jsonb_build_object('code', o.code, 'n', o.n, 'what', o.what) order by o.nr), '[]') from cst.fn_year_open(y.id) o) else '[]' end) order by y.starts_on desc)
      from cst.fiscal_year y where y.tenant_id = v_t), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_report(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; r cst.yearly_report;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_work_tenant('YEAR', 'SEE', 'ICA|CST');
  select * into r from cst.yearly_report where id = p_id and tenant_id = v_t;
  if r.id is null then raise exception 'Report not found'; end if;
  return jsonb_build_object('id', r.id, 'version', r.version, 'status', r.status, 'note', r.note, 'day', r.created_at::date, 'head', r.head, 'lots', r.lots,
    'lines', (select coalesce(jsonb_agg(to_jsonb(z) - 'tenant_id' - 'report_id' - 'norm_ids' || jsonb_build_object('product_name', (select g.description from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = z.product), 'material_name', (select g.description from goods_services.goods_services g where g.organization_uid = core.tenant_org(v_t) and g.item_code = z.material),
        'declaration_no', d.declaration_no, 'line_no', l.line_no, 'registered_on', d.lodged_at::date, 'pof', (select u.unl_name from md.unl u where u.unl_code = d.customs_office), 'pod', (select u.unl_name from md.unl u where u.unl_code = d.discharge_place),
        'orders', (select coalesce(jsonb_agg(jsonb_build_object('order_no', o.order_no, 'finished_on', o.finished_on, 'accepted', o.accepted, 'actual', o.actual, 'excess', o.excess, 'favourable', o.favourable, 'figures', (select k.norm_no || ' v' || k.version from cst.norm k where k.id = o.norm_id)) order by o.finished_on, o.order_no), '[]') from cst.yearly_order o where o.yearly_line_id = z.id),
        'figures', (select string_agg(n.norm_no || ' v' || n.version || coalesce(' (' || n.document_no || ')', ''), ', ' order by n.norm_no, n.version) from cst.norm n where n.id = any (z.norm_ids))) order by z.id), '[]')
      from cst.yearly_line z left join cst.declaration_line l on l.id = z.line_id left join cst.declaration d on d.id = l.declaration_id where z.report_id = r.id),
    'approvals', (select coalesce(jsonb_agg(jsonb_build_object('norm_no', n.norm_no, 'version', n.version, 'item_code', n.item_code, 'document_no', n.document_no, 'document_on', n.document_on, 'valid_from', n.valid_from, 'valid_to', n.valid_to) order by n.item_code, n.valid_from), '[]') from cst.norm n where n.id in (select unnest(z.norm_ids) from cst.yearly_line z where z.report_id = r.id)),
    'settlements', (select coalesce(jsonb_agg(cst.fn_settlement_view(s.id) order by s.settlement_no), '[]') from cst.settlement s where s.year_id = r.year_id and s.internal <> 'WITHDRAWN'), 'papers', cst.fn_papers(r.id));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_shares(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_work_tenant('YEAR', 'SEE', 'ICA|CST');
  return coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('figures', (select n.norm_no || ' v' || n.version from cst.norm n where n.id = x.norm_id), 'shares', coalesce((select jsonb_agg(to_jsonb(h) - 'tenant_id' - 'prepared_by' - 'decided_by' || jsonb_build_object('day', h.created_at::date, 'papers', cst.fn_papers(h.id),
      'by', (select u.full_name from public.users u where u.id = h.prepared_by), 'decider', (select u.full_name from public.users u where u.id = h.decided_by),
      'lines', (select jsonb_agg(jsonb_build_object('source', l.source, 'weight', l.weight, 'qty', l.qty, 'used', l.used) order by l.id) from cst.order_share_line l where l.share_id = h.id)) order by h.version desc)
    from cst.order_share h where h.order_id = x.order_id and h.material = x.material), '[]')) order by x.open desc, x.finished_on, x.order_no, x.material) from cst.fn_mixed_orders(v_t, p_from, p_to) x), '[]');
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_period_lock(p_id bigint, p_lock boolean, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; z cst.fiscal_period;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_work_tenant('YEAR', 'APPROVE', 'ICA|CST');
  select p.* into z from cst.fiscal_period p join cst.fiscal_year y on y.id = p.year_id where p.id = p_id and p.tenant_id = v_t and y.status = 'OPEN' for update of p;
  if z.id is null then raise exception 'This period was not found, or its year is closed'; end if;
  if coalesce(p_lock, true) = (z.locked_at is not null) then raise exception 'This was done already'; end if;
  if p_lock and z.ends_on >= public.fn_today() then raise exception 'This period has not ended yet'; end if;
  if p_lock then perform cst.fn_two_people(v_t, (select e.created_by from cst.fiscal_event e where e.year_id = z.year_id and e.what = 'PERIOD_REOPENED' and e.kind = z.kind and e.starts_on = z.starts_on order by e.id desc limit 1)); end if;
  if not p_lock and nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  update cst.fiscal_period set locked_at = case when p_lock then now() end, locked_by = case when p_lock then auth.uid() end where id = z.id;
  insert into cst.fiscal_event (tenant_id, year_id, what, kind, starts_on, note) values (v_t, z.year_id, case when p_lock then 'PERIOD_CLOSED' else 'PERIOD_REOPENED' end, z.kind, z.starts_on, left(nullif(trim(p_note), ''), 2000));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_close(p_year uuid, p_close boolean, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; y cst.fiscal_year; r cst.yearly_report; o record;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_work_tenant('YEAR', 'APPROVE', 'ICA|CST');
  select * into y from cst.fiscal_year where id = p_year and tenant_id = v_t for update;
  if y.id is null then raise exception 'Fiscal year not found'; end if;
  if coalesce(p_close, true) = (y.status = 'CLOSED') then raise exception 'This was done already'; end if;
  if p_close then
    select * into r from cst.yearly_report x where x.year_id = y.id and x.status = 'CURRENT';
    select * into o from cst.fn_year_open(y.id) limit 1;
    if o.code = 'PERIODS' then raise exception 'Close every period of the year first';
    elsif o.code = 'NO_REPORT' then raise exception 'Prepare the yearly report first';
    elsif o.code = 'REPORT_OLD' then raise exception 'Something was written down after the yearly report was prepared. Prepare a new version.';
    elsif o.code = 'STEPS' then raise exception 'Customs has to close the year and Finance has to confirm it first';
    elsif o.code = 'SETTLEMENTS' then raise exception 'A settlement of this year is still open';
    elsif o.code = 'DIFFERENCES' then raise exception 'Differences without an answer: %. Settle them, or add the decision of the authority.', o.what;
    elsif o.code = 'GAPS' then raise exception 'Something is missing in the numbers of the year: %. Correct it, or add the decision of the authority.', o.what;
    elsif o.code = 'GUARANTEES' then raise exception 'Write down how guarantee % was adjusted', o.what;
    elsif o.code = 'CUSTODY' then raise exception 'The custody period % has not been counted and closed', o.what;
    elsif o.code = 'COSTS' then raise exception 'Finance has not booked the landed cost of settlement %', o.what; end if;
    perform cst.fn_two_people(v_t, coalesce(r.prepared_by, y.created_by));
    perform cst.fn_two_people(v_t, (select e.created_by from cst.fiscal_event e where e.year_id = y.id and e.what = 'YEAR_REOPENED' order by e.id desc limit 1));
  elsif nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  update cst.fiscal_year set status = case when p_close then 'CLOSED' else 'OPEN' end, updated_at = now() where id = y.id;
  insert into cst.fiscal_event (tenant_id, year_id, what, note) values (v_t, y.id, case when p_close then 'YEAR_CLOSED' else 'YEAR_REOPENED' end, left(nullif(trim(p_note), ''), 2000));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_period_save(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; y cst.fiscal_year; v_from date := nullif(p ->> 'starts_on', '')::date; v_to date := nullif(p ->> 'ends_on', '')::date; v_id bigint := nullif(p ->> 'id', '')::bigint; v_kind text := p ->> 'kind';
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_work_tenant('YEAR', 'PREPARE', 'ICA|CST');
  select * into y from cst.fiscal_year where id = nullif(p ->> 'year_id', '')::uuid and tenant_id = v_t for update;
  if y.id is null then raise exception 'Fiscal year not found'; end if;
  if y.status = 'CLOSED' then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
  if v_id is not null then
    -- the months come from the year: only their deadline is set here
    update cst.fiscal_period set close_by = nullif(p ->> 'close_by', '')::date where id = v_id and year_id = y.id and locked_at is null;
    if not found then raise exception 'This period is closed. Reopen it first, with a reason.'; end if;
    return v_id;
  end if;
  if coalesce(v_kind, 'MONTH') = 'MONTH' then raise exception 'Choose a period of reports to customs or an adjustment period'; end if;
  if v_from is null or v_to is null or v_to < v_from or v_from < y.starts_on or v_to > y.ends_on then raise exception 'The days of a period lie inside its year'; end if;
  if v_kind = 'ADJUSTMENT' and nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
  insert into cst.fiscal_period (tenant_id, year_id, kind, starts_on, ends_on, close_by) values (v_t, y.id, v_kind, v_from, v_to, nullif(p ->> 'close_by', '')::date) returning id into v_id;
  if v_kind = 'ADJUSTMENT' then insert into cst.fiscal_event (tenant_id, year_id, what, kind, starts_on, note) values (v_t, y.id, 'PERIOD_REOPENED', v_kind, v_from, left(trim(p ->> 'note'), 2000)); end if;
  return v_id;
exception
  when unique_violation then raise exception 'A period of this kind starts on this day already';
  when check_violation then raise exception 'A period is closed after its last day, not before';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; v_id uuid := nullif(p ->> 'id', '')::uuid; y cst.fiscal_year; v_from date := nullif(p ->> 'starts_on', '')::date; v_to date := nullif(p ->> 'ends_on', '')::date; v_who uuid := nullif(p ->> 'responsible', '')::uuid; v_code text := nullif(trim(p ->> 'code'), ''); v_new boolean;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_work_tenant('YEAR', 'PREPARE', 'ICA|CST');
  if v_code is null then raise exception 'Enter a name for the year'; end if;
  if v_from is null or v_to is null then raise exception 'Enter the first and the last day of the year'; end if;
  if v_to <= v_from or v_to >= v_from + 732 then raise exception 'A fiscal year ends after it begins, and within two years'; end if;
  if v_who is not null and not exists (select 1 from public.users u where u.id = v_who and u.tenant_id = v_t) then raise exception 'Choose a person of this organization'; end if;
  if exists (select 1 from cst.fiscal_year x where x.tenant_id = v_t and x.id is distinct from v_id and x.starts_on <= v_to and x.ends_on >= v_from) then raise exception 'These days belong to another fiscal year already'; end if;
  if v_id is not null then
    select * into y from cst.fiscal_year where id = v_id and tenant_id = v_t for update;
    if y.id is null then raise exception 'Fiscal year not found'; end if;
    if y.status = 'CLOSED' then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
  end if;
  v_new := y.id is null or y.starts_on <> v_from or y.ends_on <> v_to;
  if y.id is not null and v_new and (exists (select 1 from cst.fiscal_event e where e.year_id = y.id) or exists (select 1 from cst.yearly_report r where r.year_id = y.id) or exists (select 1 from cst.settlement s where s.year_id = y.id)) then
    raise exception 'The days of this year are in use: a period was closed, a report prepared or a settlement written. They stay.'; end if;
  if y.id is null then
    insert into cst.fiscal_year (tenant_id, code, starts_on, ends_on, close_by, responsible, note) values (v_t, v_code, v_from, v_to, nullif(p ->> 'close_by', '')::date, v_who, left(nullif(trim(p ->> 'note'), ''), 2000)) returning id into v_id;
  else
    update cst.fiscal_year set code = v_code, starts_on = v_from, ends_on = v_to, close_by = nullif(p ->> 'close_by', '')::date, responsible = v_who, note = left(nullif(trim(p ->> 'note'), ''), 2000), updated_at = now() where id = v_id;
  end if;
  if v_new then
    delete from cst.fiscal_period where year_id = v_id and (kind = 'MONTH' or starts_on < v_from or ends_on > v_to);
    insert into cst.fiscal_period (tenant_id, year_id, kind, starts_on, ends_on)
      select v_t, v_id, 'MONTH', (v_from + make_interval(months => n))::date, least((v_from + make_interval(months => n + 1))::date - 1, v_to) from generate_series(0, 24) n where (v_from + make_interval(months => n))::date <= v_to;
  end if;
  return v_id;
exception
  when unique_violation then raise exception 'There is a fiscal year with this name already';
  when check_violation then raise exception 'The books are closed after the year has ended, not before';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_share_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; v_order uuid := nullif(p ->> 'order_id', '')::uuid; v_mat text := p ->> 'material'; v_method text := p ->> 'method'; o record; v_id uuid; v_sum numeric; v_rest numeric; v_first text; v_n integer;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_work_tenant('YEAR', 'PREPARE', 'ICA|CST');
  select * into o from cst.fn_share_order(v_t, v_order, v_mat);
  if v_method is null or v_method not in ('LINES', 'PROPORTION') then raise exception 'Choose how the quantity is divided'; end if;
  if nullif(trim(p ->> 'reference'), '') is null then raise exception 'Enter the number of the paper'; end if;
  if nullif(trim(p ->> 'basis'), '') is null then raise exception 'Enter what the shares are based on'; end if;
  if exists (select 1 from jsonb_array_elements(o.sources) s where s ->> 'source' = '') then raise exception 'Part of the material has no lot. Write down its lot first.'; end if;
  if exists (select 1 from cst.order_share h where h.order_id = v_order and h.material = v_mat and h.status = 'PROPOSED') then raise exception 'A share of this order waits for an approval already'; end if;
  -- every source once, none left out and none added
  select count(*) into v_n from jsonb_array_elements(p -> 'lines') l join jsonb_array_elements(o.sources) s on s ->> 'source' = l ->> 'source' where nullif(l ->> 'value', '') is not null;
  if v_n <> jsonb_array_length(o.sources) or v_n <> jsonb_array_length(p -> 'lines') then raise exception 'Enter a number for each import'; end if;
  if exists (select 1 from jsonb_array_elements(p -> 'lines') l where (l ->> 'value')::numeric < 0 or v_method = 'PROPORTION' and (l ->> 'value')::numeric = 0) then raise exception 'Enter a quantity above 0'; end if;
  select sum((l ->> 'value')::numeric) into v_sum from jsonb_array_elements(p -> 'lines') l;
  if v_method = 'LINES' and v_sum <> o.accepted then raise exception 'The shares are % together, and % are accepted for this order', trim_scale(v_sum), trim_scale(o.accepted); end if;
  select o.accepted - sum(round(o.accepted * (l ->> 'value')::numeric / v_sum, 6)), (array_agg(l ->> 'source' order by (l ->> 'value')::numeric desc, l ->> 'source'))[1] into v_rest, v_first from jsonb_array_elements(p -> 'lines') l;
  if v_method = 'LINES' then v_rest := 0; end if;
  insert into cst.order_share (tenant_id, order_id, order_no, site_code, product, material, finished_on, version, method, norm_id, produced, accepted, uom, basis, reference, residual)
    values (v_t, v_order, o.order_no, o.site_code, o.product, v_mat, o.finished_on, coalesce((select max(h.version) from cst.order_share h where h.order_id = v_order and h.material = v_mat), 0) + 1, v_method, o.norm_id, o.produced, o.accepted, o.uom, left(trim(p ->> 'basis'), 2000), left(trim(p ->> 'reference'), 200), v_rest) returning id into v_id;
  insert into cst.order_share_line (share_id, tenant_id, line_id, lot_no, weight, qty, used)
    select v_id, v_t, (s ->> 'line_id')::uuid, case when s ->> 'line_id' is null then s ->> 'lot_no' end, case when v_method = 'PROPORTION' then (l ->> 'value')::numeric end,
      case when v_method = 'LINES' then (l ->> 'value')::numeric else round(o.accepted * (l ->> 'value')::numeric / v_sum, 6) + case when l ->> 'source' = v_first then v_rest else 0 end end, (s ->> 'used')::numeric
    from jsonb_array_elements(p -> 'lines') l join jsonb_array_elements(o.sources) s on s ->> 'source' = l ->> 'source' order by s ->> 'registered_on' nulls last, s ->> 'source';
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_share_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; h cst.order_share; o record; v_action text := p ->> 'action'; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000);
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_work_tenant('YEAR', ops.fn_step_level(p ->> 'action'), 'ICA|CST');
  select * into h from cst.order_share where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if h.id is null then raise exception 'Share not found'; end if;
  if exists (select 1 from cst.fiscal_year y where y.tenant_id = v_t and y.status = 'CLOSED' and h.finished_on between y.starts_on and y.ends_on) then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
  if v_action = 'APPROVE' and h.status = 'PROPOSED' then
    perform cst.fn_two_people(v_t, h.prepared_by);
    if not exists (select 1 from cst.paper f where f.about_id = h.id and f.kind in ('DECISION', 'CERTIFICATE') and f.removed_at is null) then raise exception 'Add the document of the authority first'; end if;
    select * into o from cst.fn_share_order(v_t, h.order_id, h.material);
    if (o.norm_id, round(o.produced, 10), o.accepted) is distinct from (h.norm_id, h.produced, h.accepted) or (select array_agg(s ->> 'source' order by s ->> 'source') from jsonb_array_elements(o.sources) s) is distinct from (select array_agg(l.source order by l.source) from cst.order_share_line l where l.share_id = h.id) then
      raise exception 'The order or its accepted figures changed after this share was written down. Refuse it and write a new one.'; end if;
    update cst.order_share set status = 'REPLACED' where order_id = h.order_id and material = h.material and status = 'APPROVED';
  elsif v_action = 'REFUSE' and h.status = 'PROPOSED' or v_action = 'TAKE_BACK' and h.status = 'APPROVED' then
    if v_note is null then raise exception 'Enter the reason'; end if;
  else raise exception 'This step does not fit the share as it is now'; end if;
  update cst.order_share set status = case v_action when 'APPROVE' then 'APPROVED' when 'REFUSE' then 'REFUSED' else 'TAKEN_BACK' end, decided_by = auth.uid(), decided_at = now(), decided_why = v_note where id = h.id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_report_ask(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; y cst.fiscal_year; v_n integer; v_id uuid; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000);
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_work_tenant('YEAR', 'PREPARE', 'ICA|CST');
  select * into y from cst.fiscal_year where id = (p ->> 'year')::uuid and tenant_id = v_t;
  if y.id is null then raise exception 'Fiscal year not found'; end if;
  v_n := cst.fn_year_size(v_t, y.starts_on, y.ends_on);
  if v_n <= 500 and not coalesce((p ->> 'background')::boolean, false) then return jsonb_build_object('report', public.fn_fyr_report_make(y.id, v_note)); end if;
  if y.status = 'CLOSED' then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
  if y.ends_on >= public.fn_today() then raise exception 'The year has not ended yet. Look at the days so far instead.'; end if;
  if v_n = 0 then raise exception 'Nothing was made in this year: write down the production first'; end if;
  if v_note is null and exists (select 1 from cst.yearly_report r where r.year_id = y.id and r.status = 'CURRENT') then raise exception 'There is a report of this year already. Enter why a new version is needed.'; end if;
  if exists (select 1 from cst.year_job j where j.year_id = y.id and j.status in ('WAITING', 'RUNNING')) then raise exception 'This report is being made in the background already'; end if;
  insert into cst.year_job (tenant_id, year_id, note, orders, asked_by) values (v_t, y.id, v_note, v_n, auth.uid()) returning id into v_id;
  return jsonb_build_object('job', v_id, 'orders', v_n);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_report_make(p_year uuid, p_note text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_work_tenant('YEAR', 'PREPARE', 'ICA|CST');
  if exists (select 1 from cst.year_job j where j.year_id = p_year and j.tenant_id = v_t and j.status in ('WAITING', 'RUNNING')) then raise exception 'This report is being made in the background already'; end if;
  return cst.fn_year_write(v_t, p_year, p_note, null);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_fyr_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; r cst.yearly_report; v_step text := p ->> 'step'; v_ref text := left(nullif(trim(p ->> 'reference'), ''), 200); v_rank integer := cst.fn_step_rank(p ->> 'step'); v_missing integer;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_work_tenant(case when p ->> 'step' in ('FINANCE_ACKNOWLEDGED', 'POSTING_CHECKED') then 'YEAR|COST' else 'YEAR' end, ops.fn_step_level(p ->> 'step'), 'ICA|CST');
  select x.* into r from cst.yearly_report x join cst.fiscal_year y on y.id = x.year_id where x.id = nullif(p ->> 'report_id', '')::uuid and x.tenant_id = v_t and x.status = 'CURRENT' and y.status = 'OPEN' for update of x;
  if r.id is null then raise exception 'This report is not the current one, or its year is closed'; end if;
  if coalesce((p ->> 'undo')::boolean, false) then
    if nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
    if exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and cst.fn_step_rank(s.step) > greatest(v_rank, 1)) then raise exception 'Later steps stand on this one. Take them back first.'; end if;
    update cst.yearly_step set undone_why = left(trim(p ->> 'note'), 2000), undone_by = auth.uid() where id = (select max(s.id) from cst.yearly_step s where s.report_id = r.id and s.step = v_step and s.undone_why is null);
    if not found then raise exception 'This step was not done yet'; end if;
    return;
  end if;
  if v_rank = 1 and exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and s.step = 'APPROVAL') then raise exception 'This was done already'; end if;
  if v_rank = 2 then
    select 5 - count(*) into v_missing from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and cst.fn_step_rank(s.step) = 1;
    if v_missing > 0 then raise exception 'All five reviews come before the approval'; end if;
    if exists (select 1 from cst.yearly_line l where l.report_id = r.id and 'NO_SHARE' = any (l.flags)) then raise exception 'Production orders with several imports have no approved shares. Approve them and prepare a new version of the report.'; end if;
    perform cst.fn_two_people(v_t, r.prepared_by);
  end if;
  if v_rank = 3 or v_step in ('FINANCE_ACKNOWLEDGED', 'POSTING_CHECKED', 'GUARANTEE_ADJUSTED') then
    if not exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and s.step = 'APPROVAL') then raise exception 'The report is approved first'; end if;
  elsif v_rank >= 4 and not exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and s.step = 'SUBMITTED') then raise exception 'The report goes to customs first'; end if;
  if v_ref is null and v_step in ('SUBMITTED', 'ACKNOWLEDGED', 'EXAMINED', 'EVIDENCE_GIVEN', 'ASSESSED', 'GUARANTEE_ADJUSTED', 'CUSTOMS_CLOSED') then raise exception 'Enter the number of the paper'; end if;
  if v_step = 'CUSTOMS_CLOSED' and not exists (select 1 from cst.paper f where f.about_id = r.id and f.kind in ('DECISION', 'CERTIFICATE') and f.removed_at is null) then raise exception 'Add the document of the authority first'; end if;
  insert into cst.yearly_step (tenant_id, report_id, step, done_on, reference, note) values (v_t, r.id, v_step, cst.fn_day(p ->> 'done_on'), v_ref, left(nullif(trim(p ->> 'note'), ''), 2000));
exception
  when unique_violation then raise exception 'This was done already';
  when check_violation or not_null_violation then raise exception 'Choose the step';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_jobs_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('YEAR|COST|ORDERS|SETTLEMENTS', 'SEE', 'ICA|LCM|CST');
begin
  return jsonb_build_object('may', jsonb_build_object('year', ops.fn_may('YEAR', 'PREPARE') and public.fn_module_on(v_t, 'ICA')),
    'reports', case when not ops.fn_may('YEAR', 'SEE') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', j.id, 'year', y.code, 'status', j.status, 'step', j.step, 'orders', j.orders, 'lines', j.lines, 'tries', j.tries, 'restarts', j.restarts, 'error', j.error, 'by', u.full_name,
        'asked_at', j.asked_at, 'started_at', j.started_at, 'beat_at', j.beat_at, 'ended_at', j.ended_at, 'next_try_at', case when j.status = 'RUNNING' and j.tries > 0 then j.next_try_at end, 'stale', j.status in ('WAITING', 'RUNNING') and greatest(j.beat_at, j.next_try_at) < now() - interval '10 minutes') order by j.asked_at desc)
      from (select * from cst.year_job x where x.tenant_id = v_t order by x.asked_at desc limit 100) j join cst.fiscal_year y on y.id = j.year_id left join public.users u on u.id = j.asked_by), '[]') end,
    'costs', case when not ops.fn_may('COST', 'SEE') or not public.fn_module_on(v_t, 'LCM') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', j.settlement_id, 'settlement_no', s.settlement_no, 'status', j.status, 'tries', j.tries, 'error', j.error, 'created_at', j.created_at, 'updated_at', j.updated_at,
        'stale', j.updated_at < now() - interval '26 hours') order by j.updated_at) from cst.cost_job j join cst.settlement s on s.id = j.settlement_id where j.tenant_id = v_t and j.status <> 'DONE'), '[]') end,
    'notices', case when not ops.fn_may('COST', 'SEE') or not public.fn_module_on(v_t, 'LCM') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'adjustment_no', a.adjustment_no, 'kind', n.kind, 'tries', n.nr, 'error', n.error, 'sent_at', n.sent_at) order by n.sent_at desc)
        from (select distinct on (q.adjustment_id) q.* from cst.finance_notice q where q.tenant_id = v_t order by q.adjustment_id, q.nr desc) n join cst.cost_adjustment a on a.id = n.adjustment_id where n.error is not null and a.status in ('APPROVED', 'NOTIFIED')), '[]') end,
    'messages', case when not ops.fn_may('ORDERS', 'SEE') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'source', s.name, 'message_id', m.message_id, 'kind', m.kind, 'order_no', m.order_no, 'revision', m.revision, 'reason', m.reason, 'error', m.said, 'tries', m.tries, 'received_at', m.received_at) order by m.received_at desc)
        from (select * from ops.order_message x where x.tenant_id = v_t and x.result = 'REFUSED'
          -- a later message about the same order that was taken settles it
          and not exists (select 1 from ops.order_message z where z.source_id = x.source_id and z.result <> 'REFUSED' and z.order_no = x.order_no and z.kind is not distinct from x.kind and z.received_at > x.received_at) order by x.received_at desc limit 200) m join ops.order_source s on s.id = m.source_id), '[]') end);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_job_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; j cst.year_job; v_do text := p ->> 'action';
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_work_tenant('YEAR', 'PREPARE', 'ICA');
  begin select * into j from cst.year_job x where x.id = (p ->> 'id')::uuid and x.tenant_id = v_t for update nowait;
  exception when lock_not_available then raise exception 'This is being worked on right now. Try again in a moment.'; end;
  if j.id is null then raise exception 'Background work not found'; end if;
  if v_do = 'STOP' and j.status in ('WAITING', 'RUNNING') then
    update cst.year_job x set status = 'STOPPED', ended_at = now(), beat_at = now(), error = null where x.id = j.id;
    delete from cst.year_job_row w where w.job_id = j.id;
  elsif v_do = 'AGAIN' and j.status in ('FAILED', 'STOPPED') then
    if exists (select 1 from cst.year_job x where x.year_id = j.year_id and x.status in ('WAITING', 'RUNNING')) then raise exception 'This report is being made in the background already'; end if;
    if exists (select 1 from cst.fiscal_year y where y.id = j.year_id and y.status = 'CLOSED') then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
    update cst.year_job x set status = 'WAITING', step = 'READ', lines = null, print = null, tries = 0, restarts = 0, error = null, asked_by = auth.uid(), asked_at = now(), started_at = null, beat_at = now(), next_try_at = now(), ended_at = null where x.id = j.id;
  else raise exception 'This does not fit the state of this work'; end if;
end $function$;

-- ---------- export support ----------

CREATE OR REPLACE FUNCTION public.fn_rcv_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('CST', 'EDF');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('DUTY', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'on', jsonb_build_object('CST', public.fn_module_on(v_t, 'CST'), 'DRW', public.fn_module_on(v_t, 'DRW'), 'EDF', public.fn_module_on(v_t, 'EDF'), 'FNL', public.fn_module_on(v_t, 'FNL'), 'TAD', public.fn_module_on(v_t, 'TAD')),
    'two_people', coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true),
    'notice_days', coalesce((select to_jsonb(s.notice_days) from cst.compliance_setting s where s.tenant_id = v_t), '[90, 60, 30, 15, 7, 1]'), 'organization', v_t, 'me', auth.uid(), 'is_admin', public.is_platform_admin(),
    'guarantees', coalesce((select jsonb_agg(to_jsonb(g) - 'tenant_id' - 'created_by' - 'created_at' - 'updated_at' || jsonb_build_object('last_day', x.last_day, 'used', x.used, 'replaced_with', (select q.guarantee_no from cst.guarantee q where q.id = g.replaced_by), 'papers', cst.fn_papers(g.id),
        'waits', (select jsonb_build_object('id', q.id, 'kind', q.move ->> 'kind', 'amount', nullif(q.move ->> 'amount', '')::numeric, 'reference', q.move ->> 'reference', 'mine', q.prepared_by = auth.uid(), 'own_ok', ops.fn_super_decides(), 'by', (select u.full_name from public.users u where u.id = q.prepared_by)) from cst.guarantee_request q where q.guarantee_id = g.id and q.status = 'PROPOSED'),
        'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'amount', m.amount, 'new_expiry', m.new_expiry, 'moved_on', m.moved_on, 'reference', m.reference, 'note', m.note,
            'declaration_id', m.declaration_id, 'declaration_no', d.declaration_no, 'reverses_id', m.reverses_id, 'component', m.component, 'change', m.change, 'other', (select q.guarantee_no from cst.guarantee q where q.id = m.other_id), 'reversed', exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)) order by m.id desc)
          from cst.guarantee_move m left join cst.declaration d on d.id = m.declaration_id where m.guarantee_id = g.id), '[]'))
      order by x.last_day nulls last, g.guarantee_no) from cst.guarantee g join cst.fn_guarantees(v_t) x on x.id = g.id), '[]'),
    'claims', coalesce((select jsonb_agg(to_jsonb(c) - 'tenant_id' - 'created_at' - 'updated_at' || to_jsonb(m) || jsonb_build_object('recognised', cst.fn_claim_recognised(c.id),
        'lines', coalesce((select jsonb_agg(jsonb_build_object('declaration_line_id', l.declaration_line_id, 'basis', l.basis, 'rate_pct', l.rate_pct, 'addition', l.addition, 'deduction', l.deduction, 'adjust_rule', l.adjust_rule, 'trademark_id', l.trademark_id, 'trademark_pct', l.trademark_pct, 'trademark', (select t.name from cst.trademark t where t.id = l.trademark_id), 'amount', l.amount,
            'declaration_no', d.declaration_no, 'line_no', dl.line_no, 'item_code', dl.item_code, 'description', dl.description) order by d.declaration_no, dl.line_no)
          from cst.claim_line l join cst.declaration_line dl on dl.id = l.declaration_line_id join cst.declaration d on d.id = dl.declaration_id where l.claim_id = c.id), '[]'),
        'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'file_name', f.file_name, 'storage_path', f.storage_path, 'size_bytes', f.size_bytes, 'added_on', f.created_at::date,
            'by', (select u.full_name from public.users u where u.id = f.created_by), 'removed_why', f.removed_why) order by f.id) from cst.claim_file f where f.claim_id = c.id), '[]'),
        'events', coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'claim_id' - 'created_by' || jsonb_build_object('by', (select u.full_name from public.users u where u.id = e.created_by),
            'reversed', exists (select 1 from cst.claim_event r where r.reverses_id = e.id)) order by e.id desc) from cst.claim_event e where e.claim_id = c.id), '[]'))
      order by c.created_at desc) from cst.claim c cross join lateral cst.fn_claim_money(c.id) m where c.tenant_id = v_t), '[]'),
    'waits', cst.fn_tad_waits(v_t), 'programmes', cst.fn_programmes(),
    'trademarks', coalesce((select jsonb_agg(to_jsonb(t) - 'tenant_id' - 'created_at' - 'updated_at' order by t.name, t.registered_on) from cst.trademark t where t.tenant_id = v_t), '[]'),
    'trademark_rates', coalesce((select jsonb_agg(to_jsonb(r) - 'created_at' || jsonb_build_object('regulation', s.regulation, 'article', s.article, 'confirmed', cst.fn_source_confirmed(s.id)) order by r.exports_from nulls first) from cst.trademark_rate r join cst.reg_source s on s.id = r.source_id), '[]'), 'deadlines', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'what', x.what, 'due', x.due, 'days_left', x.due - public.fn_today(),
        'told_on', (select max(n.told_at)::date from cst.last_day_notice n where n.tenant_id = v_t and n.kind = x.kind and n.what = x.what and n.due = x.due)) order by x.due, x.kind, x.what) from (
        select y.kind, y.what, y.due from cst.fn_last_days(v_t) y
        union all select 'SOURCE', s.regulation || coalesce(' · ' || s.article, ''), s.review_on from cst.reg_source s where s.review_on is not null and public.is_platform_admin()) x), '[]'),
    'money', coalesce((select jsonb_agg(to_jsonb(y) order by y.currency) from (
        select k.currency, coalesce(max(s.amount), 0) as suspended, coalesce(max(s.unknown), 0) as suspended_unknown,
          coalesce(max(g.total), 0) as guaranteed, coalesce(max(g.used), 0) as guarantee_used, coalesce(max(g.expired), 0) as guarantee_expired,
          coalesce(max(w.paid), 0) as duty_paid, coalesce(max(w.entitled), 0) as duty_back, coalesce(max(w.home_back), 0) as home_back, coalesce(max(c.asked_home), 0) as home_claimed,
          coalesce(max(c.draft), 0) as not_sent, coalesce(max(c.pending), 0) as pending, coalesce(max(c.outstanding), 0) as outstanding, coalesce(max(c.received), 0) as received,
          coalesce(max(c.refused), 0) as refused, coalesce(max(c.asked_duty), 0) as duty_claimed
        from (select n.currency from cst.fn_suspended(v_t) n union select g.currency from cst.guarantee g where g.tenant_id = v_t union select c.currency from cst.claim c where c.tenant_id = v_t
              union select d.tax_currency from cst.declaration d where d.tenant_id = v_t and d.paid_at is not null) k
        left join cst.fn_suspended(v_t) s on s.currency = k.currency
        left join (select g.currency, sum(g.amount) filter (where coalesce(x.last_day, public.fn_today()) >= public.fn_today()) as total, sum(x.used) as used, sum(x.used) filter (where x.last_day < public.fn_today()) as expired
          from cst.guarantee g join cst.fn_guarantees(v_t) x on x.id = g.id where g.ended_on is null group by g.currency) g on g.currency = k.currency
        left join (select d.tax_currency as currency, sum(b.paid) as paid, sum(b.entitled) filter (where b.module = 'DRW') as entitled, sum(b.entitled) filter (where b.module = 'FNL') as home_back
          from (select 'DRW' as module, z.* from cst.fn_drawback(v_t) z union all select 'FNL', h.* from cst.fn_home_refund(v_t) h) b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id group by 1) w on w.currency = k.currency
        left join (select c.currency, sum(m.claimed) filter (where c.status in ('DRAFT', 'REVIEW', 'READY')) as draft,
            sum(m.claimed - m.approved - m.rejected) filter (where c.status not in ('DRAFT', 'REVIEW', 'READY')) as pending, sum(m.approved - m.received - m.written_off) as outstanding, sum(m.received) as received,
            sum(m.rejected) as refused, sum(m.claimed) filter (where c.module = 'DRW' and c.status <> 'REJECTED') as asked_duty, sum(m.claimed) filter (where c.module = 'FNL' and c.status <> 'REJECTED') as asked_home
          from cst.claim c cross join lateral cst.fn_claim_money(c.id) m where c.tenant_id = v_t and c.status <> 'CANCELLED' group by c.currency) c on c.currency = k.currency
        group by k.currency) y), '[]'),
    'sources', coalesce((select jsonb_agg(to_jsonb(s) - 'created_at' - 'updated_at' - 'verified_by' || jsonb_build_object('status', cst.fn_source_status(s), 'versions',
      coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'day', v.changed_at::date, 'why', v.why, 'was', v.was) order by v.id desc) from cst.reg_source_version v where v.source_id = s.id), '[]'),
      'checks', coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'read_on', k.read_on, 'outcome', k.outcome, 'url', k.url, 'found', k.found, 'reader', k.reader) order by k.read_on desc, k.id desc) from cst.reg_check k where k.source_id = s.id), '[]')) order by s.module, s.regulation, s.article) from cst.reg_source s), '[]'), 'gaps', coalesce((select jsonb_agg(to_jsonb(g) - 'created_at' - 'updated_at' order by g.status = 'CLOSED', g.priority, g.module, g.what) from cst.evidence_gap g), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_lines(p_kind text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('CST', 'EDF', 'COO');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('DUTY', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  if p_kind in ('DRW', 'FNL') then
    return coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'currency', d.tax_currency,
        'paid', b.paid, 'refund_pct', b.refund_pct, 'last_day', b.last_day, 'share_used', round(b.share_used, 6), 'share_proven', round(b.share_proven, 6), 'entitled', b.entitled,
        'claimed', (select coalesce(sum(x.amount), 0) from cst.claim_line x join cst.claim c on c.id = x.claim_id where x.declaration_line_id = l.id and c.module = p_kind and c.status not in ('CANCELLED', 'REJECTED')))
      order by b.last_day nulls last, d.declaration_no, l.line_no)
      from (select w.* from cst.fn_drawback(v_t) w where p_kind = 'DRW' union all select h.* from cst.fn_home_refund(v_t) h where p_kind = 'FNL') b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id), '[]');
  elsif p_kind = 'EDF' then
    return coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'quantity', l.quantity, 'uom', l.uom,
        'status', d.status, 'released_at', d.released_at, 'hs_code', l.hs_code, 'currency', d.tax_currency, 'value', cst.fn_line_value(l.id),
        'trademark_pct', cst.fn_trademark_pct(d.released_at::date), 'trademark_id', cst.fn_trademark_of(v_t, l.item_code, d.released_at::date),
        'claimed', coalesce((select jsonb_object_agg(q.programme, q.basis) from (select upper(trim(c.programme)) as programme, sum(x.basis) as basis from cst.claim_line x join cst.claim c on c.id = x.claim_id
          where x.declaration_line_id = l.id and c.module = 'EDF' and c.status not in ('CANCELLED', 'REJECTED') group by 1) q), '{}'))
      order by d.released_at desc nulls first, d.declaration_no, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = v_t and d.direction = 'EXPORT' and d.status <> 'CANCELLED'), '[]');
  elsif p_kind = 'PAY' then
    return coalesce((select jsonb_agg(jsonb_build_object('declaration_id', d.id, 'declaration_no', d.declaration_no, 'regime', d.regime, 'status', d.status, 'paid_on', d.paid_at::date, 'payment_ref', d.payment_ref, 'currency', d.tax_currency,
        'suspended', d.regime in ('TEMP_ADMISSION', 'TEMP_IMPORT', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED', 'TRANSIT'),
        'lines', (select coalesce(jsonb_agg(jsonb_build_object('line_id', l.id, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description,
            'duty_estimate', round(t.amount * case when d.currency = d.tax_currency then 1 else d.fx_rate end, 2), 'duty_paid', t.paid_amount) order by l.line_no), '[]')
          from cst.declaration_line l left join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY' where l.declaration_id = d.id))
      order by d.lodged_at desc nulls last, d.declaration_no) from cst.declaration d where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED')), '[]');
  end if;
  raise exception 'Unknown list';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_claim_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'CST|EDF'); v_id uuid := nullif(p ->> 'id', '')::uuid; v_module text := p ->> 'module'; c cst.claim; x jsonb; d cst.declaration; v_line uuid; n int := 0;
  v_no text := nullif(trim(p ->> 'claim_no'), ''); v_cur text := nullif(upper(p ->> 'currency'), ''); v_basis numeric; v_rate numeric; v_amount numeric; v_add numeric; v_less numeric; v_rule text; v_mark uuid; v_plus numeric; g cst.support_programme;
begin
  perform public.fn_need_module('CST', 'EDF');
  if v_id is not null then
    select * into c from cst.claim where id = v_id and tenant_id = v_t for update;
    if c.id is null then raise exception 'Claim not found'; end if;
    if c.status <> 'DRAFT' then raise exception 'Only a draft can be changed. Send the claim back first.'; end if;
    v_module := c.module;
  end if;
  if v_module is null or v_module not in ('DRW', 'FNL', 'EDF') then raise exception 'Choose what is claimed'; end if;
  if not public.fn_module_on(v_t, v_module) then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if v_module = 'EDF' and nullif(trim(p ->> 'programme'), '') is null then raise exception 'Enter the name of the support programme'; end if;
  if v_module = 'EDF' then
    -- a programme of the list keeps its rules, also when only its name was typed
    perform pg_advisory_xact_lock_shared(hashtextextended('cst.programmes', 0));
    select * into g from cst.support_programme where upper(trim(name)) = upper(trim(p ->> 'programme'));
  end if;
  if jsonb_array_length(coalesce(p -> 'lines', '[]')) = 0 then raise exception 'Add at least one line to the claim'; end if;
  select dd.tax_currency into v_cur from cst.declaration_line l join cst.declaration dd on dd.id = l.declaration_id
    where dd.tenant_id = v_t and l.id = nullif(p -> 'lines' -> 0 ->> 'declaration_line_id', '')::uuid;
  if v_cur is null then raise exception 'Line %: choose the declaration line', 1; end if;
  if v_no is null then
    select v_module || '-' || to_char(public.fn_today(), 'YYYY') || '-' || lpad((count(*) + 1)::text, 4, '0') into v_no from cst.claim k where k.tenant_id = v_t and k.module = v_module;
  end if;
  begin
    if v_id is null then
      insert into cst.claim (tenant_id, module, claim_no, programme, currency) values (v_t, v_module, v_no, case when v_module = 'EDF' then trim(p ->> 'programme') end, v_cur) returning id into v_id;
    end if;
    update cst.claim set claim_no = v_no, programme = case when v_module = 'EDF' then coalesce(g.name, trim(p ->> 'programme')) end, programme_id = g.id, authority = nullif(trim(p ->> 'authority'), ''), currency = v_cur,
      due_on = nullif(p ->> 'due_on', '')::date, source_id = coalesce(nullif(p ->> 'source_id', '')::uuid, g.source_id), note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id;
  exception when unique_violation then raise exception 'You already have a claim with this number';
  end;
  delete from cst.claim_line where claim_id = v_id;
  for x in select * from jsonb_array_elements(p -> 'lines') loop
    n := n + 1; v_line := nullif(x ->> 'declaration_line_id', '')::uuid; v_basis := null; v_rate := null; v_add := 0; v_less := 0; v_rule := null; v_mark := null; v_plus := null; v_amount := nullif(x ->> 'amount', '')::numeric;
    select dd.* into d from cst.declaration_line l join cst.declaration dd on dd.id = l.declaration_id where l.id = v_line and dd.tenant_id = v_t;
    if d.id is null then raise exception 'Line %: choose the declaration line', n; end if;
    if d.direction <> (case v_module when 'EDF' then 'EXPORT' else 'IMPORT' end) then raise exception 'Line %: duty back is for an import line, export support for an export line', n; end if;
    if v_module = 'DRW' and d.regime <> 'DRAWBACK' then raise exception 'Line %: drawback is only for goods that were imported under drawback', n; end if;
    if v_module = 'FNL' and d.regime <> 'HOME_USE' then raise exception 'Line %: the refund for refused goods is only for goods that were imported for home use', n; end if;
    if d.tax_currency <> v_cur then raise exception 'Line %: one claim has one currency', n; end if;
    if v_module = 'EDF' then
      v_basis := nullif(x ->> 'basis', '')::numeric; v_rate := nullif(x ->> 'rate_pct', '')::numeric;
      if d.status <> 'RELEASED' then raise exception 'Line %: the export declaration is not released yet', n; end if;
      if cst.fn_line_value(v_line) is null then raise exception 'Line %: enter the exchange rate in the export declaration', n; end if;
      if coalesce(v_basis, 0) <= 0 or coalesce(v_rate, 0) <= 0 then raise exception 'Line %: enter the value and the rate of the programme', n; end if;
      perform cst.fn_programme_line(g.id, v_line, v_rate, n);
      -- what the programme adds or takes off beside the rate needs the rule it stands on
      v_add := coalesce(nullif(x ->> 'addition', '')::numeric, 0); v_less := coalesce(nullif(x ->> 'deduction', '')::numeric, 0); v_rule := nullif(trim(x ->> 'adjust_rule'), '');
      if v_add < 0 or v_less < 0 then raise exception 'Line %: what is added or taken off cannot be below 0', n; end if;
      if v_add + v_less > 0 and v_rule is null then raise exception 'Line %: enter the rule of the programme for what is added or taken off', n; end if;
      if v_add + v_less = 0 then v_rule := null; end if;
      v_mark := nullif(x ->> 'trademark_id', '')::uuid; v_plus := cst.fn_trademark_line(v_t, v_mark, d.released_at::date, n);
      v_amount := round(v_basis * v_rate / 100, 2) + round(v_basis * coalesce(v_plus, 0) / 100, 2) + v_add - v_less;
    end if;
    if coalesce(v_amount, 0) <= 0 then raise exception 'Line %: enter an amount above 0', n; end if;
    begin
      insert into cst.claim_line (claim_id, tenant_id, declaration_line_id, basis, rate_pct, addition, deduction, adjust_rule, trademark_id, trademark_pct, amount) values (v_id, v_t, v_line, v_basis, v_rate, v_add, v_less, v_rule, v_mark, v_plus, v_amount);
    exception when unique_violation then raise exception 'Line %: this declaration line is in the claim twice', n;
    end;
  end loop;
  perform cst.fn_claims_hold(v_t);
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_claim_event_save(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('DUTY', ops.fn_step_level(p ->> 'action'), 'CST|EDF'); c cst.claim; m record; k record; o cst.claim_event; act text := p ->> 'action'; v_to text; v_on date := cst.fn_day(p ->> 'happened_on');
  v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_rej numeric := nullif(p ->> 'rejected', '')::numeric;
  allowed constant jsonb := '{"REVIEW": ["DRAFT"], "BACK": ["REVIEW", "READY"], "APPROVE": ["REVIEW"], "SUBMIT": ["READY"], "EXAMINE": ["SUBMITTED", "INFO_REQUESTED"], "ASK": ["SUBMITTED", "UNDER_REVIEW", "APPEALED"],
    "DECIDE": ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "PART_APPROVED", "APPEALED"], "APPEAL": ["PART_APPROVED", "REJECTED"], "RECEIVE": ["PART_APPROVED", "APPROVED", "APPEALED"], "WRITE_OFF": ["PART_APPROVED", "APPROVED"], "RECOGNISE": ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "PART_APPROVED", "APPROVED", "APPEALED"],
    "REVERSE": ["SUBMITTED", "INFO_REQUESTED", "PART_APPROVED", "APPROVED", "REJECTED", "APPEALED", "UNDER_REVIEW"], "CLOSE": ["PART_APPROVED", "APPROVED", "REJECTED"], "CANCEL": ["DRAFT", "REVIEW", "READY", "SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED"]}';
begin
  perform public.fn_need_module('CST', 'EDF');
  select * into c from cst.claim where id = nullif(p ->> 'claim_id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Claim not found'; end if;
  if c.module <> 'EDF' and not public.fn_module_on(v_t, 'CST') then raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if act is null or not allowed ? act then raise exception 'Unknown step'; end if;
  if not (allowed -> act) ? c.status then raise exception 'This step is not possible now. Open the claim again: it may have changed.'; end if;
  if act not in ('REVIEW', 'BACK', 'APPROVE', 'SUBMIT', 'CANCEL') and v_on < c.submitted_on then raise exception 'The day is before the claim was sent'; end if;
  select * into m from cst.fn_claim_money(c.id);
  if act not in ('DECIDE', 'RECEIVE', 'WRITE_OFF', 'RECOGNISE') then v_amount := null; v_rej := null; end if;
  if act in ('SUBMIT', 'DECIDE', 'RECEIVE', 'RECOGNISE') and v_ref is null then raise exception 'Enter the reference of the document that proves it'; end if;
  if act in ('BACK', 'APPEAL', 'WRITE_OFF', 'REVERSE', 'CANCEL') and v_note is null then raise exception 'Enter the reason'; end if;
  v_to := case act when 'REVIEW' then 'REVIEW' when 'BACK' then 'DRAFT' when 'APPROVE' then 'READY' when 'SUBMIT' then 'SUBMITTED' when 'EXAMINE' then 'UNDER_REVIEW' when 'ASK' then 'INFO_REQUESTED'
    when 'APPEAL' then 'APPEALED' when 'CLOSE' then 'CLOSED' when 'CANCEL' then 'CANCELLED' else c.status end;
  if act in ('REVIEW', 'APPROVE', 'SUBMIT') and exists (select 1 from cst.claim_line l join cst.declaration_line dl on dl.id = l.declaration_line_id join cst.declaration d on d.id = dl.declaration_id
      where l.claim_id = c.id and l.trademark_id is not null and l.trademark_pct is distinct from cst.fn_trademark_pct(d.released_at::date)) then
    raise exception 'The trademark incentive changed since this claim was saved. Open the claim as a draft and save it again.';
  end if;
  if act = 'APPROVE' then
    if c.prepared_by = auth.uid() and not ops.fn_super_decides() and coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true) then
      raise exception 'Another person than the one who prepared the claim has to approve it' using errcode = '42501';
    end if;
    if v_note is null and not exists (select 1 from cst.reg_source r where r.id = c.source_id and r.verified_on is not null) then
      raise exception 'The legal source of this claim is not confirmed. Enter why the claim may go ahead.';
    end if;
  elsif act = 'SUBMIT' then
    perform cst.fn_may_go_out(v_t, c.id, v_on);
    for k in select distinct d.id, d.declaration_no, g.collected_pct, coalesce(cst.fn_export_received_pct(d.id), 0) as pct from cst.support_programme g join cst.claim_line x on x.claim_id = c.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id
        where g.id = c.programme_id and g.collected_pct is not null loop
      if k.pct < k.collected_pct then raise exception 'Export %: % %% of its value came in from abroad, the programme asks for % %%', k.declaration_no, k.pct::float8, k.collected_pct::float8; end if;
    end loop;
    -- a share that cannot be worked out stops nobody: the authority looks at the papers
    for k in select d.declaration_no || ' / ' || l.line_no as line, g.local_pct, cst.fn_line_local_pct(l.id) as pct from cst.support_programme g join cst.claim_line x on x.claim_id = c.id join cst.declaration_line l on l.id = x.declaration_line_id join cst.declaration d on d.id = l.declaration_id
        where g.id = c.programme_id and g.local_pct is not null loop
      if k.pct < k.local_pct then raise exception 'Export %: its local share is % %%, the programme asks for % %%', k.line, k.pct::float8, k.local_pct::float8; end if;
    end loop;
  elsif act = 'DECIDE' then
    v_amount := coalesce(v_amount, 0); v_rej := coalesce(v_rej, 0);
    if v_amount < 0 or v_rej < 0 then raise exception 'An amount cannot be below 0'; end if;
    if c.status = 'APPEALED' and m.claimed = m.approved + m.rejected then
      -- the answer to an appeal turns a refused amount into an approved one, or leaves it refused
      if v_amount > m.rejected or v_rej > m.rejected - v_amount then raise exception 'Only % was refused', m.rejected; end if;
      v_rej := -v_amount;
    else
      if v_amount + v_rej <= 0 then raise exception 'Enter what was approved or refused'; end if;
      if m.approved + m.rejected + v_amount + v_rej > m.claimed then raise exception 'Only % is still open', m.claimed - m.approved - m.rejected; end if;
    end if;
    m.approved := m.approved + v_amount; m.rejected := m.rejected + v_rej;
    if m.claimed - m.rejected < cst.fn_claim_recognised(c.id) then raise exception 'Finance recognised % of this claim. Reverse that first.', cst.fn_claim_recognised(c.id); end if;
  elsif act in ('RECEIVE', 'WRITE_OFF') then
    if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
    if v_amount > m.approved - m.received - m.written_off then raise exception 'Only % is still to be received', m.approved - m.received - m.written_off; end if;
    v_rej := null;
  elsif act = 'RECOGNISE' then
    -- Finance books the support as income: never more than was claimed and not refused. It changes no step of the claim.
    if c.module <> 'EDF' then raise exception 'Only export support is recognised as income here'; end if;
    if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
    if v_amount > m.claimed - m.rejected - cst.fn_claim_recognised(c.id) then raise exception 'Only % can still be recognised', m.claimed - m.rejected - cst.fn_claim_recognised(c.id); end if;
    v_rej := null;
  elsif act = 'REVERSE' then
    select * into o from cst.claim_event where id = nullif(p ->> 'reverses_id', '')::bigint and claim_id = c.id and action in ('DECIDE', 'RECEIVE', 'WRITE_OFF', 'RECOGNISE');
    if o.id is null then raise exception 'Only a decision, a receipt, an amount written off or an amount recognised can be reversed'; end if;
    if exists (select 1 from cst.claim_event r where r.reverses_id = o.id) then raise exception 'This was already reversed'; end if;
    v_amount := o.amount; v_rej := o.rejected;
    if o.action = 'DECIDE' then
      m.approved := m.approved - o.amount; m.rejected := m.rejected - o.rejected;
      if m.approved < m.received + m.written_off then raise exception 'Reverse the receipts first: % was received', m.received; end if;
      if m.rejected < 0 then raise exception 'Reverse the later decision first'; end if;
    end if;
  elsif act = 'CLOSE' and (m.claimed <> m.approved + m.rejected or m.approved <> m.received + m.written_off) then
    raise exception 'The claim is still open: % is undecided and % is not received', m.claimed - m.approved - m.rejected, m.approved - m.received - m.written_off;
  elsif act = 'CANCEL' and m.approved > 0 then raise exception 'An approved claim cannot be cancelled';
  elsif act = 'CANCEL' and cst.fn_claim_recognised(c.id) > 0 then raise exception 'Finance recognised % of this claim. Reverse that first.', cst.fn_claim_recognised(c.id);
  end if;
  if act = 'DECIDE' or (act = 'REVERSE' and o.action = 'DECIDE') then
    v_to := case when m.approved + m.rejected = 0 then 'UNDER_REVIEW' when m.approved = m.claimed then 'APPROVED' when m.rejected = m.claimed then 'REJECTED' else 'PART_APPROVED' end;
  end if;
  insert into cst.claim_event (claim_id, tenant_id, action, from_status, to_status, amount, rejected, happened_on, reference, note, reverses_id)
  values (c.id, v_t, act, c.status, v_to, v_amount, v_rej, v_on, v_ref, v_note, o.id);
  update cst.claim set status = v_to, submitted_on = case when act = 'SUBMIT' then v_on else submitted_on end, authority_ref = case when act = 'SUBMIT' then v_ref else authority_ref end,
    due_on = case when p ? 'due_on' then nullif(p ->> 'due_on', '')::date when v_to in ('CLOSED', 'CANCELLED', 'REJECTED') then null else due_on end, updated_at = now() where id = c.id;
  perform cst.fn_claims_hold(v_t);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_file_save(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'CST|EDF'); c cst.claim; o record; v_path text := p ->> 'storage_path'; v_id bigint;
begin
  perform public.fn_need_module('CST', 'EDF');
  select * into c from cst.claim where id = nullif(p ->> 'claim_id', '')::uuid and tenant_id = v_t;
  if c.id is null then raise exception 'Claim not found'; end if;
  if c.module <> 'EDF' and not public.fn_module_on(v_t, 'CST') then raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if c.status = 'CANCELLED' then raise exception 'A cancelled claim takes no more papers'; end if;
  if nullif(trim(p ->> 'file_name'), '') is null then raise exception 'The file has no name'; end if;
  if v_path is null or not starts_with(v_path, v_t || '/claims/' || c.id || '/') then raise exception 'The file is not in the folder of this claim' using errcode = '42501'; end if;
  select (s.metadata ->> 'size')::bigint as size, s.metadata ->> 'mimetype' as mime into o from storage.objects s where s.bucket_id = 'documents' and s.name = v_path;
  if not found then raise exception 'The file did not arrive. Send it again.'; end if;
  insert into cst.claim_file (tenant_id, claim_id, kind, file_name, storage_path, mime_type, size_bytes) values (v_t, c.id, p ->> 'kind', left(trim(p ->> 'file_name'), 255), v_path, o.mime, o.size) returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception 'This file is already with the claim';
  when check_violation or not_null_violation then raise exception 'Choose the kind of paper';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_file_remove(p_id bigint, p_note text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'CST|EDF');
begin
  perform public.fn_need_module('CST', 'EDF');
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  update cst.claim_file set removed_at = now(), removed_by = auth.uid(), removed_why = left(trim(p_note), 2000) where id = p_id and tenant_id = v_t and removed_at is null;
  if not found then raise exception 'This paper is not with the claim any more'; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_export_receipt_save(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'CST|EDF'); d cst.declaration; o cst.export_receipt; v_on date := cst.fn_day(p ->> 'received_on'); v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_ref text := nullif(trim(p ->> 'reference'), ''); v_id bigint;
begin
  perform public.fn_need_module('CST', 'EDF');
  if nullif(p ->> 'reverses_id', '') is not null then
    select * into o from cst.export_receipt r where r.id = (p ->> 'reverses_id')::bigint and r.tenant_id = v_t and r.reverses_id is null;
    if o.id is null then raise exception 'Receipt not found'; end if;
    if exists (select 1 from cst.export_receipt r where r.reverses_id = o.id) then raise exception 'This was already reversed'; end if;
    if nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
    insert into cst.export_receipt (tenant_id, declaration_id, amount, received_on, reference, note, reverses_id) values (v_t, o.declaration_id, o.amount, v_on, o.reference, trim(p ->> 'note'), o.id) returning id into v_id;
    return v_id;
  end if;
  select * into d from cst.declaration x where x.id = nullif(p ->> 'declaration_id', '')::uuid and x.tenant_id = v_t and x.direction = 'EXPORT' and x.status not in ('DRAFT', 'CANCELLED');
  if d.id is null then raise exception 'Declaration not found'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
  if v_ref is null then raise exception 'Enter the number of the paper of the bank'; end if;
  -- one transfer can pay several exports, but it is entered once for each of them
  if exists (select 1 from cst.export_receipt r where r.declaration_id = d.id and upper(trim(r.reference)) = upper(v_ref) and r.reverses_id is null and not exists (select 1 from cst.export_receipt b where b.reverses_id = r.id)) then raise exception 'This paper of the bank is entered for this export already'; end if;
  insert into cst.export_receipt (tenant_id, declaration_id, amount, received_on, reference, note) values (v_t, d.id, v_amount, v_on, left(v_ref, 200), nullif(trim(p ->> 'note'), '')) returning id into v_id;
  return v_id;
end $function$;

-- ---------- origin and what an export is made of ----------

CREATE OR REPLACE FUNCTION public.fn_coo_proof_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ORIGIN', 'PREPARE', 'COO'); v_co text := core.tenant_org(v_t); v_id uuid := nullif(p ->> 'id', '')::uuid; c cst.origin_proof; x jsonb; i int := 0; v_q numeric; v_scheme text := nullif(p ->> 'scheme_code', '');
  v_dir text := p ->> 'direction'; v_no text := nullif(trim(p ->> 'proof_no'), ''); v_old uuid := nullif(p ->> 'replaces_id', '')::uuid; v_have numeric; v_used numeric; v_uom text; e goods_services.export_consumption; v_check jsonb; v_det bigint;
begin
  perform public.fn_need_module('COO');
  if not public.fn_module_on(v_t, 'COO') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if v_no is null then raise exception 'Enter the number of the proof'; end if;
  if v_scheme is not null and not exists (select 1 from goods_services.origin_scheme s where s.scheme_code = v_scheme) then raise exception 'Choose the agreement from the list'; end if;
  if coalesce((p ->> 'third_party_invoice')::boolean, false) and nullif(trim(p ->> 'third_party'), '') is null then raise exception 'Enter the company that wrote the invoice'; end if;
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
    valid_until = nullif(p ->> 'valid_until', '')::date, replaces_id = v_old, third_party_invoice = coalesce((p ->> 'third_party_invoice')::boolean, false), triangular_trade = coalesce((p ->> 'triangular_trade')::boolean, false), issued_afterwards = coalesce((p ->> 'issued_afterwards')::boolean, false),
    third_party = case when (p ->> 'third_party_invoice')::boolean then nullif(trim(p ->> 'third_party'), '') end, note = nullif(trim(p ->> 'note'), ''), prepared_by = auth.uid(), updated_at = now() where id = v_id;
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
        begin
          v_check := public.fn_cmp_origin_check(v_t, e.consumption_id, v_scheme, nullif(x ->> 'ex_works', '')::numeric, true, v_no);
          v_det := (v_check ->> 'determination_id')::bigint;
        exception when no_data_found then v_det := null; end;
      end if;
      insert into cst.origin_proof_line (proof_id, tenant_id, item_code, quantity, uom, consumption_id, determination_id) values (v_id, v_t, e.output_item, v_q, e.uom, e.consumption_id, v_det);
    end if;
  end loop;
  return v_id;
exception when unique_violation then raise exception 'You already have a proof with this number';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_coo_proof_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_work_tenant('ORIGIN', ops.fn_step_level(p ->> 'action'), 'COO'); act text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), ''); v_ref text := nullif(trim(p ->> 'reference'), ''); c cst.origin_proof;
begin
  perform public.fn_need_module('COO');
  select * into c from cst.origin_proof where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Proof not found'; end if;
  if not coalesce((act = 'CONFIRM' and c.status = 'DRAFT') or (act = 'VERIFY' and c.status = 'CONFIRMED') or (act = 'SUSPEND' and c.status = 'CONFIRMED') or (act = 'RESUME' and c.status = 'SUSPENDED')
      or (act = 'REVOKE' and c.status in ('DRAFT', 'CONFIRMED', 'SUSPENDED')), false) then raise exception 'This step is not possible now. Open the proof again: it may have changed.'; end if;
  if act in ('SUSPEND', 'RESUME', 'REVOKE') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'VERIFY' and v_ref is null then raise exception 'Enter the reference of the answer of the authority'; end if;
  if act = 'RESUME' and (select v.answer from cst.origin_verification v where v.proof_id = c.id and v.answer is not null order by v.answered_on desc, v.updated_at desc limit 1) = 'NOT_CONFIRMED' then
    raise exception 'The authority did not confirm this proof. Write down a new check with its answer first.'; end if;
  if act = 'CONFIRM' then
    perform cst.fn_two_people(v_t, c.prepared_by);
    if c.valid_until < public.fn_today() then raise exception 'This proof has expired'; end if;
    if 'NO' = any (cst.fn_origin_said(c.id)) then raise exception 'A question about this proof is answered with no'; end if;
    if cst.fn_origin_mark(c.id, true) then raise exception 'This agreement does not accept a mark of this certificate: an invoice of another company, a sale through a third country, or an issue after the export'; end if;
    if c.direction = 'ISSUED' and c.scheme_code is not null and not 'WHOLLY' = any (cst.fn_origin_said(c.id)) and exists (select 1 from cst.origin_proof_line l where l.proof_id = c.id and l.determination_id is null) then
      raise exception 'This agreement has no rule for these goods yet. They qualify only when a person answers that they are wholly obtained.'; end if;
    if c.direction = 'ISSUED' and c.scheme_code is not null and exists (select 1 from cst.origin_proof_line l left join goods_services.origin_determination d on d.organization_uid = core.tenant_org(v_t) and d.id = l.determination_id
        where l.proof_id = c.id and (d.qualifies is not true and not 'WHOLLY' = any (cst.fn_origin_said(c.id)) or exists (select 1 from goods_services.export_consumption r where r.organization_uid = core.tenant_org(v_t) and r.reverses_id = l.consumption_id))) then
      raise exception 'The goods do not meet the rule of this agreement'; end if;
  end if;
  update cst.origin_proof set status = case act when 'CONFIRM' then 'CONFIRMED' when 'SUSPEND' then 'SUSPENDED' when 'RESUME' then 'CONFIRMED' when 'REVOKE' then 'REVOKED' else status end,
    confirmed_by = case when act = 'CONFIRM' then auth.uid() else confirmed_by end, verified_ref = case when act = 'VERIFY' then v_ref else verified_ref end, reason = coalesce(v_note, reason), updated_at = now() where id = c.id;
  if act = 'CONFIRM' and c.replaces_id is not null then update cst.origin_proof set status = 'REPLACED', updated_at = now() where id = c.replaces_id; end if;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cmp_home(p_tenant uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare v_co text := goods_services.x_co(p_tenant, false);
begin
  perform public.fn_need_module('CST', 'COO', 'EDF');
  perform ops.fn_need_work('DUTY', 'SEE');
  return jsonb_build_object(
    'company', v_co,
    'can_edit', ops.fn_may('DUTY', 'PREPARE'),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('site_code', s.site_code, 'name_en', s.name_en, 'name_ar', s.name_ar,
               'customs_regime', s.customs_regime, 'effective_from', s.effective_from, 'effective_to', s.effective_to,
               'place', core.fn_place_of(s.loc_code, s.place_tenant, s.place_loc), 'place_name', core.fn_place_name(s.loc_code, s.place_tenant, s.place_loc),
               'lots', (select count(*) from goods_services.lot l where l.organization_uid = s.organization_uid and l.site_code = s.site_code))
             order by s.site_code) from goods_services.site s where s.organization_uid = v_co), '[]'),
    'schemes', coalesce((select jsonb_agg(jsonb_build_object('scheme_code', e.scheme_code, 'kind', e.kind, 'name_ar', e.name_ar,
               'period_months', e.period_months, 'max_extension_months', e.max_extension_months, 'refund_pct', e.refund_pct)
             order by e.scheme_code) from goods_services.entitlement_scheme e
             where e.scheme_code like substring(v_co, 1, 2) || '-%' and (e.effective_to is null or e.effective_to >= public.fn_today())), '[]'),
    'custody', coalesce((select jsonb_agg(jsonb_build_object(
               'item_code', b.item_code, 'description', i.description, 'names', goods_services.names(i.organization_uid, i.item_code, i.name_i18n), 'lot_no', b.lot_no,
               'site_code', b.site_code, 'customs_regime', b.customs_regime, 'declaration_ref', b.declaration_ref,
               'origin_country', b.origin_country, 'received_qty', b.received_qty, 'consumed_qty', b.consumed_qty,
               'export_written_off_qty', b.export_written_off_qty, 'released_qty', b.released_qty, 'balance_qty', b.balance_qty,
               'uom', i.base_uom, 'customs_release_date', b.customs_release_date, 'scheme_code', b.ta_scheme,
               'deadline', b.deadline, 'days_left', b.deadline - public.fn_today())
             order by b.deadline nulls last, b.item_code, b.lot_no)
             from goods_services.custody_balance b join goods_services.goods_services i on i.organization_uid = b.organization_uid and i.item_code = b.item_code
             where b.organization_uid = v_co), '[]'),
    'releases', coalesce((select jsonb_agg(jsonb_build_object('release_id', r.release_id, 'item_code', r.item_code, 'lot_no', r.lot_no,
               'kind', r.kind, 'reverses_id', r.reverses_id, 'reason', r.reason, 'qty', r.qty, 'released_on', r.released_on,
               'declaration_ref', r.declaration_ref, 'note', r.note,
               'reversed', exists (select 1 from goods_services.custody_release x where x.organization_uid = r.organization_uid and x.reverses_id = r.release_id))
             order by r.release_id desc) from goods_services.custody_release r where r.organization_uid = v_co), '[]'),
    'loss_rules', coalesce((select jsonb_agg(jsonb_build_object('scheme_code', t.scheme_code, 'subject', t.subject, 'treatment', t.treatment,
               'effective_from', t.effective_from, 'effective_to', t.effective_to, 'confirmed_ref', t.confirmed_ref, 'note', t.note)
             order by t.scheme_code, t.subject) from goods_services.scheme_loss_treatment t
             where t.organization_uid = v_co and (t.effective_to is null or t.effective_to >= public.fn_today())), '[]'),
    'consumptions', coalesce((select jsonb_agg(x order by (x->>'consumption_id')::bigint desc) from (
             select jsonb_build_object('consumption_id', c.consumption_id, 'kind', c.kind, 'reverses_id', c.reverses_id,
               'output_item', c.output_item, 'description', i.description, 'names', goods_services.names(i.organization_uid, i.item_code, i.name_i18n), 'output_lot', c.output_lot,
               'qty', c.qty, 'uom', c.uom, 'as_of', c.as_of, 'scheme_codes', c.scheme_codes, 'recipe_id', c.recipe_id,
               'recipe_version', c.recipe_version, 'declaration_line_id', c.declaration_line_id, 'created_at', c.created_at,
               'lines', (select count(*) from goods_services.export_consumption_line l where l.organization_uid = c.organization_uid and l.consumption_id = c.consumption_id),
               'reversed', exists (select 1 from goods_services.export_consumption z where z.organization_uid = c.organization_uid and z.reverses_id = c.consumption_id)) x
               from goods_services.export_consumption c join goods_services.goods_services i on i.organization_uid = c.organization_uid and i.item_code = c.output_item
              where c.organization_uid = v_co order by c.consumption_id desc limit 300) q), '[]'),
    'alerts', public.fn_custody_alerts(p_tenant, 60, public.fn_today()));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_export_consumption_build(p_tenant uuid, p_item text, p_qty numeric, p_choices jsonb DEFAULT '{}'::jsonb, p_as_of date DEFAULT fn_today(), p_schemes text[] DEFAULT '{}'::text[], p_batch_qty numeric DEFAULT NULL::numeric, p_declaration_line_id uuid DEFAULT NULL::uuid, p_output_lot text DEFAULT NULL::text, p_commit boolean DEFAULT false, p_lot_first jsonb DEFAULT NULL::jsonb, p_from_stock boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare v_co text := goods_services.x_co(p_tenant, false); v jsonb;
begin
  perform public.fn_need_module('CST', 'COO', 'EDF');
  perform ops.fn_need_work('DUTY', 'PREPARE');
  if p_commit then perform pg_advisory_xact_lock(hashtextextended('cst.claims ' || (select o.organization_id from core.organizations o where o.org_uid = v_co), 0)); end if; -- two exports at once never take what is kept for one order
  perform set_config('item.lot_first', coalesce(p_lot_first, '{}')::text, true);
  perform set_config('item.from_stock', case when p_from_stock then 'on' else '' end, true);
  begin
    v := goods_services.export_consumption_build(v_co, p_item, p_qty, p_choices, coalesce(p_as_of, public.fn_today()), p_schemes,
                                       p_batch_qty, p_declaration_line_id, p_output_lot, coalesce(p_commit, false));
  exception when others then
    perform set_config('item.lot_first', '', true); perform set_config('item.from_stock', '', true);
    raise;
  end;
  perform set_config('item.lot_first', '', true); perform set_config('item.from_stock', '', true);
  return v;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_export_consumption_reverse(p_tenant uuid, p_consumption_id bigint)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare v_co text := goods_services.x_co(p_tenant, false);
begin
  perform public.fn_need_module('CST', 'COO', 'EDF');
  perform ops.fn_need_work('DUTY', 'PREPARE');
  return goods_services.export_consumption_reverse(v_co, p_consumption_id);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cmp_consumption_get(p_tenant uuid, p_consumption_id bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare v_co text := goods_services.x_co(p_tenant, false);
begin
  perform public.fn_need_module('CST', 'COO', 'EDF');
  perform ops.fn_need_work('DUTY', 'SEE');
  return (select jsonb_build_object('consumption_id', c.consumption_id, 'kind', c.kind, 'reverses_id', c.reverses_id,
            'output_item', c.output_item, 'output_lot', c.output_lot, 'qty', c.qty, 'uom', c.uom, 'as_of', c.as_of,
            'scheme_codes', c.scheme_codes, 'choices', c.choices, 'recipe_id', c.recipe_id, 'recipe_version', c.recipe_version,
            'approval_id', c.approval_id, 'declaration_line_id', c.declaration_line_id,
            'lines', coalesce((select jsonb_agg(jsonb_build_object('line_no', l.line_no, 'depth', l.depth, 'path', l.path,
                      'parent', l.parent_item, 'item_code', l.input_item, 'description', i.description, 'names', goods_services.names(i.organization_uid, i.item_code, i.name_i18n),
                      'line_role', l.line_role, 'net_qty', l.net_qty, 'gross_qty', l.gross_qty, 'uom', l.uom, 'qty_kg', l.qty_kg,
                      'losses', l.losses) order by l.line_no)
                      from goods_services.export_consumption_line l join goods_services.goods_services i on i.organization_uid = l.organization_uid and i.item_code = l.input_item
                     where l.organization_uid = c.organization_uid and l.consumption_id = c.consumption_id), '[]'),
            'allocations', coalesce((select jsonb_agg(jsonb_build_object('line_no', a.line_no, 'item_code', a.input_item, 'lot_no', a.input_lot,
                      'qty', a.qty, 'customs_regime', z.customs_regime, 'origin_country', z.origin_country) order by a.line_no, a.input_lot)
                      from goods_services.export_consumption_alloc a join goods_services.lot z on z.organization_uid = a.organization_uid and z.item_code = a.input_item and z.lot_no = a.input_lot
                     where a.organization_uid = c.organization_uid and a.consumption_id = c.consumption_id), '[]'))
            from goods_services.export_consumption c where c.organization_uid = v_co and c.consumption_id = p_consumption_id);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cmp_origin_check(p_tenant uuid, p_consumption_id bigint, p_scheme text, p_ex_works numeric DEFAULT NULL::numeric, p_save boolean DEFAULT false, p_reference text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare
  v_co   text := goods_services.x_co(p_tenant, false);
  c      goods_services.export_consumption;
  v_hs   text;
  v_rul  jsonb;
  v_con  jsonb;
  v_ok   boolean;
  v_id   bigint;
begin
  perform public.fn_need_module('CST', 'COO', 'EDF');
  perform ops.fn_need_work('ORIGIN|DUTY', case when p_save then 'PREPARE' else 'SEE' end);
  select * into c from goods_services.export_consumption where organization_uid = v_co and consumption_id = p_consumption_id;
  if c.consumption_id is null then
    raise exception 'Export write-off not found' using errcode = 'P0002';
  end if;
  if c.kind <> 'BUILD' or exists (select 1 from goods_services.export_consumption r where r.organization_uid = v_co and r.reverses_id = c.consumption_id) then
    raise exception 'This export write-off was reversed; check origin on a current one' using errcode = '22023';
  end if;
  select hs_code into v_hs from goods_services.goods_services where organization_uid = v_co and item_code = c.output_item;
  perform set_config('item.origin_consumption', c.consumption_id::text, true);
  begin
    select jsonb_agg(to_jsonb(x) order by x.rule_set, x.rule_code) into v_rul
      from goods_services.origin_check(v_co, c.output_item, c.output_lot, p_scheme, c.as_of, p_ex_works, c.qty) x;
    select jsonb_agg(to_jsonb(x) order by x.group_code) into v_con
      from goods_services.origin_content(v_co, c.output_item, c.output_lot, p_scheme, c.as_of, p_ex_works, c.qty) x;
    v_ok := goods_services.origin_qualifies(v_co, c.output_item, c.output_lot, p_scheme, c.as_of, p_ex_works, c.qty);
  exception when others then
    perform set_config('item.origin_consumption', '', true);
    raise;
  end;
  perform set_config('item.origin_consumption', '', true);
  if p_save then
    insert into goods_services.origin_determination (organization_uid, item_code, lot_no, consumption_id, qty, scheme_code, as_of, ex_works,
                                           qualifies, rules, content, reference)
    values (v_co, c.output_item, c.output_lot, c.consumption_id, c.qty, p_scheme, c.as_of, p_ex_works,
            v_ok, v_rul, v_con, nullif(btrim(p_reference), ''))
    returning id into v_id;
  end if;
  return jsonb_build_object('consumption_id', c.consumption_id, 'item_code', c.output_item, 'hs_code', v_hs,
           'qty', c.qty, 'uom', c.uom, 'as_of', c.as_of, 'scheme_code', p_scheme, 'ex_works', p_ex_works,
           'qualifies', v_ok, 'rules', coalesce(v_rul, '[]'), 'content', coalesce(v_con, '[]'), 'determination_id', v_id);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cmp_origin_meta(p_tenant uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare v_co text := goods_services.x_co(p_tenant, false);
begin
  perform public.fn_need_module('CST', 'COO', 'EDF');
  perform ops.fn_need_work('ORIGIN|DUTY', 'SEE');
  return jsonb_build_object(
    'schemes', coalesce((select jsonb_agg(jsonb_build_object('scheme_code', s.scheme_code, 'name_en', s.name_en, 'name_ar', s.name_ar,
                 'value_basis', s.value_basis, 'required_regime', s.required_regime,
                 'rules', coalesce((select jsonb_agg(jsonb_build_object('rule_set', r.rule_set, 'rule_code', r.rule_code,
                             'hs_prefix', r.hs_prefix, 'group_code', r.group_code, 'measure', r.measure, 'pct', r.pct,
                             'basis', r.basis, 'provisional', r.provisional, 'source', r.source,
                             'effective_from', r.effective_from, 'effective_to', r.effective_to)
                             order by r.rule_set, r.rule_code, r.hs_prefix)
                           from goods_services.origin_rule r where r.scheme_code = s.scheme_code), '[]'))
                 order by s.scheme_code) from goods_services.origin_scheme s), '[]'),
    'results', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'consumption_id', d.consumption_id, 'item_code', d.item_code,
                 'lot_no', d.lot_no, 'qty', d.qty, 'scheme_code', d.scheme_code, 'as_of', d.as_of, 'ex_works', d.ex_works,
                 'qualifies', d.qualifies, 'reference', d.reference, 'created_at', d.created_at) order by d.id desc)
               from (select * from goods_services.origin_determination where organization_uid = v_co order by id desc limit 200) d), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_cmp_origin_item_check(p_tenant uuid, p_item text, p_qty numeric, p_scheme text DEFAULT NULL::text, p_ex_works numeric DEFAULT NULL::numeric, p_as_of date DEFAULT fn_today(), p_choices jsonb DEFAULT '{}'::jsonb, p_lot_first jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare
  v_co  text := goods_services.x_co(p_tenant, false);
  v_b   jsonb; v_cid bigint; v_hs text; v_res jsonb := '[]'; s text; v_rul jsonb; v_con jsonb; v_ok boolean;
begin
  perform public.fn_need_module('CST', 'COO', 'EDF');
  perform ops.fn_need_work('ORIGIN|DUTY', 'SEE');
  if coalesce(p_qty, 0) <= 0 then raise exception 'Quantity must be more than 0' using errcode = '22023'; end if;
  select hs_code into v_hs from goods_services.goods_services where organization_uid = v_co and item_code = p_item;
  begin
    perform set_config('item.lot_first', coalesce(p_lot_first, '{}')::text, true);
    v_b := goods_services.export_consumption_build(v_co, p_item, p_qty, p_choices, coalesce(p_as_of, public.fn_today()), '{}', null, null, null, true);
    perform set_config('item.lot_first', '', true);
    v_cid := (v_b->>'consumption_id')::bigint;
    perform set_config('item.origin_consumption', v_cid::text, true);
    for s in select scheme_code from goods_services.origin_scheme where p_scheme is null or scheme_code = p_scheme order by scheme_code loop
      begin
        select jsonb_agg(to_jsonb(x) order by x.rule_set, x.rule_code) into v_rul
          from goods_services.origin_check(v_co, p_item, null, s, coalesce(p_as_of, public.fn_today()), p_ex_works, p_qty) x;
        select jsonb_agg(to_jsonb(x) order by x.group_code) into v_con
          from goods_services.origin_content(v_co, p_item, null, s, coalesce(p_as_of, public.fn_today()), p_ex_works, p_qty) x;
        v_ok := goods_services.origin_qualifies(v_co, p_item, null, s, coalesce(p_as_of, public.fn_today()), p_ex_works, p_qty);
        v_res := v_res || jsonb_build_object('scheme_code', s, 'qualifies', v_ok, 'rules', coalesce(v_rul, '[]'), 'content', coalesce(v_con, '[]'));
      exception when others then
        v_res := v_res || jsonb_build_object('scheme_code', s, 'qualifies', null, 'error', sqlerrm);
      end;
    end loop;
    raise exception using errcode = 'P0001', message = '__byk_what_if__';
  exception when others then
    perform set_config('item.origin_consumption', '', true);
    perform set_config('item.lot_first', '', true);
    if sqlerrm <> '__byk_what_if__' then raise; end if;
  end;
  return jsonb_build_object('what_if', true, 'item_code', p_item, 'hs_code', v_hs, 'qty', p_qty, 'uom', v_b->>'uom',
           'as_of', coalesce(p_as_of, public.fn_today()), 'ex_works', p_ex_works,
           'allocations', coalesce(v_b->'allocations', '[]'), 'not_in_custody', coalesce(v_b->'not_in_custody', '[]'),
           'schemes', v_res);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_custody_alerts(p_tenant uuid, p_days integer DEFAULT 60, p_as_of date DEFAULT fn_today())
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'goods_services', 'core', 'public', 'pg_temp'
AS $function$
declare v_co text := goods_services.x_co(p_tenant, false); v_on date := coalesce(p_as_of, public.fn_today());
begin
  perform public.fn_need_module('CST', 'COO', 'EDF');
  perform ops.fn_need_work('DUTY', 'SEE');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'item_code', b.item_code, 'description', i.description, 'names', goods_services.names(i.organization_uid, i.item_code, i.name_i18n), 'lot_no', b.lot_no,
             'site_code', b.site_code, 'customs_regime', b.customs_regime, 'scheme_code', b.ta_scheme,
             'balance_qty', b.balance_qty, 'uom', i.base_uom, 'deadline', b.deadline, 'days_left', b.deadline - v_on,
             'level', case when b.deadline < v_on then 'OVERDUE' when b.deadline - v_on <= 30 then 'URGENT' else 'SOON' end)
           order by b.deadline, b.item_code, b.lot_no)
      from goods_services.custody_balance b
      join goods_services.goods_services i on i.organization_uid = b.organization_uid and i.item_code = b.item_code
     where b.organization_uid = v_co and b.balance_qty > 0 and b.deadline is not null
       and b.deadline <= v_on + greatest(coalesce(p_days, 60), 0)), '[]'::jsonb);
end $function$;

-- ---------- landed cost of goods that came with a GRN ----------

-- the shipment a lot came with: from its declaration, else from its goods receipt
create function goods_services.fn_lot_ship(p_org text, p_item text, p_lot text) returns uuid
language sql stable set search_path to '' as $function$
  select coalesce((select d.shipment_id from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id where z.organization_uid = p_org and z.item_code = p_item and z.lot_no = p_lot),
    (select e.shipment_id from goods_services.lot_entry e where e.organization_uid = p_org and e.item_code = p_item and e.lot_no = p_lot and e.kind = 'RECEIPT' and e.reverses_id is null and e.shipment_id is not null
      and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = e.id) order by e.id limit 1))
$function$;

-- where a consignment came in and how: from its declarations, and from the shipments that came without one
create function cst.fn_way_of(p_declarations uuid[], p_shipments uuid[] default '{}') returns jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with d as (
    select s.id as shipment_id, s.mot_code, coalesce(d.discharge_place, nullif(upper(trim(s.port_of_discharge)), '')) as port
    from cst.declaration d left join public.shipments s on s.id = d.shipment_id where d.id = any (p_declarations)
    union all select s.id, s.mot_code, nullif(upper(trim(s.port_of_discharge)), '') from public.shipments s where s.id = any (p_shipments)),
  mots as (
    select ops.fn_mot(l.mode) as mot from d join ops.leg l on l.shipment_id = d.shipment_id
    union select ops.fn_mot(d.mot_code) from d where not exists (select 1 from ops.leg l where l.shipment_id = d.shipment_id and ops.fn_mot(l.mode) is not null))
  select jsonb_build_object(
    'mots', coalesce((select jsonb_agg(m.mot order by m.mot) from mots m where m.mot is not null), '[]'),
    'categories', coalesce((select jsonb_agg(x.c order by x.c) from (select distinct ops.fn_category_of(d.mot_code,
      (select l.mode from ops.leg l where l.shipment_id = d.shipment_id order by l.seq limit 1), false) as c from d where d.shipment_id is not null) x where x.c is not null), '[]'),
    'ports', coalesce((select jsonb_agg(jsonb_build_object('code', p.port, 'name', (select u.unl_name from md.unl u where u.unl_code = p.port)) order by p.port)
      from (select distinct d.port from d where d.port is not null) p), '[]'))
$function$;

CREATE OR REPLACE FUNCTION public.fn_lcm_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('LCM');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('COST', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object('on', public.fn_module_on(v_t, 'LCM'), 'currency', cst.fn_base_currency(v_co), 'categories', ops.fn_categories(),
    'types', coalesce((select jsonb_agg(jsonb_build_object('charge_code', t.charge_code, 'name', coalesce(t.name_en, t.name_ar), 'basis', t.basis, 'treatment', t.treatment, 'volumetric', t.volumetric_kg_per_m3, 'mix', t.mix, 'effective_from', t.effective_from, 'effective_to', t.effective_to, 'service', t.service_code, 'service_name', (select g.description from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = t.service_code),
        'used', exists (select 1 from goods_services.landed_charge c where c.organization_uid = v_co and c.charge_code = t.charge_code)) order by t.charge_code, t.effective_from)
      from goods_services.charge_type t where t.organization_uid = v_co and t.behaviour = 'APPORTIONED'), '[]'),
    'services', coalesce((select jsonb_agg(jsonb_build_object('code', g.item_code, 'name', g.description) order by g.item_code)
      from goods_services.goods_services g where g.organization_uid = v_co and g.is_service and g.status <> 'OBSOLETE'), '[]'),
    'consignments', coalesce((select jsonb_agg(to_jsonb(c) - 'declarations' - 'ships' || cst.fn_way_of(c.declarations, c.ships) order by c.received_on desc, c.consignment)
      from (select z.consignment_ref as consignment, max(z.received_on) as received_on, count(*) as lots, round(sum(z.invoice_value * z.fx_rate), 2) as goods, bool_or(z.invoice_value is null) as no_value, array_agg(distinct dl.declaration_id) as declarations, array_agg(distinct goods_services.fn_lot_ship(z.organization_uid, z.item_code, z.lot_no)) filter (where z.declaration_line_id is null) as ships,
          (select count(*) from goods_services.landed_charge h where h.organization_uid = v_co and h.consignment_ref = z.consignment_ref and h.reverses_id is null
            and not exists (select 1 from goods_services.landed_charge b where b.organization_uid = v_co and b.reverses_id = h.id)) as charges
        from goods_services.lot z left join cst.declaration_line dl on dl.id = z.declaration_line_id where z.organization_uid = v_co and z.consignment_ref is not null and z.lot_source <> 'PRODUCTION' group by z.consignment_ref order by max(z.received_on) desc limit 200) c), '[]'),
    'contracts', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', concat_ws(' ', c.party_name, c.contract_no), 'currency', c.currency, 'valid_to', c.valid_to) order by c.party_name, c.valid_from desc) from ops.contract c where c.tenant_id = v_t or c.tenant_id is null), '[]'),
    'prices', coalesce((select jsonb_agg(to_jsonb(x) - 'tenant_id' - 'updated_at' || jsonb_build_object('used', cst.fn_price_used(v_t, x.id), 'contract', concat_ws(' ', c.party_name, c.contract_no), 'currency', case when x.basis <> 'VALUE_PCT' then c.currency end) order by x.charge_code, c.party_name, c.contract_no, x.basis, x.feet, x.port_code, x.valid_from nulls first, x.id) from ops.contract_price x join ops.contract c on c.id = x.contract_id where x.tenant_id = v_t), '[]'),
    'sizes', (select jsonb_agg(jsonb_build_object('mot', f.mot_code, 'code', f.code, 'basis', f.basis) order by f.mot_code, f.place) from ops.freight_type f where f.basis <> 'TRUCK'),
    'shipments', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'reference', s.reference, 'units', s.units) order by s.created_at desc)
      from (select x.id, x.reference, x.created_at, (select count(*) from ops.consignment_unit u where u.shipment_id = x.id and u.unit_type = 'CONTAINER') as units
        from public.shipments x join public.modules m on m.id = x.module_id and m.direction::text = 'INBOUND' and m.scope::text <> 'LOCAL' where x.tenant_id = v_t order by x.created_at desc limit 200) s), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_lcm_file(p_consignment text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('LCM');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('COST', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  if not exists (select 1 from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref = p_consignment) then raise exception 'Consignment not found'; end if;
  return jsonb_build_object('consignment', p_consignment, 'currency', cst.fn_base_currency(v_co),
    'lots', (select jsonb_agg(cst.fn_lot_cost(v_co, z.item_code, z.lot_no) || jsonb_build_object('packing', (select jsonb_build_object('packages', k.packages, 'pallets', k.pallets, 'order_ref', k.order_ref) from goods_services.lot_packing k where k.organization_uid = v_co and k.item_code = z.item_code and k.lot_no = z.lot_no),
      'containers', coalesce((select jsonb_agg(jsonb_build_object('container_no', b.container_no, 'feet', b.feet, 'qty', b.qty) order by b.container_no) from goods_services.lot_container b where b.organization_uid = v_co and b.item_code = z.item_code and b.lot_no = z.lot_no), '[]')) order by z.lot_no, z.item_code) from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref = p_consignment),
    -- goods that came after the last calculation carry no share of the charges yet
    'recalculate', exists (select 1 from goods_services.landed_charge h where h.organization_uid = v_co and h.consignment_ref = p_consignment and exists (select 1 from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref = p_consignment
      and not exists (select 1 from goods_services.landed_allocation a join goods_services.landed_run r on r.organization_uid = a.organization_uid and r.run_id = a.run_id where a.organization_uid = v_co and a.item_code = z.item_code and a.lot_no = z.lot_no))),
    'charges', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'charge_code', h.charge_code, 'stage', h.stage, 'amount', h.amount, 'currency', h.currency, 'fx_rate', h.fx_rate, 'charge_date', h.charge_date, 'invoice_ref', h.invoice_ref, 'lot_no', h.lot_no, 'item_code', h.item_code, 'note', h.note,
        'source', split_part(h.source, ':', 1), 'also', (select count(*) from goods_services.landed_charge g where g.organization_uid = v_co and g.invoice_group = h.invoice_group and g.id <> h.id), 'reversed', b.id is not null, 'reason', b.note) order by h.id desc) from goods_services.landed_charge h left join goods_services.landed_charge b on b.organization_uid = h.organization_uid and b.reverses_id = h.id
      where h.organization_uid = v_co and h.consignment_ref = p_consignment and h.reverses_id is null), '[]'),
    'offers', coalesce((select jsonb_agg(to_jsonb(f) order by f.charge_code, f.contract) from cst.fn_price_offers(v_t, p_consignment) f), '[]'),
    'parts', coalesce((select jsonb_agg(jsonb_build_object('of', q.kind, 'id', q.id, 'no', q.no) order by q.kind, q.no) from (select distinct 'DECLARATION' as kind, d.id, coalesce(d.declaration_no, d.decl_type) as no from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id where z.organization_uid = v_co and z.consignment_ref = p_consignment
        union select 'INVOICE', i.id, i.invoice_no from goods_services.lot z join cst.declaration_line_invoice x on x.declaration_line_id = z.declaration_line_id join ops.commercial_invoice_line y on y.id = x.invoice_line_id join ops.commercial_invoice i on i.id = y.invoice_id where z.organization_uid = v_co and z.consignment_ref = p_consignment) q), '[]'),
    'shipments', coalesce((select jsonb_agg(distinct q.id) from (select goods_services.fn_lot_ship(z.organization_uid, z.item_code, z.lot_no) as id from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref = p_consignment) q where q.id is not null), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_price_offers(p_tenant uuid, p_ref text)
 RETURNS TABLE(price_id uuid, charge_code text, contract text, basis text, price numeric, units numeric, amount numeric, currency text, running boolean, booked numeric, booked_stage text, charge_id bigint, tax_pct numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  with o as (select core.tenant_org(p_tenant) as org),
  g as (select min(z.received_on) as day, sum(z.invoice_value * z.fx_rate) as val, count(*) filter (where z.invoice_value is null) as no_val from goods_services.lot z, o where z.organization_uid = o.org and z.consignment_ref = p_ref),
  s as (select distinct q.id from (select goods_services.fn_lot_ship(z.organization_uid, z.item_code, z.lot_no) as id from goods_services.lot z, o where z.organization_uid = o.org and z.consignment_ref = p_ref) q where q.id is not null),
  packed as (select c.container_no as no, max(c.feet) as feet from goods_services.lot_container c join goods_services.lot z on z.organization_uid = c.organization_uid and z.item_code = c.item_code and z.lot_no = c.lot_no, o where z.organization_uid = o.org and z.consignment_ref = p_ref group by c.container_no),
  named as (select u.container_no as no, goods_services.fn_feet(u.size_type) as feet, f.arrived_on, u.left_on from s cross join lateral ops.fn_unit_days(s.id) f join ops.consignment_unit u on u.id = f.unit_id),
  -- the containers the goods were packed in, else the ones of the shipment
  box as (select k.no, k.feet, n.arrived_on, n.left_on from packed k left join named n on n.no = k.no union all select n.no, n.feet, n.arrived_on, n.left_on from named n where not exists (select 1 from packed)),
  m as (select x.b as basis, case when count(w.w) = count(*) then sum(w.w) end as n from (values ('KG', 'GROSS_WEIGHT'), ('M3', 'VOLUME')) x (b, how), o cross join lateral goods_services.fn_measure(o.org, array[p_ref], x.how) w group by x.b)
  select p.id, p.charge_code, concat_ws(' ', c.party_name, c.contract_no), p.basis, p.price, q.n, case when q.n = 0 then 0 else round(greatest(ops.fn_stepped(q.n, p.price, p.step_way, p.steps), p.minimum), 2) end, case when p.basis = 'VALUE_PCT' then cst.fn_base_currency(o.org) else c.currency end,
    p.basis = 'CONTAINER_DAY' and exists (select 1 from box b where b.left_on is null), b.amount, b.stage, b.id, p.tax_pct
  from o cross join g join ops.contract_price p on p.tenant_id = p_tenant join ops.contract c on c.id = p.contract_id and g.day >= c.valid_from and (c.valid_to is null or g.day <= c.valid_to)
    and (p.valid_from is null or g.day >= p.valid_from) and (p.valid_to is null or g.day <= p.valid_to)
  cross join lateral (select case p.basis when 'CONSIGNMENT' then 1 when 'VALUE_PCT' then case when g.no_val = 0 then g.val / 100 end when 'TRUCK' then null when 'KG' then (select m.n from m where m.basis = 'KG') when 'M3' then (select m.n from m where m.basis = 'M3')
    when 'TEU' then (select case when count(b.feet) = count(*) then sum(case b.feet when 20 then 1 else 2 end) end from box b)
    when 'CONTAINER' then (select case when count(*) > 0 and (p.feet is null or count(b.feet) = count(*)) then count(*) filter (where p.feet is null or b.feet = p.feet) end from box b)
    else (select case when count(*) > 0 and count(b.arrived_on) = count(*) and (p.feet is null or count(b.feet) = count(*)) then coalesce(sum(greatest(coalesce(b.left_on, current_date) - b.arrived_on - p.free_days, 0)) filter (where p.feet is null or b.feet = p.feet), 0) end from box b) end as n) q
  left join lateral (select h.amount, h.stage, h.id from goods_services.landed_charge h where h.organization_uid = o.org and h.consignment_ref = p_ref and h.source = 'PRICE:' || p.id and h.reverses_id is null
    and not exists (select 1 from goods_services.landed_charge r where r.organization_uid = h.organization_uid and r.reverses_id = h.id) order by h.id desc limit 1) b on true
  where (p.mot_codes is null or exists (select 1 from s join public.shipments x on x.id = s.id where x.mot_code = any (p.mot_codes)))
    and (p.country_code is null or exists (select 1 from s where ops.fn_request_country(s.id) = p.country_code))
    and (p.product_code is null or exists (select 1 from goods_services.lot z where z.organization_uid = o.org and z.consignment_ref = p_ref and z.item_code = p.product_code))
    and (p.freight_code is null or p.basis = 'TRUCK' or q.n is null or ops.fn_in_step(p.freight_code, p.mot_codes, q.n))
    and (p.port_code is null or exists (select 1 from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
    left join public.shipments t on t.id = d.shipment_id where z.organization_uid = o.org and z.consignment_ref = p_ref
      and p.port_code = case p.port_role when 'POF' then d.customs_office when 'POL' then coalesce(d.loading_place, t.port_of_loading) else coalesce(d.discharge_place, t.port_of_discharge) end)
      or exists (select 1 from s join public.shipments t on t.id = s.id where p.port_code = case p.port_role when 'POF' then null when 'POL' then t.port_of_loading else t.port_of_discharge end
        and not exists (select 1 from cst.declaration d where d.shipment_id = t.id and d.direction = 'IMPORT' and d.status <> 'CANCELLED')))
$function$;

CREATE OR REPLACE FUNCTION public.fn_lcm_report(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('LCM');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('COST', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_to < p_from then raise exception 'Choose the first and the last day'; end if;
  v_co := core.tenant_org(v_t);
  if (select count(*) from goods_services.lot z where z.organization_uid = v_co and z.consignment_ref is not null and z.lot_source <> 'PRODUCTION' and z.received_on between p_from and p_to) > 2000 then raise exception 'More than 2,000 lots were received in this time. Choose fewer days.'; end if;
  return (with z as materialized (
      select l.item_code, l.lot_no, l.consignment_ref, l.received_on, l.origin_country, l.site_code, l.partner_uid, l.declaration_line_id, cst.fn_lot_cost(v_co, l.item_code, l.lot_no) as c
      from goods_services.lot l where l.organization_uid = v_co and l.consignment_ref is not null and l.lot_source <> 'PRODUCTION' and l.received_on between p_from and p_to),
    r as (select array_agg(distinct z.consignment_ref) as refs from z),
    m as (select w.item_code, w.lot_no, max(w.w) filter (where x.b = 'GROSS_WEIGHT') as kg, max(w.w) filter (where x.b = 'VOLUME') as m3, max(w.w) filter (where x.b = 'CONTAINER') as boxes, max(w.w) filter (where x.b = 'TEU') as teu
      from r, unnest(array['GROSS_WEIGHT', 'VOLUME', 'CONTAINER', 'TEU']) x (b) cross join lateral goods_services.fn_measure(v_co, r.refs, x.b) w group by w.item_code, w.lot_no),
    y as (select z.consignment_ref as consignment, z.item_code, z.lot_no, z.received_on, z.origin_country as origin, coalesce(t.name_en, t.name_ar) as destination, s.reference as shipment, s.incoterm::text as incoterm, coalesce(o.legal_name_en, o.trade_name_en, o.legal_name_ar) as supplier,
        m.kg, m.m3, m.boxes, m.teu, (z.c ->> 'goods')::numeric as goods, (z.c ->> 'total')::numeric as total, (z.c -> 'duty' ->> 'amount')::numeric as duty, z.c -> 'duty' ->> 'state' as duty_state, k.cost, k.budget, k.estimate, k.actual, k.accrued, k.kinds
      from z join m on m.item_code = z.item_code and m.lot_no = z.lot_no left join goods_services.site t on t.organization_uid = v_co and t.site_code = z.site_code
      left join cst.declaration_line l on l.id = z.declaration_line_id left join cst.declaration d on d.id = l.declaration_id left join public.shipments s on s.id = coalesce(d.shipment_id, goods_services.fn_lot_ship(v_co, z.item_code, z.lot_no)) left join cst.acid a on a.id = d.acid_id
      left join core.organizations o on o.org_uid::text = coalesce(z.partner_uid::text, a.exporter_org_uid::text)
      -- the logistics cost: costs of the goods and of the period, without taxes that come back and what is already in the value
      cross join lateral (select coalesce(sum((e ->> 'amount')::numeric), 0) as cost, sum((e ->> 'budget')::numeric) as budget, sum((e ->> 'estimate')::numeric) as estimate, sum((e ->> 'actual')::numeric) as actual,
          sum((e ->> 'amount')::numeric) filter (where e ->> 'stage' = 'ACCRUED') as accrued, count(*) as kinds from jsonb_array_elements(z.c -> 'charges') e where e ->> 'treatment' in ('STOCK', 'EXPENSE')) k)
    select jsonb_build_object('from', p_from, 'to', p_to, 'currency', cst.fn_base_currency(v_co), 'lots', coalesce(jsonb_agg(to_jsonb(y) order by y.received_on, y.consignment, y.lot_no, y.item_code), '[]')) from y);
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_lot_cost(p_org text, p_item text, p_lot text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select jsonb_build_object('item_code', z.item_code, 'lot_no', z.lot_no, 'quantity', z.qty, 'uom', g.base_uom, 'received_on', z.received_on, 'origin_country', z.origin_country,
    'net_kg', z.qty * g.net_weight_kg, 'goods', v.goods, 'charges', c.list, 'stock_charges', c.stock, 'expenses', c.expense,
    'duty', case when z.declaration_line_id is not null then jsonb_build_object('state', y.state, 'amount', y.amount, 'refunded', y.refunded, 'refund_due', y.refund_due, 'currency', y.currency) end,
    'missing', to_jsonb(m.list), 'final', cardinality(m.list) = 0,
    'total', w.total, 'per_unit', round(w.total / z.qty, 6))
  from goods_services.lot z join goods_services.goods_services g on g.organization_uid = z.organization_uid and g.item_code = z.item_code
  cross join lateral (select round(z.invoice_value * z.fx_rate, 2) as goods) v
  cross join lateral (select coalesce(jsonb_agg(to_jsonb(x) - 'stock' - 'expense' order by x.charge_code), '[]') as list, coalesce(sum(x.stock), 0) as stock,
      coalesce(sum(x.expense), 0) as expense, coalesce(bool_and(x.actual is not null), true) as all_actual, coalesce(bool_or(x.treatment is null), false) as untreated
    from (select a.charge_code, a.estimate, a.actual, a.current_amount as amount, a.variance, a.stage_used as stage,
        (select s.amount from goods_services.fn_lot_stages(p_org, p_item, p_lot) s where s.charge_code = a.charge_code and s.stage = 'BUDGET') as budget,
        k.treatment, k.stock, k.expense
      from goods_services.lot_landed(p_org, p_item, p_lot) a
      -- a kind whose treatment changed can have parts of both: each part counts as on its own day
      cross join lateral (select (array_agg(p.treatment order by abs(p.amount) desc))[1] as treatment, sum(p.amount) filter (where p.treatment = 'STOCK') as stock, sum(p.amount) filter (where p.treatment = 'EXPENSE') as expense
        from goods_services.fn_lot_parts(p_org, p_item, p_lot) p where p.charge_code = a.charge_code and p.stage = a.stage_used) k
      -- the duty of a declaration is read from the declaration alone
      where z.declaration_line_id is null or not exists (select 1 from goods_services.charge_type t where t.organization_uid = p_org and t.charge_code = a.charge_code and t.behaviour = 'SPECIFIC')) x) c
  left join lateral cst.fn_lot_duty(p_org, p_item, p_lot) y on true
  cross join lateral (select v.goods + c.stock + case when z.declaration_line_id is null or y.state = 'SUSPENDED' then 0 when y.currency = cst.fn_base_currency(p_org) then y.amount - y.refunded end as total) w
  -- what still has to be known before the cost is final
  cross join lateral (select array_remove(array[
      case when v.goods is null then 'VALUE' end,
      -- without Customs nobody declares in the app: the duty is entered as a cost
      case when z.declaration_line_id is null then case when public.fn_org_module_on(core.tenant_of(z.organization_uid), 'CST') then 'DECLARATION' end when coalesce(y.state, 'UNKNOWN') = 'UNKNOWN' then 'DUTY' when y.state = 'ESTIMATE' then 'DUTY_ESTIMATE'
        when y.state = 'PAID' and y.currency is distinct from cst.fn_base_currency(p_org) then 'CURRENCY' end,
      case when not c.all_actual then 'COST_ESTIMATE' end,
      case when c.untreated then 'TREATMENT' end], null) as list) m
  where z.organization_uid = p_org and z.item_code = p_item and z.lot_no = p_lot
$function$;

-- ---------- the import approval of the industrial authority is used up by goods that came with a GRN ----------

CREATE OR REPLACE FUNCTION public.fn_ida_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('IDA');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('INDUSTRY', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object('organization', v_t, 'on', public.fn_module_on(v_t, 'IDA'),
    'licences', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'created_at' - 'updated_at' || jsonb_build_object('prepared_by', cst.fn_name_of(l.prepared_by), 'approved_by', cst.fn_name_of(l.approved_by), 'papers', cst.fn_papers(l.id)) order by l.status not in ('DRAFT', 'ACTIVE', 'SUSPENDED'), l.kind, l.licence_no, l.version desc) from cst.ida_licence l where l.tenant_id = v_t), '[]'),
    'events', coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'created_at' - 'created_by' || jsonb_build_object('by', cst.fn_name_of(e.created_by)) order by e.happened_on desc, e.id desc) from (select * from cst.ida_event x where x.tenant_id = v_t order by x.happened_on desc, x.id desc limit 500) e), '[]'),
    'products', coalesce((select jsonb_agg(to_jsonb(q) - 'tenant_id' - 'created_at' - 'updated_at' - 'updated_by' || jsonb_build_object('goods', coalesce((select jsonb_agg(jsonb_build_object('item_code', g.item_code, 'units', g.units) order by g.item_code) from cst.ida_product_code g where g.product_id = q.id), '[]')) order by q.product_no) from cst.ida_product q where q.tenant_id = v_t), '[]'),
    'lines', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'created_at' - 'updated_at' - 'updated_by' order by l.line_no) from cst.ida_line l where l.tenant_id = v_t), '[]'),
    'needs', coalesce((select jsonb_agg(to_jsonb(n) - 'tenant_id' - 'created_at' - 'updated_at' || jsonb_build_object('prepared_by', cst.fn_name_of(n.prepared_by), 'approved_by', cst.fn_name_of(n.approved_by), 'papers', cst.fn_papers(n.id),
        'lines', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'need_id' || jsonb_build_object('description', g.description) || case when n.layer = 'APPROVED' then (select to_jsonb(f) from cst.fn_ida_free(l.id) f) || jsonb_build_object('takes', coalesce((
              select jsonb_agg(to_jsonb(k) - 'tenant_id' - 'line_id' - 'created_at' - 'updated_at' || jsonb_build_object('declaration_no', (select d.declaration_no from cst.declaration_line x join cst.declaration d on d.id = x.declaration_id where x.id = k.declaration_line_id),
                'moves', (select jsonb_agg(to_jsonb(m) - 'tenant_id' - 'take_id' - 'created_at' - 'created_by' || jsonb_build_object('by', cst.fn_name_of(m.created_by)) order by m.id desc) from cst.ida_take_move m where m.take_id = k.id)) order by k.created_at desc) from cst.ida_take k where k.line_id = l.id), '[]')) else '{}' end order by l.line_no)
          from cst.ida_need_line l left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = l.item_code where l.need_id = n.id), '[]')) order by n.created_at desc) from (select * from cst.ida_need x where x.tenant_id = v_t order by x.created_at desc limit 300) n), '[]'),
    'contents', coalesce((select jsonb_agg(to_jsonb(c) - 'tenant_id' - 'created_at' - 'updated_at' || jsonb_build_object('prepared_by', cst.fn_name_of(c.prepared_by), 'approved_by', cst.fn_name_of(c.approved_by), 'papers', cst.fn_papers(c.id), 'description', g.description,
        'product_no', (select q.product_no from cst.ida_product q where q.id = c.product_id), 'recipe', (select 'v' || r.version from goods_services.recipe r where r.recipe_id = c.recipe_id), 'norm', (select x.norm_no || ' v' || x.version from cst.norm x where x.id = c.norm_id),
        'lines', coalesce((select jsonb_agg(to_jsonb(l) - 'tenant_id' - 'content_id' - 'id' order by l.line_no) from cst.ida_content_line l where l.content_id = c.id), '[]')) order by c.item_code, c.created_at desc)
      from (select * from cst.ida_content x where x.tenant_id = v_t order by x.created_at desc limit 500) c left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = c.item_code), '[]'),
    'sites', coalesce((select jsonb_agg(jsonb_build_object('code', x.site_code, 'name', coalesce(x.name_en, x.name_ar)) order by x.site_code) from goods_services.site x where x.organization_uid = v_co), '[]'),
    'imports', coalesce((select jsonb_agg(jsonb_build_object('id', z.id, 'item_code', z.item_code, 'qty', z.quantity, 'uom', z.uom, 'no', z.declaration_no, 'line', z.line_no, 'status', z.status) order by z.created_at desc) from (select x.id, x.item_code, x.quantity, x.uom, x.line_no, d.declaration_no, d.status, d.created_at
      from cst.declaration_line x join cst.declaration d on d.id = x.declaration_id where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('CANCELLED', 'REJECTED') and x.item_code in (select l.item_code from cst.ida_need_line l join cst.ida_need n on n.id = l.need_id where l.tenant_id = v_t and n.layer = 'APPROVED') order by d.created_at desc limit 500) z), '[]')
      -- without Customs: the imported goods that came into stock with a GRN
      || coalesce((select jsonb_agg(jsonb_build_object('id', 'LOT:' || q.lot_no, 'item_code', q.item_code, 'qty', q.qty, 'uom', q.uom, 'no', q.paper, 'lot', q.lot_no, 'line', null, 'status', 'RELEASED') order by q.on_day desc, q.lot_no) from cst.fn_ida_lots(v_t) q), '[]'),
    'customs', public.fn_org_module_on(v_t, 'CST'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_ida_take_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; k cst.ida_take; act text := p ->> 'action'; v_to text; v_q numeric; v_note text := nullif(trim(p ->> 'note'), ''); v_ref text := nullif(trim(p ->> 'reference'), ''); v_day date := cst.fn_day(p ->> 'day'); v_dl uuid := case when p ->> 'declaration_line_id' not like 'LOT:%' then nullif(p ->> 'declaration_line_id', '')::uuid end; v_lot text := case when p ->> 'declaration_line_id' like 'LOT:%' then substr(p ->> 'declaration_line_id', 5) end; d record; l cst.ida_need_line; v_value numeric; v_new uuid; v_icd text;
begin
  perform public.fn_need_module('IDA');
  v_t := cst.fn_work_tenant('INDUSTRY', 'PREPARE', 'IDA');
  select * into k from cst.ida_take where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if k.id is null then raise exception 'Quantity not found'; end if;
  v_to := case when act = 'SHIP' and k.stage = 'RESERVED' then 'SHIPPED' when act = 'DECLARE' and k.stage in ('RESERVED', 'SHIPPED') then 'DECLARED' when act = 'USE' and k.stage = 'DECLARED' then 'USED'
    when act = 'BACK' then case k.stage when 'USED' then 'DECLARED' when 'DECLARED' then 'SHIPPED' when 'SHIPPED' then 'RESERVED' end when act = 'RELEASE' and k.stage in ('RESERVED', 'SHIPPED', 'DECLARED') then 'RELEASED' end;
  if v_to is null then raise exception 'This step is not possible now. Open the approval again: it may have changed.'; end if;
  if act in ('BACK', 'RELEASE') and v_note is null then raise exception 'Enter the reason'; end if;
  v_q := coalesce(nullif(p ->> 'qty', '')::numeric, k.qty);
  if v_q <= 0 or v_q > k.qty or act = 'BACK' and v_q <> k.qty then raise exception 'Enter a quantity up to %', trim_scale(k.qty); end if;
  select * into l from cst.ida_need_line where id = k.line_id;
  v_dl := case v_to when 'DECLARED' then coalesce(k.declaration_line_id, v_dl) when 'USED' then k.declaration_line_id end;
  v_lot := case when v_dl is null then case v_to when 'DECLARED' then coalesce(k.lot_no, v_lot) when 'USED' then k.lot_no end end;
  if v_lot is not null then
    -- goods that came in without a declaration in the app: the lot and its GRN
    select q.* into d from cst.fn_ida_lots(v_t) q where q.item_code = l.item_code and q.lot_no = v_lot;
    if d.lot_no is null then raise exception 'Choose a lot of % that came in with an import', l.item_code; end if;
    perform 1 from goods_services.lot z where z.organization_uid = core.tenant_org(v_t) and z.item_code = l.item_code and z.lot_no = v_lot for update;
    v_icd := concat_ws(' · ', d.paper, v_lot);
    if v_q + (select coalesce(sum(o.qty), 0) from cst.ida_take o join cst.ida_need_line y on y.id = o.line_id where o.tenant_id = v_t and o.lot_no = v_lot and y.item_code = l.item_code and o.stage in ('DECLARED', 'USED') and o.id <> k.id)
        > round(goods_services.convert_qty(core.tenant_org(v_t), l.item_code, d.qty, d.uom, l.uom), 6) then
      raise exception 'More than lot % holds. An imported quantity uses an approval only once.', v_lot using errcode = '23514'; end if;
  elsif v_to in ('DECLARED', 'USED') then
    select x.item_code, x.quantity, x.uom, h.status, h.direction, h.declaration_no into d from cst.declaration_line x join cst.declaration h on h.id = x.declaration_id where x.id = v_dl and h.tenant_id = v_t for update of x;
    if d.item_code is null or d.direction <> 'IMPORT' or d.item_code <> l.item_code or d.status in ('CANCELLED', 'REJECTED') then raise exception 'Choose a line of an import declaration with %', l.item_code; end if;
    if v_to = 'USED' and act = 'USE' and d.status <> 'RELEASED' then raise exception 'Customs has not released declaration % yet', coalesce(d.declaration_no, '—'); end if;
    v_icd := d.declaration_no;
    -- one imported quantity uses an approval once
    if v_q + (select coalesce(sum(o.qty), 0) from cst.ida_take o where o.declaration_line_id = v_dl and o.stage in ('DECLARED', 'USED') and o.id <> k.id)
        > round(goods_services.convert_qty(core.tenant_org(v_t), l.item_code, coalesce(d.quantity, 0), coalesce(d.uom, l.uom), l.uom), 6) then
      raise exception 'More than this line of declaration % holds. An imported quantity uses an approval only once.', coalesce(d.declaration_no, '—') using errcode = '23514'; end if;
  end if;
  v_value := round(k.value * v_q / k.qty, 2);
  if v_q < k.qty then
    -- the rest stays where it was, as a quantity of its own
    insert into cst.ida_take (tenant_id, line_id, stage, qty, value, reference, declaration_line_id, lot_no) values (v_t, k.line_id, k.stage, k.qty - v_q, k.value - v_value, k.reference, k.declaration_line_id, k.lot_no) returning id into v_new;
    insert into cst.ida_take_move (tenant_id, take_id, from_stage, to_stage, qty, happened_on, reference, note) values (v_t, v_new, k.stage, k.stage, k.qty - v_q, v_day, k.reference, 'The rest of a quantity that was split');
  end if;
  update cst.ida_take set stage = v_to, qty = v_q, value = v_value, declaration_line_id = v_dl, lot_no = v_lot, updated_at = now() where id = k.id;
  insert into cst.ida_take_move (tenant_id, take_id, from_stage, to_stage, qty, happened_on, reference, note) values (v_t, k.id, k.stage, v_to, v_q, v_day, coalesce(v_ref, v_icd), v_note);
end $function$;

-- ---------- the customs declaration of an export, typed by Logistics ----------

CREATE OR REPLACE FUNCTION cst.trg_permit_first()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.typed then return new; end if; -- typed by Logistics without Customs (docs/adr/0127)
  if new.shipment_id is not null and exists (select 1 from cst.customs_file f where f.shipment_id = new.shipment_id and (cst.fn_is_zone(f.from_place) or cst.fn_is_zone(f.to_place)))
    and not exists (select 1 from cst.customs_file f join cst.zone_permit p on p.file_id = f.id where f.shipment_id = new.shipment_id and (p.valid_until is null or p.valid_until >= coalesce((new.lodged_at at time zone 'Africa/Cairo')::date, public.fn_today()))) then
    raise exception 'The zone authority gives its permit first. Enter it in the customs file of this shipment, then the declaration can go on.';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION cst.trg_checked_first()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_kinds jsonb;
begin
  if new.typed then return new; end if; -- typed by Logistics without Customs (docs/adr/0127)
  if new.shipment_id is null or new.status in ('DRAFT', 'CANCELLED') or (tg_op = 'UPDATE' and old.status not in ('DRAFT', 'CANCELLED')) then return new; end if;
  v_kinds := cst.fn_checks_of(new.shipment_id);
  if exists (select 1 from jsonb_array_elements(v_kinds) c where c ->> 'state' = 'BACK') then raise exception 'Customs sent data of this shipment back. It has to be corrected or confirmed before the declaration goes on.'; end if;
  if ops.fn_customs_only(new.tenant_id) and exists (select 1 from jsonb_array_elements(v_kinds) c where c ->> 'kind' in ('ACID', 'UCRD') and c ->> 'state' <> 'OK') then raise exception 'Confirm the ACID or UCRD number in the customs file of this shipment first. Then the declaration can go on.'; end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION cst.trg_places_before()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_missing text[]; v_open boolean := new.status in ('DRAFT', 'CANCELLED'); v_day date := coalesce(new.lodged_at, now())::date; u md.unl; z record;
begin
  if new.typed then return new; end if; -- typed by Logistics without Customs (docs/adr/0127)
  if tg_op = 'UPDATE' and old.customs_office is distinct from new.customs_office and old.filing_confirmed_at is not distinct from new.filing_confirmed_at then
    new.filing_confirmed_at := null; new.filing_confirmed_by := null;
  end if;
  if new.customs_office is not null and (tg_op = 'INSERT' or new.customs_office is distinct from old.customs_office or new.status <> old.status) then
    select * into u from md.unl x where x.unl_code = new.customs_office;
    if u.customs_office is false or (case new.direction when 'IMPORT' then u.import_filing else u.export_filing end) is false then
      raise exception 'No declaration of this kind can be filed at %', new.customs_office using errcode = '23514';
    end if;
    if not v_open and (u.valid_to < v_day or u.valid_from > v_day) then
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

CREATE OR REPLACE FUNCTION cst.trg_declared_right()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if new.typed then return new; end if; -- typed by Logistics without Customs (docs/adr/0127)
  if new.shipment_id is not null and (tg_op = 'INSERT' or new.shipment_id is distinct from old.shipment_id) then
    if (select s.is_request from public.shipments s where s.id = new.shipment_id) then raise exception 'This is still a shipping request. Its declaration starts when it has become a shipment.' using errcode = 'BKORD'; end if;
    if cst.fn_sources_needed(new.tenant_id) and exists (select 1 from ops.fn_order_holds(new.shipment_id) h where h.code in ('APPROVAL_NONE', 'APPROVAL_WAITING', 'APPROVAL_REFUSED', 'APPROVAL_WITHDRAWN', 'ORDER_CANCELLED'))
      -- what left under a valid approval is still declared, and never more than that (cst.trg_line_sourced)
      and not exists (select 1 from ops.shipment_line x cross join lateral ops.fn_line_steps(x.id) q where x.shipment_id = public.fn_ship_root(new.shipment_id) and q.dispatched > 0) then
      raise exception 'The order of this shipment is not approved: %', ops.fn_hold_said(new.shipment_id) using errcode = 'BKORD'; end if;
  end if;
  if new.filed_by = 'MANUAL' and new.status not in ('DRAFT', 'CANCELLED') and (tg_op = 'INSERT' or old.status in ('DRAFT', 'CANCELLED') or old.filed_by is distinct from new.filed_by or num_nulls(new.manual_reason, new.manual_paper) > 0)
    and num_nulls(new.declaration_no, new.customs_office, new.lodged_at, new.manual_reason, new.manual_paper) > 0 then
    raise exception 'A declaration that was filed by hand needs its number, the customs office, the day, the reason and the paper' using errcode = 'BKORD'; end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION cst.trg_zone_goods()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f cst.customs_file; l record; v_day date := coalesce((new.lodged_at at time zone 'Africa/Cairo')::date, public.fn_today()); v_free boolean := new.regime = 'FREE_ZONE'; v_permit text; v_last date; v_entry uuid; v_most numeric; v_used numeric;
begin
  if new.typed then return new; end if; -- typed by Logistics without Customs (docs/adr/0127)
  select * into f from cst.customs_file x where x.id = new.file_id;
  if f.id is null then select * into f from cst.customs_file x where x.shipment_id = new.shipment_id order by x.part_no limit 1; end if;
  if f.id is not null and exists (select 1 from jsonb_array_elements(coalesce(cst.fn_transfer_of(f) -> 'steps', '[]')) s where s ->> 'approval' is null or (s -> 'approval' ->> 'valid_until')::date < v_day) then
    raise exception 'A transfer between zones needs the approval of each zone first. Enter it in the customs file of this shipment, then the declaration can go on.'; end if;
  if new.direction <> 'IMPORT' or new.regime is null or new.regime not in ('FREE_ZONE', 'ECONOMIC_ZONE') then return new; end if;
  select z.permit_no into v_permit from cst.zone_permit z where z.file_id = f.id;
  if v_free then select e.id, e.last_day into v_entry, v_last from cst.zone_entry e where e.tenant_id = new.tenant_id and e.ended_on is null and upper(btrim(e.permit_no)) = upper(btrim(v_permit)) for update;
  else select e.id, e.last_day into v_entry, v_last from cst.ez_entry e where e.tenant_id = new.tenant_id and e.ended_on is null and upper(btrim(e.permit_no)) = upper(btrim(v_permit)) for update; end if;
  if v_last < v_day then raise exception 'The last day of the entry permit % was %', v_permit, v_last; end if;
  for l in select x.item_code, x.uom, sum(x.quantity) as q from cst.declaration_line x where x.declaration_id = new.id and x.item_code is not null group by 1, 2 loop
    if (case when v_free then cst.fn_zone_stop(new.tenant_id, l.item_code, v_day) else cst.fn_ez_stop(new.tenant_id, l.item_code, v_day) end) then
      raise exception 'The licence of the zone does not cover %. Enter the approval of the zone authority first.', l.item_code using errcode = '23514'; end if;
    continue when v_entry is null;
    if v_free then select g.quantity, cst.fn_zone_entry_used(new.tenant_id, v_permit, l.item_code, l.uom) into v_most, v_used from cst.zone_entry_goods g where g.entry_id = v_entry and g.item_code = l.item_code and g.uom = l.uom;
    else select g.quantity, cst.fn_ez_entry_used(new.tenant_id, v_permit, l.item_code, l.uom) into v_most, v_used from cst.ez_entry_goods g where g.entry_id = v_entry and g.item_code = l.item_code and g.uom = l.uom; end if;
    if not found then raise exception 'The entry permit % does not name % in %', v_permit, l.item_code, coalesce(l.uom, '-') using errcode = '23514'; end if;
    if v_used > v_most then raise exception 'The entry permit % has only % of % left', v_permit, trim_scale(greatest(v_most - v_used + l.q, 0)), l.item_code using errcode = '23514'; end if;
  end loop;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION goods_services.fn_lots_undo(p_shipment uuid, p_why text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare e goods_services.lot_entry;
begin
  for e in select * from goods_services.lot_entry x where x.shipment_id = p_shipment and x.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = x.id) order by x.entered_at, x.id loop
    perform 1 from goods_services.lot l where l.organization_uid = e.organization_uid and l.item_code = e.item_code and l.lot_no = e.lot_no for update;
    if e.kind = 'RECEIPT' and (goods_services.lot_available(e.organization_uid, e.item_code, e.lot_no) < e.qty - e.held
      or (select coalesce(sum(h.held), 0) from goods_services.lot_entry h where h.organization_uid = e.organization_uid and h.item_code = e.item_code and h.lot_no = e.lot_no) < e.held) then
      raise exception 'Goods of lot % are used, loaded or corrected already. Correct the quantity of the lot in the tab STOCK instead.', e.lot_no using errcode = 'BKORD'; end if;
    insert into goods_services.lot_entry (tenant_id, organization_uid, item_code, lot_no, kind, qty, usable, held, on_day, paper_no, why, shipment_id, shipment_line_id, reverses_id)
      values (e.tenant_id, e.organization_uid, e.item_code, e.lot_no, e.kind, e.qty, case e.kind when 'RECEIPT' then e.held - e.qty else -e.usable end, -e.held, public.fn_today(), e.paper_no, p_why, e.shipment_id, e.shipment_line_id, e.id);
  end loop;
  -- a lot that no receipt is left of belongs to no consignment: no cost is divided over it
  perform set_config('item.origin_correction', 'on', true);
  update goods_services.lot z set consignment_ref = null from public.shipments s where s.id = p_shipment and z.organization_uid = core.tenant_org(s.tenant_id) and z.consignment_ref = s.reference and z.declaration_line_id is null
    and exists (select 1 from goods_services.lot_entry x where x.organization_uid = z.organization_uid and x.item_code = z.item_code and x.lot_no = z.lot_no and x.kind = 'RECEIPT' and x.shipment_id = s.id)
    and not exists (select 1 from goods_services.lot_entry x where x.organization_uid = z.organization_uid and x.item_code = z.item_code and x.lot_no = z.lot_no and x.kind = 'RECEIPT' and x.reverses_id is null and not exists (select 1 from goods_services.lot_entry y where y.reverses_id = x.id));
  perform set_config('item.origin_correction', '', true);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_receipt_save(p_shipment uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.shipments; w ops.warehouse_work; v_org text; v_paper text := nullif(btrim(left(p ->> 'paper', 60)), ''); v_site text := nullif(p ->> 'site', ''); v_day date; l record; r record; v_f numeric; v_sum numeric; v_bad numeric; v_want jsonb := '[]'; v_there jsonb;
  z goods_services.lot; v_back boolean := exists (select 1 from ops.shipment_return q where q.shipment_id = p_shipment); v_most numeric; v_partner text; v_cur text; v_base text; v_rate numeric; v_rate_on date; v_value numeric; x record;
begin
  select * into s from public.shipments q where q.id = p_shipment and (public.is_platform_admin() or q.tenant_id = public.current_tenant_id()) for update;
  if s.id is null or public.fn_shipment_module_off(p_shipment) then raise exception 'Shipment not found'; end if;
  if not public.fn_has_work() or not public.fn_can_work_warehouse() then raise exception 'Only the Warehouse and the Logistics team can load and unload' using errcode = '42501'; end if;
  select * into w from ops.warehouse_work q where q.shipment_id = p_shipment;
  if not goods_services.fn_receipt_by_grn(p_shipment) then raise exception 'Goods that customs released come into stock from their declaration' using errcode = 'BKORD'; end if;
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
  select q.partner_uid::text into v_partner from core.organization_partners q join core.organizations o on o.org_uid = q.partner_uid where q.organization_uid = v_org and o.organization_id = s.counterparty_id and not v_back; -- what a customer returns has no vendor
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
    elsif v_back and exists (select 1 from ops.shipment_line q join goods_services.lot_entry e on e.shipment_line_id = q.returned_line_id where q.id = x.line and e.lot_no = x.lot) then
      -- goods that come back go into the lot they left from
      if z.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED') then raise exception 'Lot % left the control of customs. Give the goods that come back another lot number.', x.lot using errcode = 'BKORD'; end if;
      v_most := coalesce((select q.qty from goods_services.fn_return_lots(x.line) q where q.lot_no = x.lot), 0);
      if x.qty > v_most then raise exception 'Only % of lot % left with the first shipment and are not back yet', trim_scale(v_most), x.lot using errcode = 'BKORD'; end if;
    elsif z.declaration_line_id is not null or z.lot_source = 'PRODUCTION' or z.customs_regime in ('TEMPORARY_ADMISSION', 'FREE_ZONE', 'ECONOMIC_ZONE', 'BONDED') or z.partner_uid::text is distinct from v_partner then
      raise exception 'Lot % of % is there already, from another vendor, an import or production. Give these goods another lot number.', x.lot, x.item using errcode = 'BKORD';
    end if;
    if z.lot_no is not null and z.consignment_ref is null and not v_back then
      -- the lot was emptied before: it comes with this shipment now
      perform set_config('item.origin_correction', 'on', true);
      update goods_services.lot q set consignment_ref = s.reference where q.organization_uid = v_org and q.item_code = x.item and q.lot_no = x.lot;
      perform set_config('item.origin_correction', '', true);
    end if;
    insert into goods_services.lot_entry (tenant_id, organization_uid, item_code, lot_no, kind, qty, usable, held, on_day, paper_no, shipment_id, shipment_line_id)
      values (s.tenant_id, v_org, x.item, x.lot, 'RECEIPT', x.qty, case when z.lot_no is null then 0 else x.qty end - x.damaged, x.damaged, v_day, v_paper, p_shipment, x.line);
  end loop;
  update ops.warehouse_work q set paper_no = v_paper where q.shipment_id = p_shipment and q.paper_no is distinct from v_paper;
  return public.fn_shipment_next(p_shipment);
end $function$;

CREATE OR REPLACE FUNCTION cst.trg_require_cst()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if tg_table_name = 'declaration' and to_jsonb(new) @> '{"typed": true, "direction": "EXPORT"}' then return new; end if; -- written by public.fn_export_record_save
  -- so that nobody can switch Customs off at the same moment
  perform pg_advisory_xact_lock_shared(hashtextextended('modules:' || new.tenant_id, 0));
  if not public.fn_module_on(new.tenant_id, 'CST') and not public.is_platform_admin() and not (tg_table_name = 'acid' and coalesce(current_setting('ops.acid_of_booking', true), '') = new.shipment_id::text) then
    raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.';
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION cst.trg_customs_people()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_t uuid := case when tg_op = 'DELETE' then old.tenant_id else new.tenant_id end;
begin
  if current_user = 'authenticated' and not ops.fn_customs_write(v_t) then
    raise exception 'Only the customs team can change a declaration. Your Logistics Manager gives the work roles.' using errcode = '42501'; end if;
  if current_user = 'authenticated' and tg_op <> 'DELETE' and coalesce(to_jsonb(new) ->> 'typed', 'false') <> (case when tg_op = 'UPDATE' then coalesce(to_jsonb(old) ->> 'typed', 'false') else 'false' end) then
    raise exception 'Only the customs team can change a declaration. Your Logistics Manager gives the work roles.' using errcode = '42501'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_line_sourced(p_line uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l cst.declaration_line; d cst.declaration; s cst.declaration_source; f record; q cst.quality_rejection; i record; h record; v_org text; v_sum numeric; v_others numeric; v_fix uuid; v_kind text; v_in numeric; v_out numeric; v_unit text; v_left numeric;
begin
  select * into l from cst.declaration_line x where x.id = p_line;
  if l.id is null then return; end if;
  select * into d from cst.declaration x where x.id = l.declaration_id;
  if d.typed or not cst.fn_at_customs(d.status) or not cst.fn_sources_needed(d.tenant_id) then return; end if;
  if l.tenant_id <> d.tenant_id then raise exception 'The shipment and the order belong to different organizations' using errcode = '42501'; end if;
  select x.* into h from cst.declaration_line_before x where x.declaration_line_id = l.id;
  if not exists (select 1 from cst.declaration_source x where x.declaration_line_id = l.id) then
    -- at customs before this began, and the goods are still the same and not more
    if h.declaration_line_id is not null and l.item_code is not distinct from h.item_code and l.uom is not distinct from h.uom and coalesce(l.quantity, 0) <= coalesce(h.quantity, 0) then return; end if;
    v_kind := (select ops.fn_order_kind_of(m.code::text) from public.shipments x join public.modules m on m.id = x.module_id where x.id = public.fn_ship_root(d.shipment_id));
    if d.shipment_id is null then raise exception 'Line %: goods are declared to customs under an approved order. Choose the shipment of these goods first, or say where they come from.', l.line_no using errcode = 'BKORD'; end if;
    perform ops.fn_shipment_go(d.shipment_id);
    if v_kind = 'PO' and d.direction = 'EXPORT' then raise exception 'Line %: this is an import shipment. An export declaration takes goods of a sales order, or goods that go back.', l.line_no using errcode = 'BKORD'; end if;
    if v_kind = 'SO' and d.direction = 'IMPORT' then raise exception 'Line %: this is an export shipment. An import declaration takes goods of a purchase order.', l.line_no using errcode = 'BKORD'; end if;
    if l.item_code is null then raise exception 'Line %: choose which goods of the shipment these are', l.line_no using errcode = 'BKORD'; end if;
    if not exists (select 1 from ops.shipment_line x left join public.purchase_order_lines p on p.id = x.po_line_id left join public.sales_order_lines z on z.id = x.so_line_id
      where x.shipment_id = public.fn_ship_root(d.shipment_id) and goods_services.norm_code(coalesce(p.item_code, z.item_code)) = goods_services.norm_code(l.item_code)) then raise exception 'Line %: these goods are on no order line of the shipment', l.line_no using errcode = 'BKORD'; end if;
    raise exception 'Line %: say from which lines of the shipment these goods come', l.line_no using errcode = 'BKORD';
  end if;
  if l.item_code is null then raise exception 'Line %: choose which goods of the shipment these are', l.line_no using errcode = 'BKORD'; end if;
  if l.quantity is null or l.quantity <= 0 or l.uom is null then raise exception 'Line %: enter the quantity and its unit', l.line_no using errcode = 'BKORD'; end if;
  select sum(x.declared) into v_sum from cst.declaration_source x where x.declaration_line_id = l.id;
  if v_sum <> l.quantity then raise exception 'Line %: % % are declared, their sources give %', l.line_no, trim_scale(l.quantity), l.uom, trim_scale(v_sum) using errcode = 'BKORD'; end if;
  v_org := core.tenant_org(d.tenant_id);
  v_fix := cst.fn_correction_open(d.id);

  for s in select * from cst.declaration_source x where x.declaration_line_id = l.id order by coalesce(x.shipment_line_id, x.rejection_id, x.import_line_id) loop
    if s.quantity < s.filed and v_fix is null then raise exception 'Line %: % % are at customs. Less is possible only with a correction that customs accepted.', l.line_no, trim_scale(s.filed), s.uom using errcode = 'BKORD', hint = 'Open the declaration and choose CORRECTION.'; end if;
    v_unit := s.uom;
    if s.shipment_line_id is not null then
      -- nobody else declares goods of this line while it is looked at
      perform 1 from ops.shipment_line x where x.id = s.shipment_line_id for update;
      select x.*, y.status as ship_status, y.is_test into f from ops.fn_lines_free(array[s.shipment_line_id]) x join public.shipments y on y.id = x.shipment_id;
      if f.shipment_line_id is null or f.tenant_id <> d.tenant_id then raise exception 'The shipment and the order belong to different organizations' using errcode = '42501'; end if;
      if f.kind = 'PO' and d.direction = 'EXPORT' then raise exception 'Line %: goods of a purchase order come in. An export declaration takes goods of a sales order.', l.line_no using errcode = 'BKORD'; end if;
      if f.kind = 'SO' and d.direction = 'IMPORT' then raise exception 'Line %: goods of a sales order go out. An import declaration takes goods of a purchase order.', l.line_no using errcode = 'BKORD'; end if;
      if goods_services.norm_code(f.item_code) <> goods_services.norm_code(l.item_code) then raise exception 'Line %: these goods are on no order line of the shipment (order % line % is for %)', l.line_no, f.order_no, f.line_no, f.item_code using errcode = 'BKORD'; end if;
      if f.uom <> s.uom then raise exception 'Order % line % is in %', f.order_no, f.line_no, f.uom using errcode = 'BKORD'; end if;
      if f.is_test then raise exception 'This is a test run: no goods leave with it' using errcode = 'BKORD'; end if;
      if s.quantity > s.filed then
        if f.kind = 'PO' then perform cst.fn_class_regime(l.line_no, f.order_line_id, d.tenant_id, l.item_code, d.regime); end if;
        if f.ship_status = 'CANCELLED' then raise exception 'This shipment is cancelled' using errcode = 'BKORD'; end if;
        select r.id into s.revision_id from ops.fn_order_last(f.order_id) r;
        select coalesce(sum(x.filed), 0) into v_others from cst.declaration_source x where x.shipment_line_id = s.shipment_line_id and x.id <> s.id;
        -- a held line gives only what left under a valid approval
        v_left := case when f.why is null then f.quantity else f.gone end - v_others;
        if s.quantity > v_left then
          if f.why is not null and s.quantity <= f.quantity - v_others then raise exception 'This shipment is on hold: %', ops.fn_why_said(f.order_no, f.line_no, f.why, f.more) using errcode = 'BKORD'; end if;
          raise exception 'Line %: only % % of order % line % are left to declare from this shipment', l.line_no, trim_scale(greatest(v_left, 0)), f.uom, f.order_no, f.line_no using errcode = 'BKORD';
        end if;
      end if;
    elsif s.rejection_id is not null then
      select * into q from cst.quality_rejection x where x.id = s.rejection_id for update;
      if q.id is null or q.tenant_id <> d.tenant_id then raise exception 'Not found' using errcode = '42501'; end if;
      if d.direction <> 'EXPORT' then raise exception 'Line %: refused goods go out, they do not come in', l.line_no using errcode = 'BKORD'; end if;
      if q.item_code <> l.item_code then raise exception 'Line %: the case of the refusal % is for %', l.line_no, q.case_no, q.item_code using errcode = 'BKORD'; end if;
      if q.final_on is null then raise exception 'The goods were not refused for good yet. Enter the final refusal in the case first.' using errcode = 'BKORD'; end if;
      if q.return_ref is null then raise exception 'Enter the permission to return the goods in the case first' using errcode = 'BKORD'; end if;
      if not exists (select 1 from goods_services.lot z join cst.declaration_line y on y.id = z.declaration_line_id join cst.declaration e on e.id = y.declaration_id where z.organization_uid = v_org and z.item_code = q.item_code and z.lot_no = q.lot_no and e.tenant_id = d.tenant_id and e.direction = 'IMPORT') then
        raise exception 'Line %: the refused lot % came with no import declaration', l.line_no, q.lot_no using errcode = 'BKORD'; end if;
      if s.quantity > s.filed then
        select coalesce(sum(x.filed), 0) into v_others from cst.declaration_source x where x.rejection_id = s.rejection_id and x.id <> s.id;
        if s.quantity > q.rejected_qty - v_others then raise exception 'Line %: only % of the refused goods of case % are left to declare', l.line_no, trim_scale(greatest(q.rejected_qty - v_others, 0)), q.case_no using errcode = 'BKORD'; end if;
      end if;
    else
      perform 1 from cst.declaration_line x where x.id = s.import_line_id for update;
      select x.*, e.tenant_id as owner, e.direction, e.regime, e.status, e.declaration_no into i from cst.declaration_line x join cst.declaration e on e.id = x.declaration_id where x.id = s.import_line_id;
      if i.owner <> d.tenant_id then raise exception 'Not found' using errcode = '42501'; end if;
      if i.direction <> 'IMPORT' or not cst.fn_suspended(i.regime) or not cst.fn_at_customs(i.status) then raise exception 'Line %: import % holds no goods under suspended duty. Goods imported for home use go back only with the case of their refusal.', l.line_no, i.declaration_no using errcode = 'BKORD'; end if;
      if d.direction = 'IMPORT' and d.regime = i.regime then raise exception 'Line %: these goods are under this regime already', l.line_no using errcode = 'BKORD'; end if;
      if i.item_code is distinct from l.item_code then raise exception 'Line %: import % line % is for %', l.line_no, i.declaration_no, i.line_no, coalesce(i.item_code, '—') using errcode = 'BKORD'; end if;
      if s.quantity > s.filed then
        select coalesce(sum(x.filed), 0) into v_others from cst.declaration_source x where x.import_line_id = s.import_line_id and x.id <> s.id;
        -- a lot gives what is still in custody and not on its way out under another declaration; a machine is there or it is not
        select b.balance_qty + coalesce((select sum(r.qty) from cst.fn_returns(d.tenant_id) r where r.import_line = s.import_line_id and r.export_line in (select x.declaration_line_id from cst.declaration_source x where x.import_line_id = s.import_line_id)), 0) into v_in
          from goods_services.lot z join goods_services.custody_balance b on b.organization_uid = z.organization_uid and b.item_code = z.item_code and b.lot_no = z.lot_no where z.organization_uid = v_org and z.declaration_line_id = s.import_line_id;
        if v_in is null then v_in := cst.fn_line_machines(s.import_line_id); end if;
        if v_in is null then raise exception 'Line %: the goods of import % line % are not in custody', l.line_no, i.declaration_no, i.line_no using errcode = 'BKORD'; end if;
        if s.quantity > v_in - v_others then raise exception 'Line %: only % of import % line % are left to declare', l.line_no, trim_scale(greatest(v_in - v_others, 0)), i.declaration_no, i.line_no using errcode = 'BKORD'; end if;
      end if;
    end if;
    if s.quantity <> s.filed then
      v_in := s.filed; v_out := s.quantity;
      update cst.declaration_source x set filed = s.quantity, revision_id = s.revision_id, updated_at = now() where x.id = s.id returning * into s;
      perform cst.fn_source_note(s, case when v_in = 0 then 'FILED' else 'CHANGED' end, v_in, v_out, case when v_out < v_in then v_fix end);
      if v_out < v_in then update cst.declaration_correction c set used_at = coalesce(c.used_at, now()), used_in = pg_current_xact_id() where c.id = v_fix; end if;
    end if;
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_ship_declarations(p_shipment uuid)
 RETURNS SETOF cst.declaration
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select d.* from cst.declaration d where d.shipment_id = p_shipment and d.status <> 'CANCELLED' and not d.typed and not (d.direction = 'IMPORT'
    and exists (select 1 from cst.declaration_line l join cst.declaration_source s on s.declaration_line_id = l.id where l.declaration_id = d.id and s.import_line_id is not null)
    and not exists (select 1 from cst.declaration_line l join cst.declaration_source s on s.declaration_line_id = l.id where l.declaration_id = d.id and s.import_line_id is null))
$function$;

CREATE OR REPLACE FUNCTION public.fn_shipment_next(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.shipments; n record; u record; v jsonb; v_mine boolean;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  v_mine := public.is_platform_admin() or s.tenant_id = public.current_tenant_id();
  if s.id is null or s.is_request or not (v_mine or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or public.fn_shipment_module_off(p_shipment) or not public.fn_has_work() then return null; end if;
  select * into n from ops.fn_next_step(s.id);
  if n.kind is null then return null; end if;
  if n.kind <> 'CUSTOMS' then return ops.fn_store_seen(s, n.kind, n.state, v_mine); end if;
  v := jsonb_build_object('kind', n.kind, 'state', n.state, 'module', (select m.code from public.modules m where m.id = s.module_id));
  if v ->> 'module' = 'FIN' then
    select * into u from ops.fn_store_step(s.id);
    v := v || jsonb_build_object('unload', ops.fn_store_seen(s, u.kind, u.state, v_mine));
  end if;
  if not public.fn_org_module_on(s.tenant_id, 'CST') then
    v := v || jsonb_build_object('release', jsonb_build_object('may', v_mine and public.fn_can_plan_shipments() and n.state in ('OPEN', 'DONE') and s.status <> 'CANCELLED' and not ops.fn_file_closed(s.id), 'folder', public.current_tenant_id(),
      'at', (select x.actual_at from ops.milestone x where x.shipment_id = s.id and x.event_code = 'RELEASED')) || coalesce((select jsonb_build_object('reference', r.reference, 'path', r.paper_path, 'paper', r.paper_name, 'note', r.note, 'by', (select q.full_name from public.users q where q.id = r.entered_by)) from ops.release_record r where r.shipment_id = s.id), '{}') || jsonb_build_object('export', cst.fn_export_record(s)));
  end if;
  return v || (select jsonb_build_object('declared', c.n, 'released', c.released, 'goods_left', c.n > 0 and c.goods_left) from cst.fn_cleared(s.id) c) || jsonb_build_object('on', public.fn_org_module_on(s.tenant_id, 'CST') and not public.fn_my_module_off('CST'),
    'declarations', case when public.fn_my_module_off('CST') then '[]' else coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'status', d.status, 'lodged', d.lodged_at, 'released', d.released_at) order by d.created_at, d.id)
      from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED' and not d.typed), '[]') end);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_shipment_release_save(p_shipment uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.shipments := ops.fn_booking_mine(p_shipment); n record; v_at timestamptz := ops.to_ts(nullif(p ->> 'at', '')); v_ref text := nullif(btrim(p ->> 'reference'), ''); v_path text := nullif(p ->> 'path', ''); v_old ops.release_record;
begin
  if public.fn_org_module_on(s.tenant_id, 'CST') then raise exception 'Customs is switched on: the release comes from its declaration' using errcode = 'BKORD'; end if;
  select * into n from ops.fn_next_step(s.id);
  if n.kind is distinct from 'CUSTOMS' then raise exception 'This shipment does not go to customs' using errcode = 'BKORD'; end if;
  if n.state not in ('OPEN', 'DONE') then raise exception 'Finish the step before this one first' using errcode = 'BKORD'; end if;
  if ops.fn_file_closed(s.id) then raise exception 'The file of this shipment is closed. Open it again first.' using errcode = 'BKORD'; end if;
  if v_at is null then raise exception 'Enter the date and the time' using errcode = 'BKORD'; end if;
  if v_at > now() + interval '5 minutes' then raise exception 'This moment lies in the future' using errcode = 'BKORD'; end if;
  if v_ref is null then raise exception 'Enter the reference of the customs broker' using errcode = 'BKORD'; end if;
  select * into v_old from ops.release_record x where x.shipment_id = s.id;
  if v_path is not null and v_path is distinct from v_old.paper_path and (v_path not like public.current_tenant_id()::text || '/releases/' || s.id::text || '/%' or nullif(btrim(p ->> 'name'), '') is null) then raise exception 'Choose the file of the paper' using errcode = 'BKORD'; end if;
  -- without a new file the one from before stays
  insert into ops.release_record as x (shipment_id, tenant_id, reference, paper_path, paper_name, note, entered_by) values (s.id, s.tenant_id, v_ref, v_path, case when v_path is not null then left(coalesce(nullif(btrim(p ->> 'name'), ''), v_old.paper_name), 300) end, nullif(btrim(p ->> 'note'), ''), public.fn_me())
    on conflict (shipment_id) do update set reference = excluded.reference, note = excluded.note, entered_by = excluded.entered_by, entered_at = now(), paper_path = coalesce(excluded.paper_path, x.paper_path), paper_name = coalesce(excluded.paper_name, x.paper_name);
  perform public.fn_shipment_dates_save(s.id, jsonb_build_object('RELEASED', v_at));
  update cst.declaration d set released_at = v_at where d.shipment_id = s.id and d.typed and d.released_at is distinct from v_at;
  return public.fn_shipment_next(s.id);
end $function$;

drop function cst.fn_way_of(uuid[]);
revoke all on function cst.fn_way_of(uuid[], uuid[]) from public, anon, authenticated;

select public.fn_app_change_note('Modules', 'The compliance modules IDA, ICA, QIZ and COO and the finance modules LCM and EDF work without Customs (CST). They need the four logistics modules only. Without Customs, Logistics types the number, the day and the values of a released export on its shipment, and imports count from their goods receipt (GRN).');
