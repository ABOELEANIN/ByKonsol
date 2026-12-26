-- Release 37 (programme V7.1, section 16). One production order may use the same material from several imports. Which part of the accepted quantity belongs to which
-- import is written down and approved by a second person before anything counts as too much. Until now it followed from what was used, and nobody had approved that.

create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. The approved shares ---------------------------------------------------------------------------------------------------------------------------
create table cst.order_share (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  order_id uuid not null,
  order_no text not null,
  site_code text,
  product text not null,
  material text not null,
  finished_on date not null,
  version integer not null check (version > 0),
  method text not null check (method in ('LINES', 'PROPORTION')),
  norm_id uuid not null references cst.norm (id),
  produced numeric(28,10) not null,
  accepted numeric(28,10) not null check (accepted > 0),
  uom text,
  basis text not null check (length(trim(basis)) between 1 and 2000),
  reference text not null check (length(trim(reference)) between 1 and 200),
  residual numeric(28,10) not null default 0,
  status text not null default 'PROPOSED' check (status in ('PROPOSED', 'APPROVED', 'REFUSED', 'TAKEN_BACK', 'REPLACED')),
  prepared_by uuid default auth.uid(),
  decided_by uuid,
  decided_at timestamptz,
  decided_why text check (length(decided_why) <= 2000),
  created_at timestamptz not null default now(),
  unique (order_id, material, version)
);
comment on table cst.order_share is '[Shares of imports in production orders|Customs|order_no|order_no,product,material,version,method,accepted,status] How the accepted quantity of one finished production order is divided among the imports that its material came from, on which paper, and who approved it. LINES: a quantity for each import. PROPORTION: by weights that are written down.';
comment on column cst.order_share.residual is 'What rounding to 6 places left over. It is in the quantity of the import with the greatest weight.';
create unique index ux_order_share_proposed on cst.order_share (order_id, material) where status = 'PROPOSED';
create unique index ux_order_share_approved on cst.order_share (order_id, material) where status = 'APPROVED';
create index ix_order_share_tenant on cst.order_share (tenant_id, finished_on);
create index ix_order_share_norm on cst.order_share (norm_id);

create table cst.order_share_line (
  id bigint generated always as identity primary key,
  share_id uuid not null references cst.order_share (id),
  tenant_id uuid not null references core.organizations (organization_id),
  line_id uuid references cst.declaration_line (id),
  lot_no text,
  source text not null generated always as (coalesce(line_id::text, 'lot ' || lot_no)) stored,
  weight numeric(28,10) check (weight > 0),
  qty numeric(28,10) not null check (qty >= 0),
  used numeric(28,10) not null,
  unique (share_id, source)
);
comment on table cst.order_share_line is '[Imports in shared production orders|Customs|source|lot_no,weight,qty,used] The accepted quantity of one import line, or of one lot without an import, in a production order that used several. Only added to.';
create index ix_order_share_line_line on cst.order_share_line (line_id);
create index ix_order_share_line_tenant on cst.order_share_line (tenant_id);
create trigger trg_10_append_only before update or delete on cst.order_share_line for each row execute function goods_services.guard_append_only();

