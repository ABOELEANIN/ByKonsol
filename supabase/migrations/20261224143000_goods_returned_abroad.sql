-- Duty back for foreign goods that are exported again unchanged (Customs Law 207 of 2020, article 37), beside the duty back for materials
-- in exported products (article 36). It has its own condition, its own proof and its own last day, counted from the payment of the duty.

-- 1. The rule ----------------------------------------------------------------------------------------------------------------------------
alter table goods_services.entitlement_scheme add column return_months integer check (return_months is null or return_months > 0 and kind = 'DRAWBACK');
comment on column goods_services.entitlement_scheme.return_months is 'Months after the payment of the duty in which goods that are exported again unchanged get it back; empty = no such rule is known.';
update goods_services.entitlement_scheme set return_months = 12 where scheme_code = 'EG-DRW' and return_months is null;
update cst.reg_source set says = 'Duty paid on foreign goods is paid back when they are exported again within one year of the payment: goods that have no local equivalent and whose identity was checked, and goods that were rejected for good.',
  note = 'English translation by a law firm. In the app: goods_services.entitlement_scheme.return_months of the scheme EG-DRW.', updated_at = now()
  where module = 'DRW' and article = '37' and regulation = 'Customs Law 207 of 2020' and verified_on is null;

-- 2. What was exported again -------------------------------------------------------------------------------------------------------------
-- The quantity and the day are in goods_services.custody_release, which takes them out of the lot. Here is what the duty back needs besides.
create table cst.return_export (
  release_id bigint primary key references goods_services.custody_release (release_id),
  tenant_id uuid not null references core.organizations (organization_id),
  declaration_line_id uuid not null references cst.declaration_line (id),
  reason text not null check (reason in ('NO_LOCAL_EQUIVALENT', 'REJECTED')),
  checked_on date not null,
  check_ref text not null check (length(trim(check_ref)) between 1 and 200),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.return_export is 'Imported goods that left the country again unchanged: the export line, why the duty comes back, and the paper of customs on their identity. Only added to; taken back by a reversal in goods_services.custody_release.';
comment on column cst.return_export.declaration_line_id is 'The line of the export declaration that the goods left with.';
create index ix_return_export_tenant on cst.return_export (tenant_id);
create index ix_return_export_line on cst.return_export (declaration_line_id);
create trigger trg_10_append_only before update or delete on cst.return_export for each row execute function goods_services.guard_append_only();
alter table cst.return_export enable row level security;
revoke all on cst.return_export from public, anon, authenticated;
grant select on cst.return_export to authenticated;
create policy tenant_read on cst.return_export for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on cst.return_export as restrictive for select to authenticated using ((select public.fn_is_manager()));
select audit.fn_attach('cst.return_export'::regclass, '{}');

-- The last day to export the goods of an import line again, for lines whose duty was paid
create function cst.fn_return_rule(p_tenant uuid)
returns table (line_id uuid, last_day date)
language sql stable security invoker set search_path to ''
as $$
  select l.id, (d.paid_at::date + make_interval(months => s.return_months))::date
  from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id
  join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY' and t.paid_amount > 0
  join lateral (select e.return_months from goods_services.entitlement_scheme e where e.kind = 'DRAWBACK' and e.scheme_code like d.country_code || '-%' and e.effective_from <= d.paid_at::date
    and (e.effective_to is null or e.effective_to >= d.paid_at::date) order by e.effective_from desc limit 1) s on s.return_months is not null
  where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.regime in ('HOME_USE', 'DRAWBACK') and d.status in ('PAID', 'RELEASED')
$$;

-- Every return that still counts, with its lot, its import and its own last day
create function cst.fn_returns(p_tenant uuid)
returns table (release_id bigint, item_code text, lot_no text, qty numeric, import_line uuid, export_line uuid, last_day date, proven boolean)
language sql stable security invoker set search_path to ''
as $$
  select r.release_id, r.item_code, r.lot_no, r.qty, z.declaration_line_id, x.declaration_line_id, y.last_day,
    coalesce(e.status = 'RELEASED' and e.direction = 'EXPORT' and e.released_at::date <= y.last_day, false)
  from cst.return_export x join goods_services.custody_release r on r.release_id = x.release_id
  join goods_services.lot z on z.organization_uid = r.organization_uid and z.item_code = r.item_code and z.lot_no = r.lot_no
  join cst.declaration_line el on el.id = x.declaration_line_id join cst.declaration e on e.id = el.declaration_id
  left join cst.fn_return_rule(p_tenant) y on y.line_id = z.declaration_line_id
  where x.tenant_id = p_tenant and not exists (select 1 from goods_services.custody_release b where b.organization_uid = r.organization_uid and b.reverses_id = r.release_id)
$$;

-- 3. Record a return, and take it back ---------------------------------------------------------------------------------------------------
create function public.fn_rcv_return_save(p jsonb)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); v_co text := core.tenant_org(v_t); z goods_services.lot; l cst.declaration_line; v_no text; v_q numeric := nullif(p ->> 'qty', '')::numeric; v_left numeric; v_unit text;
  v_day date := cst.fn_day(p ->> 'released_on'); v_checked date := nullif(p ->> 'checked_on', '')::date; v_ref text := nullif(trim(p ->> 'check_ref'), ''); v_last date; v_id bigint;
