-- Temporary admission: duty and VAT stay suspended until a letter of the Industrial Control Authority accepts what the export used, waste included
-- (rule of the owner of 27 December 2026). Until now a saved export consumption discharged them by the recipe alone, and a guarantee was given back
-- on the reference of customs only.
-- 1. cst.fn_tad_use: per import lot under temporary admission what each export used, and how much of it the ACCEPTED figures cover (cst.norm).
-- 2. cst.fn_line_settled: only the accepted part discharges. The stock in custody still goes down by all that was used.
-- 3. cst.fn_guarantee_move: a release leaves at least what is still suspended on the import declaration.
-- 4. The pages of obligations, guarantees and temporary admission show what waits for the letter.
-- Other regimes and machinery stay as they were. No stored data changes. Undo: run the earlier versions of the functions again
-- (20261226180000 for fn_line_settled, supabase/schema/baseline.sql and later migrations for the others) and drop the three new ones (fn_tad_use, fn_tad_waits, fn_guarantee_stays).
set local lock_timeout = '3s';

-- what exports used of goods under temporary admission, one row per export consumption and lot. accepted = the part within the accepted figures that
-- were in force for the product on the day of the export; when more was used than they accept, every lot of the material bears its share of it.
create or replace function cst.fn_tad_use(p_tenant uuid, p_to date default null)
returns table(consumption_id bigint, line_id uuid, item_code text, lot_no text, product text, used_on date, norm_id uuid, listed boolean, used numeric, accepted numeric)
language sql stable set search_path to '' as $$
  with co as materialized (select core.tenant_org(p_tenant) as uid),
  tad as materialized (
    select z.organization_uid, z.item_code, z.lot_no, z.site_code, z.declaration_line_id from goods_services.lot z join cst.declaration_line l on l.id = z.declaration_line_id join cst.declaration d on d.id = l.declaration_id
    where z.organization_uid = (select uid from co) and d.regime = 'TEMP_ADMISSION'),
  build as materialized (
    select c.* from goods_services.export_consumption c where c.organization_uid = (select uid from co) and c.kind = 'BUILD' and (p_to is null or c.as_of <= p_to)
      and not exists (select 1 from goods_services.export_consumption r where r.organization_uid = c.organization_uid and r.reverses_id = c.consumption_id and (p_to is null or r.as_of <= p_to))),
  part as materialized (
    select a.consumption_id, a.input_item, a.input_lot, sum(a.qty) as qty, sum(sum(a.qty)) over (partition by a.consumption_id, a.input_item) as whole
    from goods_services.export_consumption_alloc a join build b on b.consumption_id = a.consumption_id where a.organization_uid = (select uid from co) group by 1, 2, 3),
  used as materialized (
    select b.consumption_id, t.declaration_line_id, p.input_item, p.input_lot, b.output_item, b.as_of, b.qty as made, b.uom, p.qty, p.whole, coalesce(o.site_code, t.site_code) as site
    from part p join tad t on t.item_code = p.input_item and t.lot_no = p.input_lot join build b on b.consumption_id = p.consumption_id
      left join goods_services.lot o on o.organization_uid = b.organization_uid and o.item_code = b.output_item and o.lot_no = b.output_lot),
  letter as materialized (select k.*, cst.fn_norm_at(p_tenant, 'ACCEPTED', k.output_item, k.site, k.as_of) as norm from (select distinct u.output_item, u.site, u.as_of from used u) k),
  need as materialized (
    select k.consumption_id, k.norm, l.item_code, sum(q.gross) as gross
    from (select distinct u.consumption_id, u.output_item, u.made, u.uom, w.norm from used u join letter w on w.output_item = u.output_item and w.site is not distinct from u.site and w.as_of = u.as_of where w.norm is not null) k
      join cst.norm n on n.id = k.norm join cst.norm_line l on l.norm_id = n.id
      cross join lateral cst.fn_norm_need((select uid from co), l, n.basis_qty, goods_services.convert_qty((select uid from co), k.output_item, k.made, k.uom, n.uom)) q
    group by 1, 2, 3)
  select u.consumption_id, u.declaration_line_id, u.input_item, u.input_lot, u.output_item, u.as_of, w.norm, e.gross is not null, u.qty,
    -- less than a ten-thousandth is rounding
    case when e.gross is null then 0 when u.whole - e.gross < 0.0001 then u.qty else round(u.qty * e.gross / u.whole, 10) end
  from used u join letter w on w.output_item = u.output_item and w.site is not distinct from u.site and w.as_of = u.as_of
    left join need e on e.consumption_id = u.consumption_id and e.norm = w.norm and e.item_code = u.input_item
