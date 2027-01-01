set local lock_timeout = '3s';
-- Temporary admission goes down only after customs released it: settlement applications, goods with a subcontractor, and the drawback statement (docs/adr/0101).

create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %', p_fn; end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. Settlement applications --------------------------------------------------------------------------------------------------------------

create table cst.tad_release_start (id smallint primary key default 1 check (id = 1), since timestamptz not null);
comment on table cst.tad_release_start is '[Start of the customs release letters|Customs|id|since] What was used and accepted before this moment was settled under the earlier rule and needs no settlement application.';
insert into cst.tad_release_start (since) values (now());

create table cst.tad_application (id uuid primary key default gen_random_uuid(), tenant_id uuid not null references core.organizations (organization_id), status text not null default 'DRAFT' check (status in ('DRAFT', 'SUBMITTED', 'APPROVED', 'REFUSED', 'WITHDRAWN')),
  application_no text check (length(application_no) between 1 and 100), submitted_on date, paper_kind text check (paper_kind in ('RELEASE_LETTER', 'SETTLEMENT_REPORT')), paper_no text check (length(paper_no) between 1 and 100), decided_on date, statement_no text check (length(statement_no) between 1 and 100),
  reason text check (length(reason) <= 2000), note text check (length(note) <= 2000), prepared_by uuid default auth.uid(), submitted_by uuid, decided_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (status not in ('SUBMITTED', 'APPROVED', 'REFUSED') or application_no is not null and submitted_on is not null),
  check ((status = 'APPROVED') = (paper_kind is not null)), check ((paper_kind is null) = (paper_no is null)), check (status <> 'APPROVED' or decided_on >= submitted_on), check (paper_kind is distinct from 'SETTLEMENT_REPORT' or statement_no is not null));
comment on table cst.tad_application is '[Settlement applications|Customs|id|application_no,submitted_on,status,paper_no] An application to customs to settle goods under temporary admission. Only what customs released with its letter, or with its settlement report and the statement of the guarantee, leaves the open balance.';
comment on column cst.tad_application.paper_no is 'Number of the customs release letter or of the settlement report';
comment on column cst.tad_application.statement_no is 'Number of the guarantee statement that comes with a settlement report';
comment on column cst.tad_application.reason is 'Why it was refused, withdrawn or opened again';
create unique index ux_tad_application_no on cst.tad_application (tenant_id, lower(application_no)) where status <> 'WITHDRAWN';

create table cst.tad_application_export (application_id uuid not null references cst.tad_application (id) on delete cascade, declaration_id uuid not null references cst.declaration (id), tenant_id uuid not null references core.organizations (organization_id), primary key (application_id, declaration_id));
comment on table cst.tad_application_export is '[Exports of a settlement application|Customs|application_id,declaration_id|declaration_id] The export declarations of a settlement application, always whole ones.';
create index ix_tad_application_export on cst.tad_application_export (declaration_id);

create table cst.tad_application_line (id bigint generated always as identity primary key, application_id uuid not null references cst.tad_application (id) on delete cascade, tenant_id uuid not null references core.organizations (organization_id), declaration_id uuid not null references cst.declaration (id),
  consumption_id bigint not null, line_id uuid not null references cst.declaration_line (id), item_code text not null, lot_no text not null, product text not null, qty numeric(28, 10) not null check (qty > 0), approved numeric(28, 10) check (approved >= 0), reason text check (length(reason) <= 2000),
  check (approved is null or approved <= qty), check (approved is null or approved = qty or reason is not null), unique (application_id, consumption_id, line_id, item_code, lot_no));
comment on table cst.tad_application_line is '[Lines of a settlement application|Customs|id|item_code,lot_no,qty,approved] How much of an import line an export used, as it was sent to customs, and how much of it customs released.';
comment on column cst.tad_application_line.approved is 'What customs released; empty until customs decided';
comment on column cst.tad_application_line.reason is 'Why customs released less than was asked';
create index ix_tad_line_use on cst.tad_application_line (consumption_id, line_id);
create index ix_tad_line_import on cst.tad_application_line (line_id);
create index ix_tad_line_export on cst.tad_application_line (declaration_id);

-- 2. Goods with a subcontractor -----------------------------------------------------------------------------------------------------------

create table cst.subcontract_move (id bigint generated always as identity primary key, tenant_id uuid not null references core.organizations (organization_id), kind text not null check (kind in ('OUT', 'BACK')), organization_uid core.org_uid not null, item_code text not null, lot_no text not null,
  subcontractor_uid core.org_uid not null, subcontractor text not null, qty numeric(28, 10) not null check (qty > 0), moved_on date not null, paper_no text not null check (length(paper_no) between 1 and 100), due_on date, came_as text check (came_as in ('MATERIAL', 'PRODUCT', 'WASTE')), note text check (length(note) <= 2000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), undone_at timestamptz, undone_by uuid, undone_why text check (length(undone_why) <= 2000),
  check ((kind = 'OUT') = (due_on is not null)), check ((kind = 'BACK') = (came_as is not null)), check (due_on >= moved_on), check ((undone_at is null) = (undone_why is null)), foreign key (organization_uid, item_code, lot_no) references goods_services.lot (organization_uid, item_code, lot_no));