begin
  if not public.fn_module_on(v_t, 'DRW') then raise exception 'This module is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  select * into z from goods_services.lot where organization_uid = v_co and item_code = p ->> 'item_code' and lot_no = p ->> 'lot_no' for update;
  select y.last_day into v_last from cst.fn_return_rule(v_t) y where y.line_id = z.declaration_line_id;
  if v_last is null then raise exception 'Choose a lot whose duty was paid'; end if;
  if coalesce(v_q, 0) <= 0 then raise exception 'Quantity must be more than 0'; end if;
  if coalesce(p ->> 'reason', '') not in ('NO_LOCAL_EQUIVALENT', 'REJECTED') then raise exception 'Choose why the duty comes back'; end if;
  if v_checked is null or v_ref is null then raise exception 'Enter the day and the number of the paper with which customs checked the goods'; end if;
  if v_checked > v_day then raise exception 'Customs checks the goods before they leave'; end if;
  if v_day < z.received_on then raise exception 'Lot % came in on %', z.lot_no, z.received_on; end if;
  if v_day > v_last then raise exception 'The last day to export these goods again was %', v_last; end if;
  select x.* into l from cst.declaration_line x join cst.declaration y on y.id = x.declaration_id where x.id = nullif(p ->> 'declaration_line_id', '')::uuid and y.tenant_id = v_t and y.direction = 'EXPORT' and y.status <> 'CANCELLED';
  if l.id is null then raise exception 'Choose the line of the export declaration'; end if;
  if l.item_code is distinct from z.item_code then raise exception 'The export line is for other goods: %', coalesce(l.item_code, '—'); end if;
  select g.base_uom into v_unit from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = z.item_code;
  if l.uom <> v_unit then raise exception 'The export line is in %, the lot in %', l.uom, v_unit; end if;
  select b.balance_qty into v_left from goods_services.custody_balance b where b.organization_uid = v_co and b.item_code = z.item_code and b.lot_no = z.lot_no;
  if v_q > v_left then raise exception 'Only % of % can be taken', trim_scale(greatest(v_left, 0)), z.lot_no using errcode = '23514'; end if;
  select d.declaration_no into v_no from cst.declaration d where d.id = l.declaration_id;
  insert into goods_services.custody_release (organization_uid, item_code, lot_no, reason, qty, released_on, declaration_ref, note)
    values (v_co, z.item_code, z.lot_no, 'RE_EXPORTED_AS_IS', v_q, v_day, v_no, nullif(trim(p ->> 'note'), '')) returning release_id into v_id;
  insert into cst.return_export (release_id, tenant_id, declaration_line_id, reason, checked_on, check_ref) values (v_id, v_t, l.id, p ->> 'reason', v_checked, v_ref);
  return v_id;
end $$;
comment on function public.fn_rcv_return_save(jsonb) is 'Goods of a lot that are exported again unchanged, for the duty back';

