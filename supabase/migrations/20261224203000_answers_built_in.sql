-- What the owner answered on 24 December 2026 about the rules of customs: extra months stand on a decree or an approval, a committee of
-- customs checks goods that are exported again, and a shortage in a free zone is accepted only with its paper (programme V5.0).

-- 1. Extra months for a lot --------------------------------------------------------------------------------------------------------------
-- Rows are only added. One that was wrong is taken back by a second row with the months below 0, so every sum of months stays right.
alter table goods_services.lot_period_extension add column reverses_id bigint;
alter table goods_services.lot_period_extension drop constraint lot_period_extension_months_check;
alter table goods_services.lot_period_extension add constraint lot_period_extension_months_check check (case when reverses_id is null then months > 0 else months < 0 end);
alter table goods_services.lot_period_extension add constraint lot_period_extension_reverses_fkey foreign key (organization_uid, reverses_id) references goods_services.lot_period_extension (organization_uid, id);
create unique index lot_period_extension_reverses_key on goods_services.lot_period_extension (organization_uid, reverses_id) where reverses_id is not null;
comment on column goods_services.lot_period_extension.reverses_id is 'The row that this one takes back; its months are below 0.';
comment on column goods_services.lot_period_extension.reference is 'Number of the decree of the Minister of Finance (drawback) or of the approval of customs (temporary admission); for a row that takes another one back, the reason.';
-- written only by the functions below, which ask for the paper
revoke insert, update, delete on goods_services.lot_period_extension from public, anon, authenticated;

-- The lots whose period can be longer: temporary admission, and materials whose duty was paid
create function cst.fn_extendable(p_tenant uuid)
returns table (item_code text, lot_no text, scheme_code text, kind text, law_day date, most integer, more integer)
language sql stable security invoker set search_path to ''
as $$
  with x as (
    select b.item_code, b.lot_no, s.scheme_code, s.kind, b.customs_release_date as start_on, s.period_months, s.period_days, s.max_extension_months
    from goods_services.custody_balance b join goods_services.entitlement_scheme s on s.scheme_code = b.ta_scheme and s.effective_from <= b.customs_release_date and (s.effective_to is null or s.effective_to >= b.customs_release_date)
    where b.organization_uid = core.tenant_org(p_tenant) and b.customs_regime = 'TEMPORARY_ADMISSION' and b.deadline is not null
    union all
    select z.item_code, z.lot_no, s.scheme_code, s.kind, d.released_at::date, s.period_months, s.period_days, s.max_extension_months
    from cst.fn_drawback(p_tenant) w join cst.declaration_line l on l.id = w.line_id join cst.declaration d on d.id = l.declaration_id
    join goods_services.lot z on z.organization_uid = core.tenant_org(p_tenant) and z.declaration_line_id = l.id
    join lateral (select e.* from goods_services.entitlement_scheme e where e.kind = 'DRAWBACK' and e.scheme_code like d.country_code || '-%' and e.effective_from <= d.released_at::date
      and (e.effective_to is null or e.effective_to >= d.released_at::date) order by e.effective_from desc limit 1) s on true
    where w.last_day is not null)
  select x.item_code, x.lot_no, x.scheme_code, x.kind, (x.start_on + make_interval(months => coalesce(x.period_months, 0), days => coalesce(x.period_days, 0)))::date, x.max_extension_months,
    coalesce((select sum(e.months) from goods_services.lot_period_extension e where e.organization_uid = core.tenant_org(p_tenant) and e.item_code = x.item_code and e.lot_no = x.lot_no), 0)::int
  from x where x.max_extension_months > 0
$$;