comment on table cst.subcontract_move is '[Goods with a subcontractor|Customs|id|kind,item_code,lot_no,subcontractor,qty,moved_on,due_on] Material under temporary admission that goes to a subcontractor and comes back. It stays in the customs balance all the time.';
comment on column cst.subcontract_move.came_as is 'Whether it came back as the same material, worked into goods, or as waste; the quantity is always that of the material';
comment on column cst.subcontract_move.due_on is 'The day by which it has to be back';
create index ix_subcontract_move on cst.subcontract_move (tenant_id, item_code, lot_no);
create index ix_subcontract_lot on cst.subcontract_move (organization_uid, item_code, lot_no);

do $$
declare t text;
begin
  foreach t in array '{cst.tad_application,cst.tad_application_export,cst.tad_application_line,cst.subcontract_move}'::text[] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) and (select public.fn_has_work()))', t);
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(t::regclass);
  end loop;
end $$;
create index ix_tad_application_tenant on cst.tad_application (tenant_id);
create index ix_tad_application_export_tenant on cst.tad_application_export (tenant_id);
create index ix_tad_application_line_tenant on cst.tad_application_line (tenant_id);
alter table cst.tad_release_start enable row level security;
revoke all on cst.tad_release_start from public, anon, authenticated;
select audit.fn_attach('cst.tad_release_start'::regclass);
select ops.fn_text_fields_add(array['cst.tad_application|tenant_id|note,reason', 'cst.tad_application_line|tenant_id|reason', 'cst.subcontract_move|tenant_id|note,undone_why']);

-- 3. What is settled: the letter of the Industrial Control Authority accepts it, and customs released it ------------------------------------

drop function cst.fn_tad_use(uuid, date);
create function cst.fn_tad_use(p_tenant uuid, p_to date DEFAULT NULL::date)
 RETURNS TABLE(consumption_id bigint, line_id uuid, item_code text, lot_no text, product text, used_on date, norm_id uuid, listed boolean, used numeric, accepted numeric, ecd text, held text, ecd_id uuid, letter numeric, submitted numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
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
    group by 1, 2, 3),
  part_used as materialized (
    select u.consumption_id, u.declaration_line_id, u.input_item, u.input_lot, u.output_item, u.as_of, w.norm, e.gross is not null as listed, u.qty,
      -- less than a ten-thousandth is rounding
      case when e.gross is null then 0 when u.whole - e.gross < 0.0001 then u.qty else round(u.qty * e.gross / u.whole, 10) end as accepted, x.declaration_id as ecd,
      -- what was used and accepted before customs release letters were asked for needs none (cst.tad_release_start)
      bool_and(coalesce(b.created_at < z.since and greatest(n.created_at, n.approved_at, n.verified_at) < z.since, false)) over (partition by coalesce(x.declaration_id::text, u.consumption_id::text)) as before
    from used u join letter w on w.output_item = u.output_item and w.site is not distinct from u.site and w.as_of = u.as_of
      join build b on b.consumption_id = u.consumption_id left join cst.declaration_line x on x.id = b.declaration_line_id
      left join need e on e.consumption_id = u.consumption_id and e.norm = w.norm and e.item_code = u.input_item
      cross join cst.tad_release_start z left join cst.norm n on n.id = w.norm),
  customs as materialized (
    select l.consumption_id, l.line_id, l.item_code, l.lot_no, coalesce(sum(l.approved) filter (where a.status = 'APPROVED' and (p_to is null or a.decided_on <= p_to)), 0) as approved,
      coalesce(sum(l.qty) filter (where a.status = 'SUBMITTED' or a.status = 'APPROVED' and a.decided_on > p_to), 0) as submitted
    from cst.tad_application_line l join cst.tad_application a on a.id = l.application_id
    where a.tenant_id = p_tenant and a.status in ('SUBMITTED', 'APPROVED') and (p_to is null or a.submitted_on <= p_to) group by 1, 2, 3, 4),
  -- export declarations that cannot be settled as a whole yet: made goods without their consumption, or a material without accepted figures
  held as materialized (
    select k.ecd, case when bool_or(k.why = 'LETTER') then 'LETTER' else 'CONSUMPTION' end as why from (
      select p.ecd, 'LETTER' as why from part_used p where p.ecd is not null and not p.listed
      union all
      select x.declaration_id, 'CONSUMPTION' from cst.declaration_line x join goods_services.goods_services g on g.organization_uid = (select uid from co) and g.item_code = x.item_code and g.is_manufacturable
        where x.declaration_id in (select p.ecd from part_used p) and x.quantity - 0.0001 > coalesce((select sum(goods_services.convert_qty(b.organization_uid, b.output_item, b.qty, b.uom, x.uom)) from build b where b.declaration_line_id = x.id), 0)) k
    group by 1)
  select p.consumption_id, p.declaration_line_id, p.input_item, p.input_lot, p.output_item, p.as_of, p.norm, p.listed, p.qty, case when p.before then f.letter else least(f.letter, coalesce(c.approved, 0)) end, d.declaration_no, h.why, p.ecd, f.letter,
    case when p.before then 0 else greatest(0, least(f.letter - coalesce(c.approved, 0), coalesce(c.submitted, 0))) end
  from part_used p left join held h on h.ecd = p.ecd left join cst.declaration d on d.id = p.ecd cross join lateral (select case when h.ecd is null then p.accepted else 0 end as letter) f
    left join customs c on c.consumption_id = p.consumption_id and c.line_id = p.declaration_line_id and c.item_code = p.input_item and c.lot_no = p.input_lot