create function public.fn_rcv_return_undo(p_id bigint, p_note text)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); r goods_services.custody_release; v_id bigint;
begin
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  select c.* into r from goods_services.custody_release c join cst.return_export x on x.release_id = c.release_id where x.release_id = p_id and x.tenant_id = v_t;
  if r.release_id is null then raise exception 'Not found'; end if;
  insert into goods_services.custody_release (organization_uid, item_code, lot_no, kind, reverses_id, reason, qty, released_on, declaration_ref, note)
    values (r.organization_uid, r.item_code, r.lot_no, 'REVERSAL', r.release_id, r.reason, r.qty, current_date, r.declaration_ref, trim(p_note)) returning release_id into v_id;
  return v_id;
exception when unique_violation then raise exception 'This was already taken back';
end $$;
comment on function public.fn_rcv_return_undo(bigint, text) is 'Takes a recorded return of goods back; the lot gets its quantity again';

-- The page: what was exported again, the lots that still can be, and the export lines to choose from
create function public.fn_rcv_returns()
returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
declare v_t uuid := public.current_tenant_id(); v_co text;
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  v_co := core.tenant_org(v_t);
  return jsonb_build_object(
    'returns', coalesce((select jsonb_agg(jsonb_build_object('id', x.release_id, 'item_code', r.item_code, 'lot_no', r.lot_no, 'qty', r.qty, 'uom', g.base_uom, 'released_on', r.released_on, 'reason', x.reason, 'checked_on', x.checked_on,
        'check_ref', x.check_ref, 'note', r.note, 'import_no', i.declaration_no, 'export_no', e.declaration_no, 'export_line', el.line_no, 'last_day', y.last_day, 'proven', coalesce(y.proven, false),
        'by', (select u.full_name from public.users u where u.id = x.created_by), 'undone', y.release_id is null) order by x.release_id desc)
      from cst.return_export x join goods_services.custody_release r on r.release_id = x.release_id
      join goods_services.goods_services g on g.organization_uid = r.organization_uid and g.item_code = r.item_code
      join goods_services.lot z on z.organization_uid = r.organization_uid and z.item_code = r.item_code and z.lot_no = r.lot_no
      join cst.declaration_line il on il.id = z.declaration_line_id join cst.declaration i on i.id = il.declaration_id
      join cst.declaration_line el on el.id = x.declaration_line_id join cst.declaration e on e.id = el.declaration_id
      left join cst.fn_returns(v_t) y on y.release_id = x.release_id where x.tenant_id = v_t), '[]'),
    'lots', coalesce((select jsonb_agg(jsonb_build_object('item_code', b.item_code, 'lot_no', b.lot_no, 'left', b.balance_qty, 'uom', g.base_uom, 'import_no', d.declaration_no, 'last_day', y.last_day) order by y.last_day, b.item_code, b.lot_no)
      from cst.fn_return_rule(v_t) y join cst.declaration_line l on l.id = y.line_id join cst.declaration d on d.id = l.declaration_id
      join goods_services.custody_balance b on b.organization_uid = v_co and b.declaration_line_id = y.line_id and b.balance_qty > 0
      join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = b.item_code), '[]'),
    'exports', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'item_code', l.item_code, 'quantity', l.quantity, 'uom', l.uom) order by d.declaration_no desc, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = v_t and d.direction = 'EXPORT' and d.status <> 'CANCELLED' and l.item_code is not null), '[]'));
end $$;