do $$
declare t text;
begin
  foreach t in array array['order_share', 'order_share_line'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;

-- 2. The reconciliation takes the approved share ------------------------------------------------------------------------------------------------------
/* The accepted quantity of an order is one number for the whole material. With one source it is the number of that source. With several, and one of them under customs, the approved share says
   what each may have; inside a source it still follows the use of its lots. A share counts while the accepted figures, the quantity made and the sources are those it was approved for. */
select pg_temp.splice('cst.fn_year_orders(uuid, date, date)', $a$round(f3.gross * s.share, 10) as acc, cst.fn_lot_regime($a$, $b$round(f3.gross * s.share, 10) as acc, f3.gross as whole, coalesce(g.declaration_line_id::text, 'lot ' || s.lot_no, '') as src, cst.fn_lot_regime($b$);
select pg_temp.splice('cst.fn_year_orders(uuid, date, date)', $a$    d as (select a.*, case when a.no_norm or a.not_in then null else greatest(0, a.used - coalesce(a.acc, 0)) end as over, case when a.no_norm or a.not_in then null when$a$, $b$    mixed as (select a.order_id, a.item_code, max(a.norm::text)::uuid as norm, max(a.made) as made, max(a.whole) as whole, array_agg(distinct a.src order by a.src) as srcs from a where a.done and a.used > 0 and a.whole is not null group by 1, 2 having count(distinct a.src) > 1 and bool_or(a.reg <> 'HOME_USE')),
    agreed as (select m.order_id, m.item_code, h.id from mixed m left join cst.order_share h on h.order_id = m.order_id and h.material = m.item_code and h.status = 'APPROVED' and h.norm_id = m.norm and h.produced = round(m.made, 10) and h.accepted = round(m.whole, 10)
      and m.srcs = (select array_agg(l.source order by l.source) from cst.order_share_line l where l.share_id = h.id)),
    c as (select a.order_id, a.item_code, a.stage, a.lot_no, k.item_code is not null and k.id is null and a.used > 0 as no_share, case when k.item_code is null then a.acc when k.id is null then null else coalesce(round(l.qty * a.used / nullif(sum(a.used) over (partition by a.order_id, a.item_code, a.src), 0), 10), 0) end as acc
      from a left join agreed k on k.order_id = a.order_id and k.item_code = a.item_code left join cst.order_share_line l on l.share_id = k.id and l.source = a.src),
    e as (select a.order_id, a.no, a.done, a.ended, a.site, a.prod, a.item_code, a.stage, a.lot_no, a.reg, a.dline, a.norm, a.made, a.opening, a.issued, a.added, a.returned, a.content, a.closing, a.scrap, a.waste, a.loss, a.by_product, a.other_out, a.unexplained, a.std, a.sub, a.used, a.no_norm, a.not_in, a.no_lot, c.acc, c.no_share
      from a join c on (c.order_id, c.item_code, c.stage, c.lot_no) is not distinct from (a.order_id, a.item_code, a.stage, a.lot_no)),
    d as (select a.*, case when a.no_norm or a.not_in or a.no_share then null else greatest(0, a.used - coalesce(a.acc, 0)) end as over, case when a.no_norm or a.not_in or a.no_share then null when$b$);
select pg_temp.splice('cst.fn_year_orders(uuid, date, date)', $a$ else 0 end as under from a),$a$, $b$ else 0 end as under from e a),$b$);
select pg_temp.splice('cst.fn_year_orders(uuid, date, date)', $a$case when d.over > 0 then 'OVER_ACCEPTED' end,$a$, $b$case when d.no_share then 'NO_SHARE' end, case when d.over > 0 then 'OVER_ACCEPTED' end,$b$);
alter table cst.exposure drop constraint exposure_kind_check, add constraint exposure_kind_check check (kind in ('EXCESS', 'NO_ACCEPTANCE', 'NOT_IN_ACCEPTANCE', 'NOT_EXPLAINED', 'NO_LOT', 'NO_DECLARATION', 'NO_DUTY', 'NO_SHARE'));

-- the orders that need a share, with what each source gave
create function cst.fn_mixed_orders(p_tenant uuid, p_from date, p_to date)
returns table (order_id uuid, order_no text, finished_on date, site_code text, product text, material text, uom text, norm_id uuid, produced numeric, accepted numeric, open boolean, sources jsonb) language sql stable set search_path = '' as $$
  with o as (select y.*, coalesce(y.line_id::text, 'lot ' || y.lot_no, '') as src from cst.fn_year_orders(p_tenant, p_from, p_to) y where y.actual > 0 and y.norm_id is not null and not 'NOT_IN_ACCEPTANCE' = any (y.flags)),
    s as (select o.order_id, o.material, o.src, o.line_id, string_agg(distinct o.lot_no, ', ' order by o.lot_no) as lots, max(o.regime) as regime, bool_or(o.regime <> 'HOME_USE') as watched, sum(o.actual) as used from o group by 1, 2, 3, 4),
    k as (select s.order_id, s.material, jsonb_agg(jsonb_build_object('source', s.src, 'line_id', s.line_id, 'lot_no', s.lots, 'regime', s.regime, 'used', s.used, 'declaration_no', h.declaration_no, 'line_no', l.line_no, 'registered_on', h.lodged_at::date) order by h.lodged_at nulls last, s.src) as sources
      from s left join cst.declaration_line l on l.id = s.line_id left join cst.declaration h on h.id = l.declaration_id group by 1, 2 having count(*) > 1 and bool_or(s.watched)),
    m as (select o.order_id, o.material, max(o.order_no) as no, max(o.finished_on) as day, max(o.site_code) as site, max(o.product) as product, max(o.norm_id::text)::uuid as norm, max(o.produced) as made, bool_or('NO_SHARE' = any (o.flags)) as open from o group by 1, 2)
  select m.order_id, m.no, m.day, m.site, m.product, m.material, i.base_uom::text, m.norm, m.made, q.gross, m.open, k.sources
  from k join m on m.order_id = k.order_id and m.material = k.material left join goods_services.goods_services i on i.organization_uid = core.tenant_org(p_tenant) and i.item_code = m.material
    cross join lateral (select sum(g.gross) as gross from cst.norm n join cst.norm_line l on l.norm_id = n.id and l.item_code = m.material cross join lateral cst.fn_norm_need(core.tenant_org(p_tenant), l, n.basis_qty, m.made) g where n.id = m.norm) q
$$;
revoke all on function cst.fn_mixed_orders(uuid, date, date) from public, anon, authenticated;

-- 3. Writing a share down and approving it --------------------------------------------------------------------------------------------------------------
create function cst.fn_share_order(p_tenant uuid, p_order uuid, p_material text) returns table (order_no text, finished_on date, site_code text, product text, uom text, norm_id uuid, produced numeric, accepted numeric, sources jsonb) language plpgsql stable set search_path = '' as $$
declare v_day date;
begin
  select m.finished_on into v_day from cst.fn_made(p_tenant) m where m.order_id = p_order;
  if v_day is null then raise exception 'This production order is not finished'; end if;
  if exists (select 1 from cst.fiscal_year y where y.tenant_id = p_tenant and y.status = 'CLOSED' and v_day between y.starts_on and y.ends_on) then raise exception 'This fiscal year is closed. Reopen it first, with a reason.'; end if;
  return query select x.order_no, x.finished_on, x.site_code, x.product, x.uom, x.norm_id, x.produced, round(x.accepted, 10), x.sources from cst.fn_mixed_orders(p_tenant, v_day, v_day) x where x.order_id = p_order and x.material = p_material;
  if not found then raise exception 'This order did not use the material from several imports'; end if;
end $$;
revoke all on function cst.fn_share_order(uuid, uuid, text) from public, anon, authenticated;

create function public.fn_fyr_shares(p_from date, p_to date) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('ICA', 'CST');
  v_t := cst.fn_manager_tenant();
  return coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('figures', (select n.norm_no || ' v' || n.version from cst.norm n where n.id = x.norm_id), 'shares', coalesce((select jsonb_agg(to_jsonb(h) - 'tenant_id' - 'prepared_by' - 'decided_by' || jsonb_build_object('day', h.created_at::date, 'papers', cst.fn_papers(h.id),
      'by', (select u.full_name from public.users u where u.id = h.prepared_by), 'decider', (select u.full_name from public.users u where u.id = h.decided_by),
      'lines', (select jsonb_agg(jsonb_build_object('source', l.source, 'weight', l.weight, 'qty', l.qty, 'used', l.used) order by l.id) from cst.order_share_line l where l.share_id = h.id)) order by h.version desc)
    from cst.order_share h where h.order_id = x.order_id and h.material = x.material), '[]')) order by x.open desc, x.finished_on, x.order_no, x.material) from cst.fn_mixed_orders(v_t, p_from, p_to) x), '[]');