$function$;
comment on function cst.fn_tad_use(uuid, date) is 'What exports used of goods under temporary admission: used, letter = accepted by the Industrial Control Authority, submitted = waits for customs, accepted = released by customs, which alone leaves the balance.';
revoke all on function cst.fn_tad_use(uuid, date) from public, anon, authenticated;

create or replace function cst.fn_tad_waits(p_tenant uuid) returns jsonb language sql stable set search_path to '' as $$
  with u as materialized (select * from cst.fn_tad_use(p_tenant)),
  part as (
    select u.line_id, u.item_code, u.product, u.norm_id, case when u.norm_id is null then 'NO_LETTER' when not u.listed then 'NOT_IN_LETTER' when u.held = 'LETTER' then 'REST_OF_EXPORT' when u.held is not null then 'REST_NOT_RECORDED' else 'ABOVE_LETTER' end as why, u.ecd, u.used - u.letter as waiting, u.used from u
    -- the letter covers it, customs has not released it
    union all select u.line_id, u.item_code, u.product, u.norm_id, 'WAITS_CUSTOMS', u.ecd, u.submitted, u.used from u
    union all select u.line_id, u.item_code, u.product, u.norm_id, case when u.ecd_id is null then 'NO_EXPORT' else 'NOT_SUBMITTED' end, u.ecd, u.letter - u.accepted - u.submitted, u.used from u)
  select coalesce(jsonb_agg(jsonb_build_object('declaration_id', d.id, 'declaration_no', d.declaration_no, 'line_id', l.id, 'line_no', l.line_no, 'item_code', w.item_code, 'product', w.product, 'letter', n.document_no, 'why', w.why, 'exports', w.exports, 'used', w.used, 'waiting', w.waiting, 'uom', g.base_uom,
      'amount', case when b.assessed > 0 then least(b.suspended, round(b.assessed * w.waiting / nullif(q.qty, 0), 2)) end, 'currency', d.tax_currency) order by d.declaration_no, l.line_no, w.product, n.document_no, w.why), '[]')
  from (select p.line_id, p.item_code, p.product, p.norm_id, p.why, sum(p.used) as used, sum(p.waiting) as waiting, coalesce(jsonb_agg(distinct p.ecd order by p.ecd) filter (where p.ecd is not null), '[]') as exports from part p where p.waiting > 0 group by 1, 2, 3, 4, 5) w
    join cst.declaration_line l on l.id = w.line_id join cst.declaration d on d.id = l.declaration_id left join cst.norm n on n.id = w.norm_id
    left join goods_services.goods_services g on g.organization_uid = core.tenant_org(p_tenant) and g.item_code = w.item_code
    cross join lateral (select sum(z.qty) as qty from goods_services.lot z where z.organization_uid = core.tenant_org(p_tenant) and z.declaration_line_id = l.id) q
    left join (select o.line_id, case when count(*) = count(o.assessed) then sum(o.assessed) end as assessed, sum(o.suspended) as suspended from cst.fn_obligations(p_tenant) o group by 1) b on b.line_id = l.id
  -- what was settled with customs and paid waits no longer
  where b.assessed is null or b.assessed = 0 or b.suspended > 0
$$;
select pg_temp.patch('cst.fn_guarantee_move', 'What an export used counts once a letter of the Industrial Control Authority accepts it''', 'What an export used counts once a letter of the Industrial Control Authority accepts it and customs released it''');

-- a use that customs has, or has released, cannot be taken back behind its back
create function cst.trg_tad_use_stays() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_no text;
begin
  select a.application_no into v_no from cst.tad_application_line l join cst.tad_application a on a.id = l.application_id join core.org_tenant_link k on k.tenant_id = a.tenant_id and k.org_uid = new.organization_uid
    where l.consumption_id = new.reverses_id and a.status in ('SUBMITTED', 'APPROVED') limit 1;
  if v_no is not null then raise exception 'This use is in the settlement application % at customs. Withdraw the application first.', v_no using errcode = '23514'; end if;
  return new;
end $$;
revoke all on function cst.trg_tad_use_stays() from public, anon, authenticated;
create trigger trg_25_tad_use_stays before insert on goods_services.export_consumption for each row when (new.reverses_id is not null) execute function cst.trg_tad_use_stays();

-- 4. The steps of an application ------------------------------------------------------------------------------------------------------------

-- what an export declaration still has to settle; why = what stands in the way
create function cst.fn_tad_exports(p_tenant uuid) returns table (declaration_id uuid, used numeric, ready numeric, submitted numeric, settled numeric, why text) language sql stable set search_path to '' as $$
  select u.ecd_id, sum(u.used), sum(u.letter - u.accepted - u.submitted), sum(u.submitted), sum(u.accepted),
    case when bool_or(u.held = 'LETTER') then 'LETTER' when bool_or(u.held is not null) then 'CONSUMPTION' when d.status <> 'RELEASED' then 'NOT_RELEASED' end
  from cst.fn_tad_use(p_tenant) u join cst.declaration d on d.id = u.ecd_id group by u.ecd_id, d.status
$$;
revoke all on function cst.fn_tad_exports(uuid) from public, anon, authenticated;