-- 4. The functions that are there --------------------------------------------------------------------------------------------------------
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;
do $$
declare f regprocedure := 'cst.fn_drawback(uuid)';
begin
  -- the goods that left again unchanged come on top of what was used in products
  perform pg_temp.splice(f, '
  select l.id, l.paid_amount', ',
  back as (select r.import_line as id, sum(r.qty) as qty, sum(r.qty) filter (where r.proven) as proven from cst.fn_returns(p_tenant) r group by r.import_line)
  select l.id, l.paid_amount');
  perform pg_temp.splice(f, 'left join used u on u.id = l.id', 'left join used u on u.id = l.id left join back b on b.id = l.id
  cross join lateral (select least(1, coalesce((coalesce(u.proven, 0) + coalesce(b.proven, 0)) / nullif(s.qty, 0), 0)) as share) p');
  perform pg_temp.splice(f, 'least(1, coalesce(u.qty / nullif(s.qty, 0), 0)), least(1, coalesce(u.proven / nullif(s.qty, 0), 0)),', 'least(1, coalesce((coalesce(u.qty, 0) + coalesce(b.qty, 0)) / nullif(s.qty, 0), 0)), p.share,');
  perform pg_temp.splice(f, 'least(1, coalesce(u.proven / nullif(s.qty, 0), 0)) * coalesce(l.refund_pct', 'p.share * coalesce(l.refund_pct');

  -- an export line carries no more goods than it says
  perform pg_temp.splice('cst.fn_claims_hold(uuid)', 'declare r record;
begin
', 'declare r record;
begin
  select d.declaration_no, l.line_no, l.quantity, sum(x.qty) as qty into r from cst.fn_returns(p_tenant) x join cst.declaration_line l on l.id = x.export_line join cst.declaration d on d.id = l.declaration_id
    group by d.declaration_no, l.id, x.item_code having sum(x.qty) > coalesce(l.quantity, 0) or l.item_code is distinct from x.item_code limit 1;
  if found then
    raise exception ''Line % of export % carries %, but % of the goods of a lot are recorded as exported with it'', r.line_no, r.declaration_no, trim_scale(coalesce(r.quantity, 0)), trim_scale(r.qty) using errcode = ''23514'';
  end if;
');

  perform pg_temp.splice('cst.fn_export_uses(uuid,uuid)', 'union all select l.declaration_line_id, ''EDF'',', 'union all select r.export_line, ''DRW'', c.claim_no from cst.fn_returns(p_tenant) r join cst.claim_line l on l.declaration_line_id = r.import_line join cst.claim c on c.id = l.claim_id
      where c.module = ''DRW'' and c.status not in (''CANCELLED'', ''REJECTED'') and (p_line is null or r.export_line = p_line)
    union all select l.declaration_line_id, ''EDF'',');
  perform pg_temp.splice('cst.trg_pairs_hold()', 'where z.declaration_line_id = v_line and c.declaration_line_id is not null) x;', 'where z.declaration_line_id = v_line and c.declaration_line_id is not null
      union select r.export_line from cst.fn_returns(v_t) r where r.import_line = v_line) x;');

  perform pg_temp.splice('cst.fn_last_days(uuid)', 'union all select ''CLAIM'',', '-- goods that leave again unchanged: customs has to release the export by then
  union all select ''RETURN'', r.item_code || '' · '' || r.lot_no, r.last_day from cst.fn_returns(p_tenant) r join cst.declaration_line l on l.id = r.export_line join cst.declaration d on d.id = l.declaration_id
    where d.status <> ''RELEASED'' and r.last_day is not null
  union all select ''CLAIM'',');
  perform pg_temp.splice('cst.fn_last_days_tell(uuid)', 'when ''CLAIM'' then ''Claim''', 'when ''CLAIM'' then ''Claim'' when ''RETURN'' then ''Goods exported again: release by''');
  perform pg_temp.splice('public.fn_app_tables(text)', '    (''cst.last_day_notice'',', '    (''cst.return_export'', ''Goods exported again'', ''Customs'', ''release_id'', ''reason,checked_on,check_ref''),
    (''cst.last_day_notice'',');
end $$;

create trigger trg_70_claims_hold after insert on goods_services.custody_release for each row when (new.kind = 'REVERSAL') execute function cst.trg_claims_hold();
create trigger trg_70_claims_hold after insert on cst.return_export for each row execute function cst.trg_claims_hold();
create trigger trg_80_pairs_hold after insert on cst.return_export for each row execute function cst.trg_pairs_hold();

-- 5. Rights ------------------------------------------------------------------------------------------------------------------------------
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where (n.nspname = 'cst' and p.proname in ('fn_return_rule', 'fn_returns')) or (n.nspname = 'public' and p.proname in ('fn_rcv_return_save', 'fn_rcv_return_undo', 'fn_rcv_returns')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    if f::text ~ 'fn_rcv_' then execute format('grant execute on function %s to authenticated, service_role', f); end if;
  end loop;
end $$;