$$;

-- the same per import line, product and letter, in words of the screens: what waits, why, and the duty and taxes that stay suspended with it
create or replace function cst.fn_tad_waits(p_tenant uuid)
returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('declaration_id', d.id, 'declaration_no', d.declaration_no, 'line_id', l.id, 'line_no', l.line_no, 'item_code', w.item_code, 'product', w.product, 'letter', n.document_no,
      'why', case when w.norm_id is null then 'NO_LETTER' when not w.listed then 'NOT_IN_LETTER' else 'ABOVE_LETTER' end, 'used', w.used, 'waiting', w.waiting, 'uom', g.base_uom,
      'amount', case when b.assessed > 0 then least(b.suspended, round(b.assessed * w.waiting / nullif(q.qty, 0), 2)) end, 'currency', d.tax_currency) order by d.declaration_no, l.line_no, w.product, n.document_no), '[]')
  from (select u.line_id, u.item_code, u.product, u.norm_id, u.listed, sum(u.used) as used, sum(u.used - u.accepted) as waiting from cst.fn_tad_use(p_tenant) u group by 1, 2, 3, 4, 5 having sum(u.used - u.accepted) > 0) w
    join cst.declaration_line l on l.id = w.line_id join cst.declaration d on d.id = l.declaration_id left join cst.norm n on n.id = w.norm_id
    left join goods_services.goods_services g on g.organization_uid = core.tenant_org(p_tenant) and g.item_code = w.item_code
    cross join lateral (select sum(z.qty) as qty from goods_services.lot z where z.organization_uid = core.tenant_org(p_tenant) and z.declaration_line_id = l.id) q
    left join (select o.line_id, case when count(*) = count(o.assessed) then sum(o.assessed) end as assessed, sum(o.suspended) as suspended from cst.fn_obligations(p_tenant) o group by 1) b on b.line_id = l.id
  -- what was settled with customs and paid waits no longer
  where b.assessed is null or b.assessed = 0 or b.suspended > 0
$$;

-- how much of the guarantees of one import declaration has to stay: the part that is still suspended. Null = not known.
create or replace function cst.fn_guarantee_stays(p_tenant uuid, p_declaration uuid, p_component text, p_currency text)
returns numeric language sql stable set search_path to '' as $$
  select case when s.unknown then null when s.assessed > 0 then case when d.tax_currency = p_currency then least(s.suspended, round(v.used * s.suspended / s.assessed, 2)) else round(v.used * s.suspended / s.assessed, 2) end
    -- no duty or VAT was written down: the part of the goods that is still here or waits for a letter
    else round(v.used * h.share, 2) end
  from cst.declaration d
    cross join lateral (select coalesce(sum(o.assessed), 0) as assessed, coalesce(sum(o.suspended), 0) as suspended, coalesce(bool_or(o.assessed is null), false) as unknown
      from cst.fn_obligations(p_tenant) o join cst.declaration_line l on l.id = o.line_id where l.declaration_id = d.id and (p_component is null or o.component = p_component)) s
    cross join lateral (select coalesce(max(1 - coalesce(e.share, 0)), 1) as share from cst.declaration_line l left join cst.fn_line_settled(p_tenant) e on e.line_id = l.id where l.declaration_id = d.id) h
    cross join lateral (select coalesce(sum(m.amount), 0) as used from cst.guarantee_move m join cst.guarantee g on g.id = m.guarantee_id
      where m.declaration_id = d.id and g.currency = p_currency and m.kind = 'USE' and m.other_id is null and m.component is not distinct from p_component and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)) v
  where d.id = p_declaration and d.tenant_id = p_tenant
$$;
revoke all on function cst.fn_tad_use(uuid, date), cst.fn_tad_waits(uuid), cst.fn_guarantee_stays(uuid, uuid, text, text) from public, anon, authenticated;