create function public.fn_tad_apply(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'TAD'); a cst.tad_application; v_id uuid := nullif(p ->> 'id', '')::uuid; v_all uuid[]; r record;
begin
  perform public.fn_need_module('TAD');
  select coalesce(array_agg(distinct x::uuid), '{}') into v_all from jsonb_array_elements_text(case when jsonb_typeof(p -> 'exports') = 'array' then p -> 'exports' else '[]' end) x;
  if v_all = '{}' then raise exception 'Choose at least one export declaration'; end if;
  if v_id is not null then
    select * into a from cst.tad_application x where x.id = v_id and x.tenant_id = v_t for update;
    if a.id is null then raise exception 'Application not found'; end if;
    if a.status <> 'DRAFT' then raise exception 'Customs has this application already. Withdraw it first.'; end if;
  end if;
  for r in select q.id, d.declaration_no, e.declaration_id, e.ready, e.why from unnest(v_all) q (id) left join cst.fn_tad_exports(v_t) e on e.declaration_id = q.id left join cst.declaration d on d.id = q.id and d.tenant_id = v_t loop
    if r.declaration_id is null then raise exception 'This export used no goods under temporary admission'; end if;
    if r.why is not null or not r.ready > 0 then raise exception 'Export % cannot be settled now', r.declaration_no; end if;
    if exists (select 1 from cst.tad_application_export x join cst.tad_application o on o.id = x.application_id where x.declaration_id = r.id and o.status = 'DRAFT' and o.id is distinct from a.id) then raise exception 'Export % is in another draft already', r.declaration_no; end if;
  end loop;
  if a.id is null then insert into cst.tad_application (tenant_id, note) values (v_t, left(nullif(btrim(p ->> 'note'), ''), 2000)) returning * into a;
  else update cst.tad_application x set note = left(nullif(btrim(p ->> 'note'), ''), 2000), updated_at = now() where x.id = a.id; end if;
  delete from cst.tad_application_export x where x.application_id = a.id and x.declaration_id <> all (v_all);
  insert into cst.tad_application_export (application_id, declaration_id, tenant_id) select a.id, x, v_t from unnest(v_all) x on conflict do nothing;
  return a.id;
end $$;