end $$;

create function public.fn_fyr_share_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_order uuid := nullif(p ->> 'order_id', '')::uuid; v_mat text := p ->> 'material'; v_method text := p ->> 'method'; o record; v_id uuid; v_sum numeric; v_rest numeric; v_first text; v_n integer;
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_manager_tenant();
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
end $$;

create function public.fn_fyr_share_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; h cst.order_share; o record; v_action text := p ->> 'action'; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000);
begin
  perform public.fn_need_module('ICA');
  v_t := cst.fn_manager_tenant();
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
end $$;
revoke all on function public.fn_fyr_shares(date, date), public.fn_fyr_share_save(jsonb), public.fn_fyr_share_step(jsonb) from public, anon;
grant execute on function public.fn_fyr_shares(date, date), public.fn_fyr_share_save(jsonb), public.fn_fyr_share_step(jsonb) to authenticated;

-- 4. Nothing is final without it --------------------------------------------------------------------------------------------------------------------------
select pg_temp.splice('public.fn_exp_answer_save(jsonb)', $a$  if nullif(trim(p ->> 'reference'), '') is null then$a$, $b$  if e.kind = 'NO_SHARE' then raise exception 'Only an approved share of the imports answers this, and then a new version of the report'; end if;
  if nullif(trim(p ->> 'reference'), '') is null then$b$);