-- the part of an import that is settled: exported or released. Under temporary admission an export counts as far as the accepted figures cover it.
CREATE OR REPLACE FUNCTION cst.fn_line_settled(p_tenant uuid)
 RETURNS TABLE(line_id uuid, share numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select b.declaration_line_id, least(1, sum(b.export_written_off_qty + b.released_qty - coalesce(w.waits, 0)) / nullif(sum(b.received_qty), 0)) from goods_services.custody_balance b
    left join (select u.item_code, u.lot_no, sum(u.used - u.accepted) as waits from cst.fn_tad_use(p_tenant) u group by 1, 2) w on w.item_code = b.item_code and w.lot_no = b.lot_no
    where b.organization_uid = core.tenant_org(p_tenant) and b.declaration_line_id is not null group by 1
  union all select x.declaration_line_id, least(1, coalesce(sum(x.units) filter (where x.left_on is not null), 0) / greatest(sum(x.units), coalesce(max(l.quantity), 0))) from cst.machine_stay x join cst.declaration_line l on l.id = x.declaration_line_id where x.tenant_id = p_tenant and x.removed_why is null group by 1
$function$;

-- suspended duty and taxes: of the goods that are still here, and of what waits for the letter
CREATE OR REPLACE FUNCTION cst.fn_suspended(p_tenant uuid)
 RETURNS TABLE(currency text, amount numeric, unknown bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select t.currency, round(coalesce(sum(t.unit_taxes * (greatest(b.balance_qty, 0) + coalesce(w.waits, 0))), 0), 2), count(*) filter (where t.unit_taxes is null)
  from goods_services.custody_balance b join cst.fn_lot_taxes(p_tenant) t on t.item_code = b.item_code and t.lot_no = b.lot_no
    left join (select u.item_code, u.lot_no, sum(u.used - u.accepted) as waits from cst.fn_tad_use(p_tenant) u group by 1, 2) w on w.item_code = b.item_code and w.lot_no = b.lot_no
  where b.organization_uid = core.tenant_org(p_tenant) and (b.balance_qty > 0 or w.waits > 0)
  group by 1
$function$;

-- a release of a guarantee for temporary admission leaves what is still suspended
CREATE OR REPLACE FUNCTION cst.fn_guarantee_move(v_t uuid, p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare g cst.guarantee; s record; o cst.guarantee_move; v_kind text := p ->> 'kind'; v_amount numeric := nullif(p ->> 'amount', '')::numeric;
  v_on date := cst.fn_day(p ->> 'moved_on'); v_decl uuid := nullif(p ->> 'declaration_id', '')::uuid; v_ref text := nullif(trim(p ->> 'reference'), ''); v_new date := nullif(p ->> 'new_expiry', '')::date; v_open numeric; v_comp text := nullif(p ->> 'component', ''); v_change numeric; v_other uuid; n cst.guarantee; f record; u record;
begin
  perform public.fn_need_module('CST');
  select * into g from cst.guarantee where id = nullif(p ->> 'guarantee_id', '')::uuid and tenant_id = v_t for update;
  if g.id is null then raise exception 'Guarantee not found'; end if;
  if g.ended_on is not null then raise exception 'This guarantee ended on %', g.ended_on; end if;
  if v_comp not in ('DUTY', 'VAT', 'CHARGE') then raise exception 'Choose what the amount stands for'; end if;
  select * into s from cst.fn_guarantees(v_t) x where x.id = g.id;
  if v_decl is not null and not exists (select 1 from cst.declaration d where d.id = v_decl and d.tenant_id = v_t and d.direction = 'IMPORT') then raise exception 'Declaration not found'; end if;
  if v_on < g.issued_on then raise exception 'The guarantee was not issued yet on this day'; end if;
  if v_kind = 'REVERSAL' then
    select * into o from cst.guarantee_move where id = nullif(p ->> 'reverses_id', '')::bigint and guarantee_id = g.id and kind in ('USE', 'RELEASE', 'CLAIM');
    if o.id is null then raise exception 'Only a use, a release or a claim of customs can be reversed'; end if;
    if exists (select 1 from cst.guarantee_move r where r.reverses_id = o.id) then raise exception 'This was already reversed'; end if;
    if nullif(trim(p ->> 'note'), '') is null then raise exception 'Enter the reason'; end if;
    v_amount := o.amount; v_decl := o.declaration_id; v_comp := o.component; v_open := s.used + case o.kind when 'USE' then -o.amount else o.amount end;
    if v_open < 0 then raise exception 'Reverse the release first: it gave back what this use took'; end if;
    if o.kind = 'CLAIM' then v_change := o.amount; end if;
    if v_open > g.amount + coalesce(v_change, 0) then raise exception 'Only % of this guarantee is free', g.amount - s.used; end if;
  elsif v_kind = 'EXTEND' then
    v_amount := null;
    if v_new is null then raise exception 'Enter the new last day'; end if;
    if v_new < g.issued_on then raise exception 'The guarantee cannot end before it is issued'; end if;
    if v_ref is null then raise exception 'Enter the reference of the letter that changes the last day'; end if;
  elsif v_kind = 'AMEND' then
    if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
    if v_amount < s.used then raise exception 'The amount cannot be below the % that is in use', s.used; end if;
    if v_ref is null then raise exception 'Enter the reference of the letter that changes the amount'; end if;
    v_change := v_amount - g.amount;
    if v_change = 0 then raise exception 'Enter an amount that changes something'; end if;
    v_comp := null; v_decl := null;
  elsif v_kind in ('CANCEL', 'REPLACE') then
    v_amount := null; v_comp := null; v_decl := null;
    if v_ref is null then raise exception 'Enter the reference of the letter that ends the guarantee'; end if;
    if v_kind = 'CANCEL' then
      if s.used > 0 then raise exception '% of this guarantee is still in use. Customs has to release it first, or another guarantee replaces it.', s.used; end if;
    else
      select * into n from cst.guarantee where id = nullif(p ->> 'other_id', '')::uuid and tenant_id = v_t and id <> g.id for update;
      if n.id is null or n.ended_on is not null then raise exception 'Choose the guarantee that takes over'; end if;
      if n.currency <> g.currency then raise exception 'The new guarantee has another currency'; end if;
      select * into f from cst.fn_guarantees(v_t) x where x.id = n.id;
      if v_on < n.issued_on or v_on > f.last_day then raise exception 'The new guarantee does not count on this day'; end if;
      if n.scheme <> 'ANY' and n.scheme <> g.scheme then raise exception 'The new guarantee is for another regime'; end if;
      if n.covers is not null and not coalesce(g.covers, '{DUTY,VAT,CHARGE}') <@ n.covers then raise exception 'The new guarantee covers less than this one'; end if;
      if s.used > n.amount - f.used then raise exception 'Only % of the new guarantee is free, but % is in use', n.amount - f.used, s.used; end if;
      v_other := n.id;
      -- what was secured stays secured without a gap: the same amounts leave here and stand there
      for u in select m.declaration_id, m.component, sum(case m.kind when 'USE' then m.amount else -m.amount end) as amount from cst.guarantee_move m
          where m.guarantee_id = g.id and m.kind in ('USE', 'RELEASE', 'CLAIM') and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id) group by 1, 2 having sum(case m.kind when 'USE' then m.amount else -m.amount end) > 0 loop
        insert into cst.guarantee_move (guarantee_id, tenant_id, kind, amount, declaration_id, moved_on, reference, component, other_id) values
          (g.id, v_t, 'RELEASE', u.amount, u.declaration_id, v_on, v_ref, u.component, n.id), (n.id, v_t, 'USE', u.amount, u.declaration_id, v_on, v_ref, u.component, g.id);
      end loop;
    end if;
    update cst.guarantee set ended_on = v_on, ended_how = case v_kind when 'CANCEL' then 'CANCELLED' else 'REPLACED' end, replaced_by = v_other, updated_at = now() where id = g.id;
  elsif v_kind in ('USE', 'RELEASE', 'CLAIM') then
    if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
    if v_kind = 'USE' then
      if g.covers is not null and (v_comp is null or v_comp <> all (g.covers)) then raise exception 'Choose what the amount stands for: this guarantee does not cover everything'; end if;
      if v_on > s.last_day then raise exception 'The guarantee ended on %', s.last_day; end if;
      if v_amount > g.amount - s.used then raise exception 'Only % of this guarantee is free', g.amount - s.used; end if;
    else
      if v_ref is null and v_kind = 'CLAIM' then raise exception 'Enter the reference of the claim of customs'; end if;
      if v_ref is null then raise exception 'Enter the reference of the customs release: duty stays guaranteed until customs releases it'; end if;
      if v_kind = 'CLAIM' then v_change := -v_amount; end if;
      select coalesce(sum(case m.kind when 'USE' then m.amount else -m.amount end), 0) into v_open from cst.guarantee_move m
        where m.guarantee_id = g.id and m.kind in ('USE', 'RELEASE', 'CLAIM') and m.declaration_id is not distinct from v_decl and m.component is not distinct from v_comp and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id);
      if v_amount > v_open then raise exception 'Only % is in use for this declaration', v_open; end if;
      if v_kind = 'RELEASE' and coalesce(v_comp, '') <> 'CHARGE' then
        if v_decl is null and g.scheme = 'TAD' then raise exception 'This use names no import declaration. Reverse it and enter it again with its declaration: under temporary admission a release is compared with what is still suspended'; end if;
        if exists (select 1 from cst.declaration d where d.id = v_decl and d.regime = 'TEMP_ADMISSION') then
          v_change := cst.fn_guarantee_stays(v_t, v_decl, v_comp, g.currency);
          if v_change is null then raise exception 'What is still suspended on this declaration is not known: enter its rate of exchange first'; end if;
          select greatest(0, least(v_amount, coalesce(sum(case m.kind when 'USE' then m.amount else -m.amount end), 0) - v_change)) into v_open from cst.guarantee_move m join cst.guarantee q on q.id = m.guarantee_id
            where m.declaration_id = v_decl and q.currency = g.currency and m.kind in ('USE', 'RELEASE', 'CLAIM') and m.component is not distinct from v_comp and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id);
          if v_amount > v_open then raise exception 'Only % can be released: the rest secures duty and VAT that are still suspended. What an export used counts once a letter of the Industrial Control Authority accepts it', v_open; end if;
          v_change := null;
        end if;
      end if;
    end if;
  else raise exception 'Unknown movement';
  end if;
  -- a claim of customs or an amendment changes what it is worth. A claim pays nothing here: the payment is recorded with the duty it is for
  if v_change is not null then update cst.guarantee set amount = amount + v_change, updated_at = now() where id = g.id; end if;
  insert into cst.guarantee_move (guarantee_id, tenant_id, kind, amount, new_expiry, declaration_id, moved_on, reference, note, reverses_id, component, change, other_id)
  values (g.id, v_t, v_kind, v_amount, case when v_kind = 'EXTEND' then v_new end, v_decl, v_on, v_ref, nullif(trim(p ->> 'note'), ''), o.id, v_comp, v_change, v_other);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_tad_report(p_from date, p_to date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  perform public.fn_need_module('TAD');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('DUTY', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception 'The first day has to be before the last day'; end if;
  if p_to > current_date then raise exception 'The last day cannot be in the future'; end if;
  v_co := core.tenant_org(v_t);
  return (
    with lots as (
      select m.*, g.description, g.base_uom as uom, x.declaration_no, x.currency, round(x.unit_taxes * (m.book + m.waits), 2) as suspended, round(x.unit_value * m.book, 2) as value, b.deadline
      from (
        -- a lot of which nothing is left stays on the list while its use waits for the letter
        select coalesce(k.item_code, w.item_code) as item_code, coalesce(k.lot_no, w.lot_no) as lot_no, coalesce(k.opening, 0) as opening, coalesce(k.received, 0) as received, coalesce(k.used, 0) as used, coalesce(k.released, 0) as released,
          coalesce(k.destroyed, 0) as destroyed, coalesce(k.book, 0) as book, coalesce(w.waits, 0) as waits
        from cst.fn_custody_ledger(v_t, 'TEMPORARY_ADMISSION', p_from, p_to) k
          full join (select u.item_code, u.lot_no, sum(u.used - u.accepted) as waits from cst.fn_tad_use(v_t, p_to) u group by 1, 2 having sum(u.used - u.accepted) > 0) w on w.item_code = k.item_code and w.lot_no = k.lot_no) m
      join cst.fn_lot_taxes(v_t) x on x.item_code = m.item_code and x.lot_no = m.lot_no
      left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = m.item_code
      left join goods_services.custody_balance b on b.organization_uid = v_co and b.item_code = m.item_code and b.lot_no = m.lot_no),
    -- the guarantees as they stood on the last day: those for temporary admission, and of the others what was used for such an import
    moves as (
      select m.* from cst.guarantee_move m where m.tenant_id = v_t and m.moved_on <= p_to and not exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)),
    guarantees as (
      select g.guarantee_no, g.issuer, g.scheme, g.currency, cst.fn_guarantee_worth(g.id, p_to) as amount,
        coalesce((select m.new_expiry from moves m where m.guarantee_id = g.id and m.kind = 'EXTEND' order by m.id desc limit 1), g.expires_on) as last_day,
        coalesce((select sum(case m.kind when 'USE' then m.amount else -m.amount end) from moves m left join cst.declaration d on d.id = m.declaration_id
          where m.guarantee_id = g.id and m.kind in ('USE', 'RELEASE', 'CLAIM') and (g.scheme = 'TAD' or d.regime = 'TEMP_ADMISSION')), 0) as used
      from cst.guarantee g where g.tenant_id = v_t and g.issued_on <= p_to),
    shown as (select g.*, coalesce(g.last_day < p_to, false) as expired from guarantees g where g.scheme = 'TAD' or g.used <> 0),
    sums as (
      select k.currency, coalesce((select sum(l.suspended) from lots l where l.currency = k.currency), 0) as suspended,
        (select count(*) from lots l where l.currency = k.currency and l.book + l.waits > 0 and l.suspended is null) as unknown,
        coalesce((select sum(s.used) from shown s where s.currency = k.currency and not s.expired), 0) as covered,
        coalesce((select sum(s.used) from shown s where s.currency = k.currency and s.expired), 0) as expired
      from (select l.currency from lots l union select s.currency from shown s) k)
    select jsonb_build_object('from', p_from, 'to', p_to,
      'lots', coalesce((select jsonb_agg(to_jsonb(l) order by l.declaration_no, l.item_code, l.lot_no) from lots l), '[]'),
      'guarantees', coalesce((select jsonb_agg(to_jsonb(s) order by s.guarantee_no) from shown s), '[]'),
      'money', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('uncovered', greatest(s.suspended - s.covered, 0)) order by s.currency) from sums s), '[]')));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_obl_home(p_open boolean DEFAULT true)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  return jsonb_build_object('waits', cst.fn_tad_waits(v_t), 'organization', v_t, 'me', auth.uid(),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_id', d.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'item_code', l.item_code, 'description', l.description, 'hs_code', l.hs_code,
        'regime', d.regime, 'status', d.status, 'registered_on', d.lodged_at::date, 'released_on', d.released_at::date, 'customs_value', l.customs_value, 'value_currency', d.currency, 'currency', d.tax_currency,
        'office', (select u.unl_name from md.unl u where u.unl_code = d.customs_office), 'discharge', (select u.unl_name from md.unl u where u.unl_code = d.discharge_place), 'parts', y.parts)
        order by d.lodged_at desc nulls last, d.declaration_no, l.line_no)
      from (select o.line_id, jsonb_agg(to_jsonb(o) - 'line_id' order by array_position('{DUTY,VAT,ADDITIONAL_DUTY,MONTHLY_CHARGE,VAT_ON_MONTHLY_CHARGE,OTHER_DUTY,OTHER_TAX,FEE}', o.component)) as parts,
          bool_or(o.outstanding is null or o.outstanding <> 0 or o.disputed > 0) as open from cst.fn_obligations(v_t) o group by 1) y
      join cst.declaration_line l on l.id = y.line_id join cst.declaration d on d.id = l.declaration_id where y.open or not coalesce(p_open, true)), '[]'),
    'moves', coalesce((select jsonb_agg(to_jsonb(m) - 'tenant_id' || jsonb_build_object('declaration_no', d.declaration_no, 'line_no', l.line_no, 'currency', d.tax_currency, 'by', (select u.full_name from public.users u where u.id = m.created_by),
        'decider', (select u.full_name from public.users u where u.id = m.decided_by), 'reversed', exists (select 1 from cst.obligation_move r where r.reverses_id = m.id and r.status <> 'REFUSED')) order by m.id desc)
      from cst.obligation_move m join cst.declaration_line l on l.id = m.line_id join cst.declaration d on d.id = l.declaration_id where m.tenant_id = v_t), '[]'),
    'treatments', coalesce((select jsonb_agg(to_jsonb(z) - 'tenant_id' || jsonb_build_object('by', (select u.full_name from public.users u where u.id = z.created_by)) order by z.component, z.regime, z.valid_from desc) from cst.obligation_treatment z where z.tenant_id = v_t), '[]'),
    'cover', coalesce((select jsonb_agg(jsonb_build_object('declaration_id', c.declaration_id, 'declaration_no', d.declaration_no, 'regime', d.regime, 'currency', c.currency, 'needed', c.needed, 'covered', c.covered,
        'unsecured', greatest(0, c.needed - c.covered), 'other_currency', c.other_currency) order by greatest(0, c.needed - c.covered) desc, d.declaration_no) from cst.fn_obligation_cover(v_t) c join cst.declaration d on d.id = c.declaration_id), '[]'));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_rcv_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id();