create function public.fn_tad_step(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_act text := p ->> 'action'; v_t uuid := cst.fn_work_tenant('DUTY', case when p ->> 'action' in ('APPROVE', 'REOPEN') then 'APPROVE' else 'PREPARE' end, 'TAD'); a cst.tad_application; r record; v_no text := left(nullif(btrim(p ->> 'no'), ''), 100); v_on date := cst.fn_day(p ->> 'on'); v_why text := left(nullif(btrim(p ->> 'reason'), ''), 2000);
begin
  perform public.fn_need_module('TAD');
  select * into a from cst.tad_application x where x.id = nullif(p ->> 'id', '')::uuid and x.tenant_id = v_t for update;
  if a.id is null then raise exception 'Application not found'; end if;
  if v_act = 'DELETE' then
    if a.status <> 'DRAFT' then raise exception 'Only a draft can be deleted'; end if;
    delete from cst.tad_application x where x.id = a.id;
  elsif v_act = 'SUBMIT' then
    if a.status <> 'DRAFT' then raise exception 'Customs has this application already'; end if;
    if v_no is null then raise exception 'Enter the number of the application'; end if;
    for r in select d.declaration_no, e.ready, e.why from cst.tad_application_export x join cst.declaration d on d.id = x.declaration_id left join cst.fn_tad_exports(v_t) e on e.declaration_id = d.id where x.application_id = a.id loop
      if r.why is not null or not coalesce(r.ready, 0) > 0 then raise exception 'Export % cannot be settled now', r.declaration_no; end if;
    end loop;
    insert into cst.tad_application_line (application_id, tenant_id, declaration_id, consumption_id, line_id, item_code, lot_no, product, qty)
      select a.id, v_t, u.ecd_id, u.consumption_id, u.line_id, u.item_code, u.lot_no, u.product, u.letter - u.accepted - u.submitted from cst.fn_tad_use(v_t) u join cst.tad_application_export x on x.application_id = a.id and x.declaration_id = u.ecd_id where u.letter - u.accepted - u.submitted > 0;
    update cst.tad_application x set status = 'SUBMITTED', application_no = v_no, submitted_on = v_on, submitted_by = auth.uid(), reason = null, updated_at = now() where x.id = a.id;
  elsif v_act = 'APPROVE' then
    if a.status <> 'SUBMITTED' then raise exception 'This application does not wait for customs'; end if;
    if coalesce(p ->> 'paper_kind', '') not in ('RELEASE_LETTER', 'SETTLEMENT_REPORT') then raise exception 'Choose the paper of customs'; end if;
    if v_no is null then raise exception 'Enter the number of the paper'; end if;
    if p ->> 'paper_kind' = 'SETTLEMENT_REPORT' and nullif(btrim(p ->> 'statement_no'), '') is null then raise exception 'Enter the number of the guarantee statement'; end if;
    if v_on < a.submitted_on then raise exception 'Customs cannot decide before the application'; end if;
    if not exists (select 1 from cst.paper f where f.about = 'TAD_APPLICATION' and f.about_id = a.id and f.removed_at is null and f.kind in ('LETTER', 'DECISION')) then raise exception 'Add the paper of customs to the application first'; end if;
    for r in select l.id, l.item_code, l.qty, coalesce(nullif(x.v ->> 'approved', '')::numeric, l.qty) as ok, left(nullif(btrim(x.v ->> 'reason'), ''), 2000) as why from cst.tad_application_line l
        left join jsonb_array_elements(case when jsonb_typeof(p -> 'lines') = 'array' then p -> 'lines' else '[]' end) x (v) on (x.v ->> 'id')::bigint = l.id where l.application_id = a.id loop
      if r.ok < 0 or r.ok > r.qty then raise exception 'Customs can release 0 to % of %', trim_scale(r.qty), r.item_code; end if;
      if r.ok < r.qty and r.why is null then raise exception 'Enter why customs released less of %', r.item_code; end if;
      update cst.tad_application_line l set approved = r.ok, reason = case when r.ok < r.qty then r.why end where l.id = r.id;
    end loop;
    update cst.tad_application x set status = 'APPROVED', paper_kind = p ->> 'paper_kind', paper_no = v_no, decided_on = v_on, statement_no = left(nullif(btrim(p ->> 'statement_no'), ''), 100), decided_by = auth.uid(), reason = null, updated_at = now() where x.id = a.id;
  elsif v_act in ('REFUSE', 'WITHDRAW') then
    if a.status <> 'SUBMITTED' then raise exception 'This application does not wait for customs'; end if;
    if v_why is null then raise exception 'Enter the reason'; end if;
    update cst.tad_application x set status = case v_act when 'REFUSE' then 'REFUSED' else 'WITHDRAWN' end, decided_on = v_on, decided_by = auth.uid(), reason = v_why, updated_at = now() where x.id = a.id;
  elsif v_act = 'REOPEN' then
    -- a letter that was entered wrongly
    if a.status <> 'APPROVED' then raise exception 'Only a released application can be opened again'; end if;
    if v_why is null then raise exception 'Enter the reason'; end if;
    if exists (select 1 from cst.guarantee_move m join cst.declaration_line i on i.declaration_id = m.declaration_id join cst.tad_application_line l on l.line_id = i.id and l.application_id = a.id
        where m.tenant_id = v_t and m.kind = 'RELEASE' and m.created_at >= a.updated_at and not exists (select 1 from cst.guarantee_move z where z.reverses_id = m.id)) then raise exception 'A guarantee was released after this letter. Reverse that release first.'; end if;
    update cst.tad_application_line l set approved = null, reason = null where l.application_id = a.id;
    update cst.tad_application x set status = 'SUBMITTED', paper_kind = null, paper_no = null, decided_on = null, statement_no = null, decided_by = null, reason = v_why, updated_at = now() where x.id = a.id;
  else raise exception 'Unknown step'; end if;
exception when unique_violation then raise exception 'There is an application with this number already';
end $$;

-- 5. Goods with a subcontractor: what is outside now ------------------------------------------------------------------------------------------

create function cst.fn_subcontracted(p_tenant uuid) returns table (item_code text, lot_no text, subcontractor_uid text, subcontractor text, outside numeric, due_on date) language sql stable set search_path to '' as $$
  with m as (select * from cst.subcontract_move x where x.tenant_id = p_tenant and x.undone_at is null),
  s as (select m.item_code, m.lot_no, m.subcontractor_uid, max(m.subcontractor) as subcontractor, sum(m.qty) filter (where m.kind = 'OUT') as sent, coalesce(sum(m.qty) filter (where m.kind = 'BACK'), 0) as back from m group by 1, 2, 3),
  -- what came back belongs to what went out first
  o as (select m.item_code, m.lot_no, m.subcontractor_uid, m.due_on, sum(m.qty) over (partition by m.item_code, m.lot_no, m.subcontractor_uid order by m.moved_on, m.id) as until from m where m.kind = 'OUT')
  select s.item_code, s.lot_no, s.subcontractor_uid, s.subcontractor, s.sent - s.back, (select min(o.due_on) from o where (o.item_code, o.lot_no, o.subcontractor_uid) = (s.item_code, s.lot_no, s.subcontractor_uid) and o.until > s.back) from s where s.sent > s.back
$$;
revoke all on function cst.fn_subcontracted(uuid) from public, anon, authenticated;

create function public.fn_tad_subcontract(p jsonb) returns bigint language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE', 'TAD'); v_co text := core.tenant_org(v_t); v_kind text := p ->> 'kind'; v_item text := p ->> 'item_code'; v_lot text := p ->> 'lot_no'; v_qty numeric := nullif(p ->> 'qty', '')::numeric; v_on date := cst.fn_day(p ->> 'moved_on'); v_due date := nullif(p ->> 'due_on', '')::date;
  v_who text := nullif(p ->> 'subcontractor_uid', ''); v_name text; v_free numeric; v_paper text := left(nullif(btrim(p ->> 'paper_no'), ''), 100); m cst.subcontract_move; v_id bigint;
begin
  perform public.fn_need_module('TAD');
  if v_kind = 'UNDO' then
    select * into m from cst.subcontract_move x where x.id = nullif(p ->> 'id', '')::bigint and x.tenant_id = v_t for update;
    if m.id is null then raise exception 'Movement not found'; end if;
    if m.undone_at is not null then raise exception 'This was already taken back'; end if;
    if nullif(btrim(p ->> 'reason'), '') is null then raise exception 'Enter the reason'; end if;
    if m.kind = 'OUT' and m.qty > coalesce((select s.outside from cst.fn_subcontracted(v_t) s where (s.item_code, s.lot_no, s.subcontractor_uid) = (m.item_code, m.lot_no, m.subcontractor_uid::text)), 0) then raise exception 'A part of it came back already. Take that back first.'; end if;
    update cst.subcontract_move x set undone_at = now(), undone_by = auth.uid(), undone_why = left(btrim(p ->> 'reason'), 2000) where x.id = m.id;
    return m.id;
  end if;
  if v_kind is null or v_kind not in ('OUT', 'BACK') then raise exception 'Choose whether the goods go out or come back'; end if;
  select b.balance_qty into v_free from goods_services.custody_balance b join cst.declaration_line l on l.id = b.declaration_line_id join cst.declaration d on d.id = l.declaration_id where b.organization_uid = v_co and b.item_code = v_item and b.lot_no = v_lot and d.regime = 'TEMP_ADMISSION';
  if not found then raise exception 'Choose goods under temporary admission'; end if;
  if not coalesce(v_qty > 0, false) then raise exception 'Enter a quantity above 0'; end if;
  if v_paper is null then raise exception 'Enter the number of the paper'; end if;
  select o.legal_name_en into v_name from core.organizations o where o.org_uid = v_who;
  if v_name is null then raise exception 'Choose the subcontractor from the list'; end if;
  if v_kind = 'OUT' then
    v_free := v_free - coalesce((select sum(s.outside) from cst.fn_subcontracted(v_t) s where s.item_code = v_item and s.lot_no = v_lot), 0);
    if v_due is null then raise exception 'Enter the day by which the goods have to be back'; end if;
    if v_due < v_on then raise exception 'The goods cannot be back before they go out'; end if;
    if v_qty > v_free then raise exception 'Only % of this lot is here', trim_scale(greatest(v_free, 0)); end if;
  else
    v_free := coalesce((select s.outside from cst.fn_subcontracted(v_t) s where s.item_code = v_item and s.lot_no = v_lot and s.subcontractor_uid = v_who), 0);
    if coalesce(p ->> 'came_as', '') not in ('MATERIAL', 'PRODUCT', 'WASTE') then raise exception 'Choose how the goods came back'; end if;
    if v_qty > v_free then raise exception 'Only % of this lot is with this subcontractor', trim_scale(v_free); end if;
    if v_on < (select min(x.moved_on) from cst.subcontract_move x where x.tenant_id = v_t and x.undone_at is null and x.kind = 'OUT' and x.item_code = v_item and x.lot_no = v_lot and x.subcontractor_uid = v_who) then raise exception 'The goods went out later than this day'; end if;
  end if;
  insert into cst.subcontract_move (tenant_id, kind, organization_uid, item_code, lot_no, subcontractor_uid, subcontractor, qty, moved_on, paper_no, due_on, came_as, note)
    values (v_t, v_kind, v_co, v_item, v_lot, v_who, v_name, v_qty, v_on, v_paper, case v_kind when 'OUT' then v_due end, case v_kind when 'BACK' then p ->> 'came_as' end, left(nullif(btrim(p ->> 'note'), ''), 2000)) returning id into v_id;
  return v_id;
end $$;

-- 6. The page: every import line with its quantities side by side ------------------------------------------------------------------------------

create function public.fn_tad_home() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'SEE', 'TAD'); v_co text := core.tenant_org(v_t);
begin
  perform public.fn_need_module('TAD');
  return (
    with u as materialized (select * from cst.fn_tad_use(v_t)),
    s as materialized (select * from cst.fn_subcontracted(v_t)),
    lots as materialized (
      select b.item_code, b.lot_no, b.received_qty, b.balance_qty, b.released_qty, b.deadline, l.id as line_id, l.line_no, d.declaration_no, l.description, g.base_uom as uom, coalesce((select sum(s.outside) from s where s.item_code = b.item_code and s.lot_no = b.lot_no), 0) as outside
      from goods_services.custody_balance b join cst.declaration_line l on l.id = b.declaration_line_id join cst.declaration d on d.id = l.declaration_id left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = b.item_code
      where b.organization_uid = v_co and d.tenant_id = v_t and d.regime = 'TEMP_ADMISSION'),
    used as (select u.line_id, sum(u.used) as used, sum(u.letter) as letter, sum(u.submitted) as submitted, sum(u.accepted) as approved from u group by 1),
    line as (select z.line_id, z.declaration_no, z.line_no, max(z.item_code) as item_code, max(z.description) as description, max(z.uom) as uom, sum(z.received_qty) as received, sum(z.balance_qty) as stock, sum(z.outside) as outside, sum(z.released_qty) as released, min(z.deadline) filter (where z.balance_qty > 0) as last_day from lots z group by 1, 2, 3),
    x as materialized (select * from cst.fn_tad_exports(v_t))
    select jsonb_build_object('organization', v_t, 'may', ops.fn_may('DUTY', 'PREPARE'), 'may_close', ops.fn_may('DUTY', 'APPROVE'), 'today', public.fn_today(),
      'lines', coalesce((select jsonb_agg(to_jsonb(k) || jsonb_build_object('used', coalesce(q.used, 0), 'letter', coalesce(q.letter, 0), 'submitted', coalesce(q.submitted, 0), 'approved', coalesce(q.approved, 0), 'open', k.received - k.released - coalesce(q.approved, 0)) order by k.declaration_no, k.line_no) from line k left join used q on q.line_id = k.line_id), '[]'),
      'exports', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('declaration_no', d.declaration_no, 'released_on', d.released_at::date, 'goods', (select jsonb_agg(jsonb_build_object('item_code', w.item_code, 'qty', w.qty, 'uom', (select g.base_uom from goods_services.goods_services g where g.organization_uid = v_co and g.item_code = w.item_code)) order by w.item_code)
          from (select u.item_code, sum(u.used - u.accepted) as qty from u where u.ecd_id = x.declaration_id group by 1) w)) order by d.released_at desc nulls last, d.declaration_no) from x join cst.declaration d on d.id = x.declaration_id where x.used - x.settled > 0), '[]'),
      'applications', coalesce((select jsonb_agg(to_jsonb(a) - 'tenant_id' - 'prepared_by' - 'submitted_by' - 'decided_by' - 'created_at' - 'updated_at' || jsonb_build_object('by', cst.fn_name_of(coalesce(a.decided_by, a.submitted_by, a.prepared_by)), 'papers', cst.fn_papers(a.id),
          'exports', (select jsonb_agg(jsonb_build_object('id', d.id, 'declaration_no', d.declaration_no) order by d.declaration_no) from cst.tad_application_export e join cst.declaration d on d.id = e.declaration_id where e.application_id = a.id),
          'lines', case when a.status = 'DRAFT' then coalesce((select jsonb_agg(jsonb_build_object('id', w.row_number, 'export_no', w.ecd, 'import_no', w.declaration_no, 'line_no', w.line_no, 'item_code', w.item_code, 'lot_no', w.lot_no, 'product', w.product, 'qty', w.qty, 'approved', null, 'reason', null) order by w.row_number)
              from (select row_number() over (order by u.ecd, d.declaration_no, l.line_no, u.item_code, u.lot_no, u.consumption_id), u.ecd, d.declaration_no, l.line_no, u.item_code, u.lot_no, u.product, u.letter - u.accepted - u.submitted as qty from u join cst.tad_application_export e on e.application_id = a.id and e.declaration_id = u.ecd_id join cst.declaration_line l on l.id = u.line_id join cst.declaration d on d.id = l.declaration_id where u.letter - u.accepted - u.submitted > 0) w), '[]')
            else coalesce((select jsonb_agg(jsonb_build_object('id', y.id, 'export_no', o.declaration_no, 'import_no', d.declaration_no, 'line_no', l.line_no, 'item_code', y.item_code, 'lot_no', y.lot_no, 'product', y.product, 'qty', y.qty, 'approved', y.approved, 'reason', y.reason) order by y.id) from cst.tad_application_line y join cst.declaration o on o.id = y.declaration_id join cst.declaration_line l on l.id = y.line_id join cst.declaration d on d.id = l.declaration_id where y.application_id = a.id), '[]') end)
          order by array_position('{DRAFT,SUBMITTED}', a.status), a.created_at desc) from cst.tad_application a where a.tenant_id = v_t), '[]'),
      'lots', coalesce((select jsonb_agg(jsonb_build_object('item_code', z.item_code, 'lot_no', z.lot_no, 'here', z.balance_qty - z.outside, 'uom', z.uom) order by z.item_code, z.lot_no) from lots z where z.balance_qty - z.outside > 0), '[]'),
      'outside', coalesce((select jsonb_agg(to_jsonb(s) || jsonb_build_object('uom', (select z.uom from lots z where z.item_code = s.item_code and z.lot_no = s.lot_no limit 1)) order by s.due_on, s.item_code, s.lot_no) from s), '[]'),
      'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'item_code', m.item_code, 'lot_no', m.lot_no, 'subcontractor', m.subcontractor, 'qty', m.qty, 'moved_on', m.moved_on, 'paper_no', m.paper_no, 'due_on', m.due_on, 'came_as', m.came_as, 'note', m.note, 'undone_why', m.undone_why, 'by', cst.fn_name_of(m.created_by)) order by m.moved_on desc, m.id desc) from cst.subcontract_move m where m.tenant_id = v_t), '[]')));