create function public.fn_rcv_extensions()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'lots', coalesce((select jsonb_agg(jsonb_build_object('item_code', x.item_code, 'lot_no', x.lot_no, 'kind', x.kind, 'left', x.most - x.more, 'last_day', (x.law_day + make_interval(months => x.more))::date) order by x.law_day, x.item_code, x.lot_no)
      from cst.fn_extendable(v_t) x), '[]'),
    'extensions', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'item_code', e.item_code, 'lot_no', e.lot_no, 'kind', (select s.kind from goods_services.entitlement_scheme s where s.scheme_code = e.scheme_code limit 1),
        'months', e.months, 'approved_on', e.approved_on, 'reference', e.reference, 'undone', r.id is not null, 'why', r.reference) order by e.id desc)
      from goods_services.lot_period_extension e left join goods_services.lot_period_extension r on r.organization_uid = e.organization_uid and r.reverses_id = e.id
      where e.organization_uid = core.tenant_org(v_t) and e.reverses_id is null), '[]'));
end $$;

create function public.fn_rcv_extension_save(p jsonb)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); x record; v_months numeric := nullif(p ->> 'months', '')::numeric; v_day date := nullif(p ->> 'approved_on', '')::date;
  v_ref text := nullif(trim(p ->> 'reference'), ''); v_id bigint;
begin
  select * into x from cst.fn_extendable(v_t) y where y.item_code = p ->> 'item_code' and y.lot_no = p ->> 'lot_no';
  if x.lot_no is null then raise exception 'Choose a lot whose period can be longer'; end if;
  if coalesce(v_months, 0) <= 0 or v_months <> trunc(v_months) then raise exception 'Enter whole months, 1 or more'; end if;
  if v_day is null or v_ref is null then
    if x.kind = 'DRAWBACK' then raise exception 'Enter the number and the day of the decree of the Minister of Finance'; end if;
    raise exception 'Enter the number and the day of the approval of customs';
  end if;
  if v_day > current_date then raise exception 'The day cannot be in the future'; end if;
  if length(v_ref) > 200 then raise exception 'Use at most 200 characters'; end if;
  if v_months > x.most - x.more then raise exception 'The law allows % more months for lot %', x.most - x.more, x.lot_no using errcode = '23514'; end if;
  insert into goods_services.lot_period_extension (organization_uid, item_code, lot_no, scheme_code, months, approved_on, reference)
    values (v_co, x.item_code, x.lot_no, x.scheme_code, v_months::int, v_day, v_ref) returning id into v_id;
  return v_id;
end $$;

create function public.fn_rcv_extension_undo(p_id bigint, p_note text)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); e goods_services.lot_period_extension; v_id bigint;
begin
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  select x.* into e from goods_services.lot_period_extension x where x.organization_uid = core.tenant_org(v_t) and x.id = p_id and x.reverses_id is null;
  if e.id is null then raise exception 'Not found'; end if;
  insert into goods_services.lot_period_extension (organization_uid, item_code, lot_no, scheme_code, months, approved_on, reference, reverses_id)
    values (e.organization_uid, e.item_code, e.lot_no, e.scheme_code, -e.months, e.approved_on, left(trim(p_note), 200), e.id) returning id into v_id;
  return v_id;
exception when unique_violation then raise exception 'This was already taken back';
end $$;
-- months that a claim for duty back stands on cannot be taken back
create trigger trg_70_claims_hold after insert on goods_services.lot_period_extension for each row when (new.reverses_id is not null) execute function cst.trg_claims_hold();

-- 2. A shortage in a free zone -----------------------------------------------------------------------------------------------------------
alter table cst.custody_count
  add column accepted_as text check (accepted_as in ('LOSS_REPORT', 'EVAPORATION')),
  add column accepted_qty numeric(28, 10) check (accepted_qty > 0),
  add column accepted_pct numeric(9, 4) check (accepted_pct > 0 and accepted_pct <= 100),
  add column accepted_ref text check (length(trim(accepted_ref)) between 1 and 200),
  add constraint custody_count_accepted_check check (case when accepted_as is null then num_nonnulls(accepted_qty, accepted_pct, accepted_ref) = 0
    else num_nonnulls(accepted_qty, accepted_ref) = 2 and (accepted_as = 'LOSS_REPORT') = (accepted_pct is not null) end);