begin
  perform public.fn_need_module('CST');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not ops.fn_may('DUTY', 'SEE') then raise exception 'This page is for the Logistics Manager, admins and people whose work role opens it.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'on', jsonb_build_object('CST', public.fn_module_on(v_t, 'CST'), 'DRW', public.fn_module_on(v_t, 'DRW'), 'EDF', public.fn_module_on(v_t, 'EDF'), 'FNL', public.fn_module_on(v_t, 'FNL')),
    'two_people', coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true),
    'notice_days', coalesce((select to_jsonb(s.notice_days) from cst.compliance_setting s where s.tenant_id = v_t), '[30, 7, 1]'), 'organization', v_t, 'me', auth.uid(), 'is_admin', public.is_platform_admin(),
    'guarantees', coalesce((select jsonb_agg(to_jsonb(g) - 'tenant_id' - 'created_by' - 'created_at' - 'updated_at' || jsonb_build_object('last_day', x.last_day, 'used', x.used, 'replaced_with', (select q.guarantee_no from cst.guarantee q where q.id = g.replaced_by), 'papers', cst.fn_papers(g.id),
        'waits', (select jsonb_build_object('id', q.id, 'kind', q.move ->> 'kind', 'amount', nullif(q.move ->> 'amount', '')::numeric, 'reference', q.move ->> 'reference', 'mine', q.prepared_by = auth.uid(), 'by', (select u.full_name from public.users u where u.id = q.prepared_by)) from cst.guarantee_request q where q.guarantee_id = g.id and q.status = 'PROPOSED'),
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
    'trademark_rates', coalesce((select jsonb_agg(to_jsonb(r) - 'created_at' || jsonb_build_object('regulation', s.regulation, 'article', s.article, 'confirmed', cst.fn_source_confirmed(s.id)) order by r.exports_from nulls first) from cst.trademark_rate r join cst.reg_source s on s.id = r.source_id), '[]'), 'deadlines', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'what', x.what, 'due', x.due, 'days_left', x.due - current_date,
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
        left join (select g.currency, sum(g.amount) filter (where coalesce(x.last_day, current_date) >= current_date) as total, sum(x.used) as used, sum(x.used) filter (where x.last_day < current_date) as expired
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

select public.fn_app_change_note('Temporary admission', 'Duty and VAT of goods under temporary admission stay suspended until a letter of the Industrial Control Authority (accepted figures on /customs/ica) covers what the export used, waste included. Without the letter, for a material that is not in it, or above its figures nothing is discharged, and the guarantee of the import declaration is not released for it. DUTY AND VAT OWED (/customs/obligations), GUARANTEES (/customs/claims) and the report TEMPORARY ADMISSION show what waits.');