end $$;
revoke all on function public.fn_tad_apply(jsonb), public.fn_tad_step(jsonb), public.fn_tad_subcontract(jsonb), public.fn_tad_home() from public, anon;
grant execute on function public.fn_tad_apply(jsonb), public.fn_tad_step(jsonb), public.fn_tad_subcontract(jsonb), public.fn_tad_home() to authenticated;

select pg_temp.patch('public.fn_rcv_home', $a$'FNL', public.fn_module_on(v_t, 'FNL'))$a$, $b$'FNL', public.fn_module_on(v_t, 'FNL'), 'TAD', public.fn_module_on(v_t, 'TAD'))$b$);

-- 7. Papers, last days and open steps -----------------------------------------------------------------------------------------------------------

do $$
declare v text := (select pg_get_constraintdef(c.oid) from pg_constraint c where c.conrelid = 'cst.paper'::regclass and c.conname = 'paper_about_check');
begin
  alter table cst.paper drop constraint paper_about_check;
  execute 'alter table cst.paper add constraint paper_about_check ' || replace(v, '''PERMIT''::text', '''PERMIT''::text, ''TAD_APPLICATION''::text');
end $$;
select pg_temp.patch('public.fn_cst_paper_save', $a$      when 'PERMIT' then$a$, $b$      when 'TAD_APPLICATION' then exists (select 1 from cst.tad_application n where n.id = v_of and n.tenant_id = v_t)
      when 'PERMIT' then$b$);
select pg_temp.patch('public.fn_cst_paper_remove', $a$  update cst.paper set removed_at$a$, $b$  if f.kind in ('LETTER', 'DECISION') and exists (select 1 from cst.tad_application n where n.id = f.about_id and n.status = 'APPROVED')
    and not exists (select 1 from cst.paper x where x.about_id = f.about_id and x.kind in ('LETTER', 'DECISION') and x.removed_at is null and x.id <> f.id) then
    raise exception 'This record stands on this document. Add the right one first.'; end if;
  update cst.paper set removed_at$b$);
select pg_temp.patch('cst.fn_last_days', $a$  union all select 'CLAIM',$a$, $b$  union all select 'SUBCONTRACT', s.item_code || ' · ' || s.lot_no || ' · ' || s.subcontractor, s.due_on from cst.fn_subcontracted(p_tenant) s where public.fn_module_on(p_tenant, 'TAD')
  union all select 'CLAIM',$b$);
select pg_temp.patch('public.fn_open_steps', $a$      union all select 'DRAWBACK', 'OPEN_RIGHT'$a$, $b$      union all select 'REMIND', 'SETTLE_TAD', 'CUSTOMS', d.declaration_no, null, null, 'TAD', d.id::text from cst.fn_tad_exports(v_t) e join cst.declaration d on d.id = e.declaration_id
        where v_duty and public.fn_module_on(v_t, 'TAD') and not public.fn_my_module_off('TAD') and e.why is null and e.ready > 0 and not exists (select 1 from cst.tad_application_export x join cst.tad_application a on a.id = x.application_id where x.declaration_id = d.id and a.status = 'DRAFT')
      union all select 'DRAWBACK', 'OPEN_RIGHT'$b$);

-- the same rule as before, written so that a restored copy of the database reads the same
drop trigger trg_11_declared_stays on cst.declaration_line;
create trigger trg_11_declared_stays before update on cst.declaration_line for each row
  when (current_user = 'authenticated' and (old.item_code is distinct from new.item_code or old.hs_code is distinct from new.hs_code or old.origin_country is distinct from new.origin_country or old.quantity is distinct from new.quantity or old.uom is distinct from new.uom or old.gross_kg is distinct from new.gross_kg or old.net_kg is distinct from new.net_kg or old.customs_value is distinct from new.customs_value or old.preference is distinct from new.preference))
  execute function cst.trg_declared_stays();

-- 8. Drawback in one statement -------------------------------------------------------------------------------------------------------------------

create function cst.fn_drawback_statement(p_tenant uuid) returns table (currency text, eligible numeric, calculated numeric, submitted numeric, approved numeric, received numeric, to_receive numeric, not_approved numeric, undecided numeric) language sql stable set search_path to '' as $$
  with k as (select c.currency, m.claimed, m.approved, m.received, m.written_off, m.rejected, c.status in ('APPROVED', 'REJECTED', 'CLOSED') as final from cst.claim c cross join lateral cst.fn_claim_money(c.id) m where c.tenant_id = p_tenant and c.module = 'DRW' and c.status not in ('DRAFT', 'REVIEW', 'READY', 'CANCELLED')),
  c as (select k.currency, sum(k.claimed) as submitted, sum(k.approved) as approved, sum(k.received) as received, sum(k.approved - k.received - k.written_off) as to_receive, sum(case when k.final then greatest(k.claimed - k.approved, 0) else k.rejected end) as refused from k group by 1),
  r as (select d.tax_currency as currency, sum(b.paid) as eligible, sum(coalesce(b.entitled, 0)) as calculated from cst.fn_drawback(p_tenant) b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id group by 1)
  select coalesce(r.currency, c.currency), coalesce(r.eligible, 0), coalesce(r.calculated, 0), coalesce(c.submitted, 0), coalesce(c.approved, 0), coalesce(c.received, 0), coalesce(c.to_receive, 0), coalesce(c.refused, 0), greatest(coalesce(c.submitted - c.approved - c.refused, 0), 0) from r full join c on c.currency = r.currency
$$;
revoke all on function cst.fn_drawback_statement(uuid) from public, anon, authenticated;
select pg_temp.patch('public.fn_drawback_rights', $a$jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'),$a$, $b$jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'statement', coalesce((select jsonb_agg(to_jsonb(s) order by s.currency) from cst.fn_drawback_statement(v_t) s), '[]'),$b$);

select public.fn_app_change_note('customs', 'Goods under temporary admission leave the open balance only after customs released them. On the page GUARANTEES & CLAIMS, tab TEMPORARY ADMISSION, every import line shows its stock, the quantity that exports used, what was submitted to customs and what customs released, side by side. A settlement application takes whole export declarations; customs may release a part of it, and the rest stays open with the reason. The release letter, or the settlement report with the guarantee statement, is entered with its number, day and paper. Goods at a subcontractor stay in the customs balance and have a day by which they come back. What was settled before this change stays settled. The tab DRAWBACK ENTITLEMENTS starts with a statement of the duty that can come back, what was submitted, approved and received, and what is still to receive.');