comment on column cst.custody_count.accepted_as is 'Why a shortage in a free zone is free of duty: LOSS_REPORT = the share of loss in a report of the Industrial Control Authority, EVAPORATION = goods that evaporate. Empty = duty is due on the whole shortage.';
comment on column cst.custody_count.accepted_qty is 'How much of the shortage the paper covers, entered by the person who read it.';
comment on column cst.custody_count.accepted_pct is 'Share of loss as it stands in the report; the app works nothing out from it.';
comment on column cst.custody_count.accepted_ref is 'Number of the report or of the paper.';

create or replace function public.fn_zone_period_lines(p_period uuid)
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare p cst.custody_period;
begin
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  select * into p from cst.custody_period where id = p_period and tenant_id = public.current_tenant_id();
  if p.id is null then raise exception 'Period not found'; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('uom', g.base_uom, 'description', g.description, 'in_store', w.in_store, 'in_work', w.in_work, 'in_products', w.in_products, 'waste', w.waste,
      'accepted_as', a.accepted_as, 'accepted_qty', a.accepted_qty, 'accepted_pct', a.accepted_pct, 'accepted_ref', a.accepted_ref, 'duty_each', v.value * v.rate_pct / 100, 'currency', v.currency) order by x.item_code, x.lot_no) from (
      select l.item_code, l.lot_no, l.opening, l.received, l.used, l.released, l.destroyed, l.book, c.counted, c.reason
        from cst.fn_custody_ledger(p.tenant_id, p.regime, p.first_day, p.last_day) l
        left join cst.custody_count c on c.period_id = p.id and c.item_code = l.item_code and c.lot_no = l.lot_no where p.status = 'OPEN'
      union all
      select c.item_code, c.lot_no, c.opening, c.received, c.used, c.released, c.destroyed, c.book, c.counted, c.reason from cst.custody_count c where c.period_id = p.id and p.status = 'CLOSED') x
    left join cst.custody_count a on a.period_id = p.id and a.item_code = x.item_code and a.lot_no = x.lot_no
    left join lateral cst.fn_lot_value(core.tenant_org(p.tenant_id), x.item_code, x.lot_no, 1) v on p.regime = 'FREE_ZONE'
    left join cst.fn_zone_places(p.tenant_id, p.regime, p.last_day) w on p.regime in ('FREE_ZONE', 'ECONOMIC_ZONE') and w.item_code = x.item_code and w.lot_no = x.lot_no
    left join goods_services.goods_services g on g.organization_uid = core.tenant_org(p.tenant_id) and g.item_code = x.item_code), '[]');
end $$;

-- What a person entered about the shortage of one lot; without it the whole shortage bears duty
create function cst.fn_shortage_save(p_period uuid, p_regime text, x jsonb)
returns void
language plpgsql security invoker set search_path to ''
as $$
declare v_as text := nullif(x ->> 'accepted_as', ''); v_qty numeric := nullif(x ->> 'accepted_qty', '')::numeric; v_pct numeric := nullif(x ->> 'accepted_pct', '')::numeric; v_ref text := nullif(trim(x ->> 'accepted_ref'), '');
begin
  if v_as is not null then
    if p_regime <> 'FREE_ZONE' then raise exception 'Only a shortage in a free zone can be accepted here'; end if;
    if v_as not in ('LOSS_REPORT', 'EVAPORATION') then raise exception 'Choose why the shortage is accepted'; end if;
    if coalesce(v_qty, 0) <= 0 then raise exception 'Lot %: enter how much of the shortage is accepted', x ->> 'lot_no'; end if;
    if v_ref is null then raise exception 'Lot %: enter the number of the paper', x ->> 'lot_no'; end if;
    if v_as = 'LOSS_REPORT' and (coalesce(v_pct, 0) <= 0 or v_pct > 100) then raise exception 'Lot %: enter the share of loss in the report, up to 100 %%', x ->> 'lot_no'; end if;
  end if;
  update cst.custody_count set accepted_as = v_as, accepted_qty = case when v_as is not null then v_qty end, accepted_pct = case when v_as = 'LOSS_REPORT' then v_pct end, accepted_ref = case when v_as is not null then v_ref end
    where period_id = p_period and item_code = x ->> 'item_code' and lot_no = x ->> 'lot_no';