select pg_temp.splice('public.fn_fyr_step(jsonb)', $a$    perform cst.fn_two_people(v_t, r.prepared_by);$a$, $b$    if exists (select 1 from cst.yearly_line l where l.report_id = r.id and 'NO_SHARE' = any (l.flags)) then raise exception 'Production orders with several imports have no approved shares. Approve them and prepare a new version of the report.'; end if;
    perform cst.fn_two_people(v_t, r.prepared_by);$b$);
alter table cst.paper drop constraint paper_about_check, add constraint paper_about_check check (about in ('NORM', 'IDA_LICENCE', 'IDA_NEED', 'IDA_CONTENT', 'REGIME_MOVE', 'YEARLY_REPORT', 'SETTLEMENT', 'COST_ADJUSTMENT', 'EXPOSURE_ANSWER', 'GUARANTEE', 'ORDER_SHARE'));
select pg_temp.splice('public.fn_cst_paper_save(jsonb)', $a$      when 'GUARANTEE' then$a$, $b$      when 'ORDER_SHARE' then exists (select 1 from cst.order_share n where n.id = v_of and n.tenant_id = v_t)
      when 'GUARANTEE' then$b$);
select pg_temp.splice('ops.fn_waiting(uuid)', $a$    union all select 'ICA', 'YEAR',$a$, $b$    union all select 'ICA', 'SHARE', h.id::text, concat_ws(' · ', h.order_no, h.material, h.version), null, null, h.prepared_by, h.created_at, '/customs/yearly', 'APPROVE', 'REFUSE' from cst.order_share h where h.tenant_id = p_tenant and h.status = 'PROPOSED'
    union all select 'ICA', 'YEAR',$b$);
select pg_temp.splice('public.fn_approval_decide(jsonb)', $a$    when 'YEAR' then$a$, $b$    when 'SHARE' then perform public.fn_fyr_share_step(v_step);
    when 'YEAR' then$b$);

select public.fn_app_change_note('Customs', 'YEARLY RECONCILIATION (/customs/yearly) has the tab SHARED ORDERS: when one production order used the same material from several imports, you write down which part of the accepted quantity belongs to which import, as quantities or in proportion, add the paper, and a second person approves it. Without it nothing of the order counts as too much or too little, and the yearly report cannot be approved.');