end $$;

do $$
declare f text; a text; b text;
begin
  -- the counts of a period keep what was entered about a shortage
  f := pg_get_functiondef('public.fn_zone_period_save(jsonb)'::regprocedure);
  a := 'on conflict (period_id, item_code, lot_no) do update set counted = excluded.counted, reason = excluded.reason;';
  if position(a in f) = 0 then raise exception 'fn_zone_period_save has changed'; end if;
  execute replace(f, a, a || E'\n    perform cst.fn_shortage_save(v_id, c.regime, x);');
  -- a paper never covers more than what is missing
  f := pg_get_functiondef('public.fn_zone_period_close(uuid, text)'::regprocedure);
  a := 'select l.*, n.counted, n.reason from'; b := 'raise exception ''Lot %: enter the reason of the difference'', r.lot_no;';
  if position(a in f) = 0 or position(b in f) = 0 then raise exception 'fn_zone_period_close has changed'; end if;
  execute replace(replace(f, a, 'select l.*, n.counted, n.reason, n.accepted_qty from'), b,
    b || E'\n    elsif r.accepted_qty > r.book - r.counted then raise exception ''Lot %: more is accepted than is missing'', r.lot_no;');
  -- goods that are exported again are checked by a committee
  f := pg_get_functiondef('public.fn_rcv_return_save(jsonb)'::regprocedure);
  a := 'Enter the day and the number of the paper with which customs checked the goods';
  if position(a in f) = 0 then raise exception 'fn_rcv_return_save has changed'; end if;
  execute replace(f, a, 'Enter the day and the number of the report of the customs committee that checked the goods');
end $$;
comment on column cst.return_export.check_ref is 'Number of the report of the customs committee that checked that these are the same goods.';

-- 3. What the sources say about it -------------------------------------------------------------------------------------------------------
-- Only the notes change: that a source is confirmed is written by a person, never by a migration.
update cst.reg_source s set note = concat_ws(' ', s.note, x.more), updated_at = now()
from (values ('DRW', '36', 'Customs Law 207 of 2020', 'Answer of the owner, 24 December 2026: the extra months are granted by the Minister of Finance with a formal decree. The app asks for its number and day.'),
    ('DRW', '37', 'Customs Law 207 of 2020', 'Answer of the owner, 24 December 2026: a committee of customs checks the goods. The app asks for its report.'),
    ('FZN', null, 'Free zones: shortages and movements', 'Answer of the owner, 24 December 2026: a shortage is accepted up to the share of loss in a report of the Industrial Control Authority, or for goods that evaporate.'),
    ('EZN', '20-21', 'Law 83 of 2002 on economic zones, executive regulation', 'Answer of the owner, 24 December 2026: manufacturing and operating cost do not count.')) x (module, article, regulation, more)
where s.module = x.module and s.article is not distinct from x.article and s.regulation = x.regulation and s.verified_on is null and s.note not like '%24 December 2026: %';
update cst.valuation_rule r set note = 'Manufacturing and operating cost are left out: answer of the owner, 24 December 2026.', updated_at = now()
where r.regime = 'ECONOMIC_ZONE' and not r.with_costs and r.note like 'Nothing was read about manufacturing%';

-- 4. Rights ------------------------------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where (n.nspname = 'cst' and p.proname in ('fn_extendable', 'fn_shortage_save')) or (n.nspname = 'public' and p.proname in ('fn_rcv_extensions', 'fn_rcv_extension_save', 'fn_rcv_extension_undo')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text ~ 'fn_rcv_' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;
