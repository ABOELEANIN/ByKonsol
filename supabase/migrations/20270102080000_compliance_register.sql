set local lock_timeout = '3s';
-- Compliance register (docs/adr/0109): sixteen kinds of points in one list, a case file for each dispute with customs, findings, violations and corrective actions.

create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %: %', p_fn, left(p_old, 60); end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. The case file of a dispute --------------------------------------------------------------------------------------------------------------

alter table cst.dispute alter column shipment_id drop not null,
  add column case_no integer,
  add column declaration_id uuid references cst.declaration (id) on delete cascade,
  add column stage text not null default 'OPEN' check (stage in ('OPEN', 'OBJECTED', 'REVIEW', 'APPEALED', 'COURT')),
  add column our_position text check (length(our_position) between 1 and 4000),
  add column customs_position text check (length(customs_position) between 1 and 4000),
  add column legal_basis text check (length(legal_basis) between 1 and 2000),
  add column appeal_until date,
  add column responsible uuid references public.users (id) on delete set null,
  add column final_amount numeric(18, 2) check (final_amount >= 0);
update cst.dispute q set declaration_id = l.declaration_id from cst.declaration_line l where l.id = q.line_id;
update cst.dispute q set case_no = n.no from (select d.id, row_number() over (partition by d.tenant_id order by d.created_at, d.id) as no from cst.dispute d) n where n.id = q.id;
alter table cst.dispute alter column case_no set not null, add constraint dispute_about_something check (shipment_id is not null or declaration_id is not null), add constraint dispute_case_no_key unique (tenant_id, case_no);
create index dispute_declaration_idx on cst.dispute (declaration_id);
create index dispute_responsible_idx on cst.dispute (responsible);
comment on column cst.dispute.case_no is 'The internal number of the case, counted for each organization.';
comment on column cst.dispute.stage is 'How far an open case is: open, objection filed, customs looks at it, appeal, court. How it ended stands in status.';
comment on column cst.dispute.amount is 'The disputed amount. What it cost in the end stands in final_amount.';
-- whoever opens a case, it gets the next number, its declaration and its shipment
create function cst.trg_dispute_number() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if new.line_id is not null then select l.declaration_id into new.declaration_id from cst.declaration_line l where l.id = new.line_id; end if;
  if new.declaration_id is not null and new.shipment_id is null then select d.shipment_id into new.shipment_id from cst.declaration d where d.id = new.declaration_id; end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('cst.dispute ' || new.tenant_id, 0));
    new.case_no := coalesce((select max(q.case_no) from cst.dispute q where q.tenant_id = new.tenant_id), 0) + 1;
  end if;
  return new;
end $$;
create trigger trg_01_number before insert or update of line_id, declaration_id on cst.dispute for each row execute function cst.trg_dispute_number();

create table cst.dispute_step (id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), dispute_id uuid not null references cst.dispute (id) on delete cascade, stage text not null check (stage in ('OPEN', 'OBJECTED', 'REVIEW', 'APPEALED', 'COURT', 'NOTE', 'WON', 'LOST', 'SETTLED', 'REOPENED')),
  on_day date not null, reference text check (length(reference) between 1 and 200), note text check (length(note) between 1 and 2000), created_by uuid default auth.uid(), created_at timestamptz not null default now());
create index on cst.dispute_step (dispute_id);
create index on cst.dispute_step (tenant_id);
comment on table cst.dispute_step is '[Steps of a dispute|Compliance|stage|dispute_id,stage,on_day,reference,note] What happened in a dispute with customs: objection, answers, appeal, court, the evidence that was sent and how it ended. Lines are only added.';

-- 2. Findings, violations and corrective actions ---------------------------------------------------------------------------------------------

create table cst.finding (id uuid primary key, tenant_id uuid not null references core.organizations (organization_id), kind text not null check (kind in ('FINDING', 'VIOLATION', 'ACTION')), parent_id uuid references cst.finding (id) on delete cascade,
  about text not null check (about in ('HS_CODE', 'VALUE', 'ORIGIN', 'QUANTITY', 'MOVEMENT', 'DOCUMENTS', 'RECORDS', 'LICENCE', 'DEADLINE', 'OTHER')), title text not null check (length(btrim(title)) between 1 and 500), found_by text not null check (found_by in ('CUSTOMS', 'AUTHORITY', 'INTERNAL', 'AUDITOR')), found_on date not null,
  reference text check (length(reference) between 1 and 200), legal_basis text check (length(legal_basis) between 1 and 2000), declaration_id uuid references cst.declaration (id) on delete set null, amount numeric(18, 2) check (amount >= 0), currency text references md.cur (cur_code) on update cascade,
  responsible uuid not null references public.users (id), due_on date not null, note text check (length(note) between 1 and 2000), done_on date, done_how text check (length(done_how) between 1 and 1000), done_by uuid,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), removed_at timestamptz, removed_by uuid, removed_why text check (length(removed_why) between 1 and 1000),
  check ((amount is null) = (currency is null)), check ((done_on is null) = (done_how is null)), check ((removed_at is null) = (removed_why is null)), check (parent_id is null or kind = 'ACTION'), check (done_on >= found_on));
create index on cst.finding (tenant_id);
create index on cst.finding (parent_id);
create index on cst.finding (declaration_id);
create index on cst.finding (responsible);
comment on table cst.finding is '[Findings and corrective actions|Compliance|title|kind,about,title,found_on,responsible,due_on,done_on] A finding of an inspection or an audit, a violation with its penalty, and the corrective actions, each with a responsible person and a last day. A finding is closed only after its actions are done.';
comment on column cst.finding.amount is 'The penalty of a violation, or the amount that a finding is about.';

do $$
declare t text;
begin
  foreach t in array '{dispute_step,finding}'::text[] loop
    t := 'cst.' || t;
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(t::regclass);
  end loop;
end $$;
select ops.fn_text_fields_add(array['cst.dispute|tenant_id|our_position,customs_position', 'cst.dispute_step|tenant_id|note', 'cst.finding|tenant_id|title,note,done_how,removed_why']);

-- 3. Last days -------------------------------------------------------------------------------------------------------------------------------

select pg_temp.patch('cst.fn_paper_days', $a$  union all select 'PERMIT', p.permit_no,$a$, $b$  union all select 'DISPUTE', 'DSP-' || lpad(q.case_no::text, 4, '0') || ' · ' || left(q.subject, 80), q.appeal_until from cst.dispute q where q.tenant_id = p_tenant and q.removed_at is null and q.status = 'OPEN' and q.appeal_until is not null and public.fn_module_on(p_tenant, 'CST')
  union all select case q.kind when 'ACTION' then 'ACTION' else 'FINDING' end, left(q.title, 100), q.due_on from cst.finding q where q.tenant_id = p_tenant and q.removed_at is null and q.done_on is null and public.fn_module_on(p_tenant, 'CST')
  union all select 'PERMIT', p.permit_no,$b$);
select pg_temp.patch('cst.fn_last_days_tell', $a$when 'AUTHORIZATION' then 'Customs authorization ends'$a$, $b$when 'AUTHORIZATION' then 'Customs authorization ends' when 'DISPUTE' then 'Dispute with customs: appeal by' when 'FINDING' then 'Finding has to be closed' when 'ACTION' then 'Corrective action is due'$b$);

-- 4. The register: every point is read from where it is kept ---------------------------------------------------------------------------------

create function cst.fn_register(p_tenant uuid) returns table (kind text, what text, detail text, due date, amount numeric, currency text, of text, shipment_id uuid) language sql stable set search_path to '' as $$
  with b as (select cst.fn_base_currency(core.tenant_org(p_tenant)) as cur),
    s as (select x.id, x.reference, m.code::text as flow, x.status::text as status from public.shipments x join public.modules m on m.id = x.module_id where x.tenant_id = p_tenant and not x.is_request and not x.is_test and x.status::text <> 'CANCELLED'),
    i as (select d.id as declaration_id, d.declaration_no, d.shipment_id, d.currency, d.regime, l.id, l.line_no, l.item_code, l.hs_code, l.customs_value, l.preference, coalesce(d.lodged_at, d.created_at)::date as on_day from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED')),
    days as (select case when q.kind in ('AUTHORIZATION', 'WAREHOUSE', 'LICENCE', 'EZ_LICENCE', 'IDA_LICENCE') then 'LICENCE' when q.kind in ('GUARANTEE', 'RENEWAL') then 'GUARANTEE' when q.kind in ('SETTLEMENT', 'QIZ', 'COST_ADJUSTMENT') then 'RECONCILIATION' when q.kind in ('MACHINE', 'ABROAD') then 'TEMPORARY'
        when q.kind in ('ORIGIN', 'ORIGIN_CHECK') then 'ORIGIN' when q.kind in ('CLAIM', 'PROGRAMME') then 'DRAWBACK' when q.kind in ('CUSTODY', 'DEFERRAL', 'RETURN', 'SUBCONTRACT', 'TRANSIT', 'ZONE_OUTSIDE', 'EZ_OUTSIDE', 'ACID') then 'OBLIGATION' when q.kind in ('CONTRACT', 'DISPUTE', 'FINDING', 'ACTION', 'YEAR_CLOSE', 'PERIOD_CLOSE') then null else 'PERMIT' end as kind, q.kind as day, q.what, q.due from cst.fn_last_days(p_tenant) q)
  select d.kind, d.what, 'DAY ' || d.day, d.due, null::numeric, null::text, null::text, null::uuid from days d where d.kind is not null and d.due <= public.fn_today() + 90
  union all select 'OBLIGATION', d.declaration_no, 'PAYABLE', null, sum(o.payable), (select b.cur from b), d.id::text, d.shipment_id from cst.fn_obligations(p_tenant) o join cst.declaration_line l on l.id = o.line_id join cst.declaration d on d.id = l.declaration_id group by d.id having sum(o.payable) > 0
  union all select 'RECONCILIATION', y.code, 'DAY YEAR_CLOSE', y.close_by, null, null, y.id::text, null from cst.fiscal_year y where y.tenant_id = p_tenant and y.status = 'OPEN' and y.close_by <= public.fn_today() + 90
  union all select 'RECONCILIATION', y.code || ' · ' || p.starts_on || ' – ' || p.ends_on, 'DAY PERIOD_CLOSE', p.close_by, null, null, y.id::text, null from cst.fiscal_period p join cst.fiscal_year y on y.id = p.year_id where p.tenant_id = p_tenant and p.locked_at is null and p.close_by <= public.fn_today() + 90
  union all select 'CLASSIFICATION', q.item_code, case when q.other then 'OTHER_CODE' when q.old then 'DECISION_ENDED' else 'NO_DECISION' end, null, null, null, q.item_code, null from (select i.item_code, bool_or(h.id is not null and h.hs_code <> i.hs_code) as other, bool_or(h.id is not null and h.valid_until < public.fn_today()) as old, bool_and(h.id is not null) as known
      from i left join cst.hs_decision h on h.tenant_id = p_tenant and h.item_code = i.item_code and h.approved_at is not null and h.ended_at is null where i.item_code is not null and i.on_day >= public.fn_today() - 365 group by i.item_code) q where q.other or q.old or not q.known
  union all select 'CLASSIFICATION', concat_ws(' / ', i.declaration_no, i.line_no), 'CUSTOMS_CODE', null, null, null, i.declaration_id::text, i.shipment_id from i join cst.hs_accepted h on h.line_id = i.id where h.hs_code <> i.hs_code and h.decision is null
  union all select 'ORIGIN', concat_ws(' / ', i.declaration_no, i.line_no), 'NO_PROOF', null, null, null, i.declaration_id::text, i.shipment_id from i where coalesce(i.preference, 'NONE') not in ('NONE', '') and not exists (select 1 from cst.origin_proof p join cst.origin_proof_line x on x.proof_id = p.id where p.tenant_id = p_tenant and p.direction = 'IMPORT' and p.status = 'CONFIRMED' and x.item_code = i.item_code)
  union all select 'VALUATION', concat_ws(' / ', i.declaration_no, i.line_no), 'VALUE_DIFFERS', null, abs(q.total - i.customs_value), i.currency, i.declaration_id::text, i.shipment_id from i join cst.line_value v on v.line_id = i.id and v.removed_at is null cross join lateral (select sum(p.signed) as total from cst.line_value_part p where p.value_id = v.id) q where abs(q.total - i.customs_value) >= 0.01
  union all select 'VALUATION', i.declaration_no, 'VALUE_DIFFERS', null, abs(max(v.total) - sum(i.customs_value)), i.currency, i.declaration_id::text, i.shipment_id from i join cst.valuation v on v.declaration_id = i.declaration_id and v.removed_at is null group by i.declaration_id, i.declaration_no, i.currency, i.shipment_id having abs(max(v.total) - sum(i.customs_value)) >= 0.01
  union all select 'VALUATION', concat_ws(' / ', i.declaration_no, i.line_no), 'CUSTOMS_VALUE', null, abs(v.value - i.customs_value), i.currency, i.declaration_id::text, i.shipment_id from i join cst.accepted_value v on v.line_id = i.id and v.removed_at is null where v.value <> i.customs_value and not exists (select 1 from cst.dispute q where q.line_id = i.id and q.about = 'VALUE' and q.removed_at is null)
  -- goods that reached the warehouse although customs did not release them, and nobody holds them under custody
  union all select 'MOVEMENT', s.reference, 'NOT_RELEASED', null, null, null, s.id::text, s.id from s join ops.warehouse_work w on w.shipment_id = s.id and w.done_at is not null and not w.from_before where s.flow = 'FIN' and not (cst.fn_cleared(s.id)).done
      and not exists (select 1 from cst.authority_case a where a.shipment_id = s.id and (cst.fn_case_now(a.id)).meaning = 'CUSTODY') and not exists (select 1 from cst.fn_ship_declarations(s.id) d where d.status = 'RELEASED')
  union all select 'MOVEMENT', concat_ws(' · ', w.name, n.description), 'COUNT_DIFFERS', null, null, null, c.id::text, null from cst.warehouse_count c join cst.warehouse w on w.id = c.warehouse_id join cst.warehouse_count_line n on n.count_id = c.id where c.tenant_id = p_tenant and c.closed_at is not null and n.found <> n.book and n.decision is null
  union all select 'EXIT', s.reference, 'NO_EVIDENCE', null, null, null, s.id::text, s.id from s where s.flow = 'FOU' and ops.fn_shipment_left(s.id) and exists (select 1 from cst.customs_file f where f.shipment_id = s.id and f.closed_at is null and not exists (select 1 from cst.customs_file_item q where q.file_id = f.id and q.step = 'EXIT' and q.status <> 'OPEN'))
  union all select 'DRAWBACK', concat_ws(' / ', r.declaration_no, r.line_no), 'NOT_CLAIMED', r.last_day, r.rest, r.currency, r.line_id::text, null from cst.fn_drawback_rights(p_tenant) r where r.closed_at is null and r.rest > 0 and public.fn_module_on(p_tenant, 'DRW')
  union all select 'INSPECTION', coalesce(q.reference, q.authority, s.reference), 'FAILED_INSPECTION', null, null, null, s.id::text, s.id from cst.inspection q join s on s.id = q.shipment_id where q.removed_at is null and q.result = 'FAILED' and not (cst.fn_cleared(s.id)).done
  union all select case q.kind when 'FINDING' then 'INSPECTION' else q.kind end, q.title, 'FINDING ' || q.about, q.due_on, q.amount, q.currency, q.id::text, null from cst.finding q where q.tenant_id = p_tenant and q.removed_at is null and q.done_on is null
  union all select 'DISPUTE', 'DSP-' || lpad(q.case_no::text, 4, '0') || ' · ' || left(q.subject, 120), 'STAGE ' || q.stage, q.appeal_until, q.amount, q.currency, q.id::text, q.shipment_id from cst.dispute q where q.tenant_id = p_tenant and q.removed_at is null and q.status = 'OPEN'
  union all select 'DISPUTE', concat_ws(' · ', n.norm_no, q.material), 'INDUSTRIAL', null, q.impact, q.currency, q.id::text, null from cst.norm_dispute q join cst.norm n on n.id = q.submission_id where q.tenant_id = p_tenant and q.status not in ('CLOSED', 'REVISED') $$;

-- 5. What the page reads and what a person does ----------------------------------------------------------------------------------------------

create function public.fn_compliance_register() returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not public.fn_module_on(v_t, 'CST') then return '{}'; end if;
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  return jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'today', public.fn_today(),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', coalesce(u.full_name, u.username)) order by coalesce(u.full_name, u.username)) from public.users u where u.tenant_id = v_t and u.is_active and u.removed_at is null), '[]'),
    'rows', coalesce((select jsonb_agg(to_jsonb(q) || jsonb_build_object('shipment', (select s.reference from public.shipments s where s.id = q.shipment_id))) from (select r.* from cst.fn_register(v_t) r where r.shipment_id is null or not public.fn_shipment_module_off(r.shipment_id) order by r.due nulls last, r.kind, r.what limit 2000) q), '[]'),
    'disputes', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'no', 'DSP-' || lpad(q.case_no::text, 4, '0'), 'shipment_id', q.shipment_id, 'shipment', (select s.reference from public.shipments s where s.id = q.shipment_id), 'declaration', q.declaration_id, 'line', q.line_id, 'declaration_no', d.declaration_no, 'line_no', (select l.line_no from cst.declaration_line l where l.id = q.line_id), 'about', q.about, 'subject', q.subject, 'our_position', q.our_position,
        'customs_position', q.customs_position, 'legal_basis', q.legal_basis, 'amount', q.amount, 'currency', q.currency, 'final_amount', q.final_amount, 'opened_on', q.opened_on, 'reference', q.reference, 'appeal_until', q.appeal_until, 'responsible', q.responsible, 'person', (select u.full_name from public.users u where u.id = q.responsible), 'stage', q.stage, 'status', q.status, 'closed_on', q.closed_on, 'outcome', q.outcome,
        'steps', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'stage', x.stage, 'on', x.on_day, 'reference', x.reference, 'note', x.note, 'by', (select u.full_name from public.users u where u.id = x.created_by)) order by x.on_day, x.created_at) from cst.dispute_step x where x.dispute_id = q.id), '[]')) order by q.status <> 'OPEN', q.case_no desc)
      from cst.dispute q left join cst.declaration d on d.id = q.declaration_id where q.tenant_id = v_t and q.removed_at is null and (q.shipment_id is null or not public.fn_shipment_module_off(q.shipment_id))), '[]'),
    'findings', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'kind', q.kind, 'parent', q.parent_id, 'about', q.about, 'title', q.title, 'found_by', q.found_by, 'found_on', q.found_on, 'reference', q.reference, 'legal_basis', q.legal_basis, 'declaration', q.declaration_id, 'declaration_no', (select d.declaration_no from cst.declaration d where d.id = q.declaration_id), 'amount', q.amount, 'currency', q.currency,
        'responsible', q.responsible, 'person', (select u.full_name from public.users u where u.id = q.responsible), 'due_on', q.due_on, 'note', q.note, 'done_on', q.done_on, 'done_how', q.done_how) order by q.done_on is not null, q.due_on, q.created_at) from cst.finding q where q.tenant_id = v_t and q.removed_at is null), '[]'),
    'declarations', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'lines', (select jsonb_agg(jsonb_build_object('id', l.id, 'line', l.line_no, 'item', coalesce(l.item_code, l.description)) order by l.line_no) from cst.declaration_line l where l.declaration_id = d.id)) order by coalesce(d.lodged_at, d.created_at) desc) from (select x.* from cst.declaration x where x.tenant_id = v_t and x.declaration_no is not null and x.status <> 'CANCELLED' and (x.shipment_id is null or not public.fn_shipment_module_off(x.shipment_id)) order by coalesce(x.lodged_at, x.created_at) desc limit 300) d), '[]'));
end $$;

create function cst.fn_compliance_person(p_tenant uuid, p_user text) returns uuid language plpgsql stable set search_path to '' as $$
declare v uuid := nullif(p_user, '')::uuid;
begin
  if v is not null and not exists (select 1 from public.users u where u.id = v and u.tenant_id = p_tenant and u.is_active and u.removed_at is null) then raise exception 'Choose a person of your organization'; end if;
  return v;
end $$;

create function public.fn_dispute_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); v_t uuid; q cst.dispute; d cst.declaration; v_id uuid := (v ->> 'id')::uuid; v_line uuid := (v ->> 'line')::uuid; v_cur text; v_on date := coalesce((v ->> 'opened_on')::date, public.fn_today());
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  if v_id is null then raise exception 'Unknown step'; end if;
  select * into q from cst.dispute x where x.id = v_id for update;
  if q.id is not null and (q.tenant_id <> v_t or q.removed_at is not null or public.fn_shipment_module_off(q.shipment_id)) then raise exception 'This dispute was not found'; end if;
  if q.status <> 'OPEN' then raise exception 'This dispute is closed. Open it again first' using errcode = 'BKORD'; end if;
  if v_line is not null then select x.* into d from cst.declaration x join cst.declaration_line l on l.declaration_id = x.id where l.id = v_line; else select x.* into d from cst.declaration x where x.id = coalesce((v ->> 'declaration')::uuid, q.declaration_id); end if;
  if d.id is null and q.shipment_id is null then raise exception 'Choose the declaration'; end if;
  if d.id is not null and (d.tenant_id <> v_t or public.fn_shipment_module_off(d.shipment_id) or q.shipment_id is not null and d.shipment_id is distinct from q.shipment_id) then raise exception 'Declaration not found'; end if;
  if v ->> 'subject' is null then raise exception 'Say what the dispute is about'; end if;
  if coalesce(v ->> 'about', 'OTHER') not in ('VALUE', 'HS_CODE', 'ORIGIN', 'QUANTITY', 'TREATMENT', 'PENALTY', 'OTHER') then raise exception 'Say what the dispute is about'; end if;
  if v_on > public.fn_today() then raise exception 'This day is in the future'; end if;
  if (v ->> 'appeal_until')::date < v_on then raise exception 'The last day is before the first day'; end if;
  if (v ->> 'amount')::numeric < 0 then raise exception 'An amount cannot be below 0'; end if;
  if v ->> 'amount' is not null then v_cur := coalesce(upper(v ->> 'currency'), cst.fn_base_currency(core.tenant_org(v_t))); if not exists (select 1 from md.cur c where c.cur_code = v_cur) then raise exception 'This currency is not in the list'; end if; end if;
  insert into cst.dispute as x (id, tenant_id, shipment_id, declaration_id, line_id, about, subject, our_position, customs_position, legal_basis, amount, currency, opened_on, reference, appeal_until, responsible, status)
    values (v_id, v_t, coalesce(q.shipment_id, d.shipment_id), d.id, v_line, coalesce(v ->> 'about', 'OTHER'), left(v ->> 'subject', 1000), left(v ->> 'our_position', 4000), left(v ->> 'customs_position', 4000), left(v ->> 'legal_basis', 2000), (v ->> 'amount')::numeric, v_cur, v_on, left(v ->> 'reference', 200), (v ->> 'appeal_until')::date, cst.fn_compliance_person(v_t, v ->> 'responsible'), 'OPEN')
    on conflict (id) do update set declaration_id = excluded.declaration_id, line_id = excluded.line_id, about = excluded.about, subject = excluded.subject, our_position = excluded.our_position, customs_position = excluded.customs_position, legal_basis = excluded.legal_basis, amount = excluded.amount, currency = excluded.currency,
      opened_on = excluded.opened_on, reference = excluded.reference, appeal_until = excluded.appeal_until, responsible = excluded.responsible, updated_at = now();
  return v_id;
end $$;

-- one step of a case: objection, answer, appeal, court, a note with its evidence, the end, or open again
create function public.fn_dispute_step(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); v_t uuid; q cst.dispute; v_id uuid := (v ->> 'id')::uuid; v_stage text := v ->> 'stage'; v_on date := (v ->> 'on')::date;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  select * into q from cst.dispute x where x.id = (v ->> 'dispute')::uuid and x.tenant_id = v_t and x.removed_at is null for update;
  if q.id is null or public.fn_shipment_module_off(q.shipment_id) then raise exception 'This dispute was not found'; end if;
  if v_id is null then raise exception 'Unknown step'; end if;
  if exists (select 1 from cst.dispute_step x where x.id = v_id and x.dispute_id = q.id) then return v_id; end if;
  if v_stage is null or v_stage not in ('OBJECTED', 'REVIEW', 'APPEALED', 'COURT', 'NOTE', 'WON', 'LOST', 'SETTLED', 'REOPENED') then raise exception 'Choose the step'; end if;
  if v_on is null then raise exception 'Enter the day'; end if;
  if v_on > public.fn_today() then raise exception 'This day is in the future'; end if;
  if v_on < q.opened_on then raise exception 'This day is before the dispute began'; end if;
  if v_stage = 'REOPENED' and q.status = 'OPEN' then raise exception 'This dispute is open already'; end if;
  if v_stage not in ('REOPENED', 'NOTE') and q.status <> 'OPEN' then raise exception 'This dispute is closed. Open it again first' using errcode = 'BKORD'; end if;
  if v_stage in ('WON', 'LOST', 'SETTLED', 'REOPENED', 'NOTE') and v ->> 'note' is null then raise exception '%', case when v_stage in ('REOPENED', 'NOTE') then 'Enter the reason' else 'Enter how the dispute ended' end; end if;
  if v_stage in ('OBJECTED', 'APPEALED', 'COURT') and v ->> 'reference' is null then raise exception 'Enter the number of the paper'; end if;
  if (v ->> 'final_amount')::numeric < 0 then raise exception 'An amount cannot be below 0'; end if;
  if v_stage in ('LOST', 'SETTLED') and q.amount is not null and v ->> 'final_amount' is null then raise exception 'Enter the final amount'; end if;
  insert into cst.dispute_step (id, tenant_id, dispute_id, stage, on_day, reference, note) values (v_id, v_t, q.id, v_stage, v_on, left(v ->> 'reference', 200), left(v ->> 'note', 2000));
  if v_stage in ('OBJECTED', 'REVIEW', 'APPEALED', 'COURT') then update cst.dispute x set stage = v_stage, updated_at = now() where x.id = q.id;
  elsif v_stage in ('WON', 'LOST', 'SETTLED') then update cst.dispute x set status = v_stage, closed_on = v_on, outcome = left(v ->> 'note', 1000), final_amount = case when v_stage = 'WON' then coalesce((v ->> 'final_amount')::numeric, 0) else (v ->> 'final_amount')::numeric end, updated_at = now() where x.id = q.id;
  elsif v_stage = 'REOPENED' then update cst.dispute x set status = 'OPEN', closed_on = null, final_amount = null, updated_at = now() where x.id = q.id; end if;
  return v_id;
end $$;

create function public.fn_finding_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v jsonb := (select coalesce(jsonb_object_agg(e.key, btrim(e.value)), '{}') from jsonb_each_text(p) e where btrim(e.value) <> ''); v_t uuid; q cst.finding; f cst.finding; v_id uuid := (v ->> 'id')::uuid; v_do text := coalesce(v ->> 'action', 'SAVE'); v_kind text := v ->> 'kind'; v_on date := (v ->> 'found_on')::date; v_cur text;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  if v_id is null or v_do not in ('SAVE', 'DONE', 'OPEN', 'REMOVE') then raise exception 'Unknown step'; end if;
  select * into q from cst.finding x where x.id = v_id for update;
  if q.id is not null and (q.tenant_id <> v_t or q.removed_at is not null) or q.id is null and v_do <> 'SAVE' then raise exception 'This line was not found'; end if;
  if v_do = 'REMOVE' then
    if v ->> 'why' is null then raise exception 'Enter the reason'; end if;
    update cst.finding x set removed_at = now(), removed_by = auth.uid(), removed_why = left(v ->> 'why', 1000) where x.id = v_id or x.parent_id = v_id and x.removed_at is null;
  elsif v_do = 'DONE' then
    if q.done_on is not null then return v_id; end if;
    if v ->> 'how' is null then raise exception 'Enter what was done'; end if;
    v_on := coalesce((v ->> 'on')::date, public.fn_today());
    if v_on > public.fn_today() then raise exception 'This day is in the future'; end if;
    if v_on < q.found_on then raise exception 'The last day is before the first day'; end if;
    if exists (select 1 from cst.finding x where x.parent_id = v_id and x.removed_at is null and x.done_on is null) then raise exception 'Its corrective actions are still open' using errcode = 'BKORD'; end if;
    update cst.finding x set done_on = v_on, done_how = left(v ->> 'how', 1000), done_by = auth.uid(), updated_at = now() where x.id = v_id;
  elsif v_do = 'OPEN' then
    update cst.finding x set done_on = null, done_how = null, done_by = null, updated_at = now() where x.id = v_id;
  else
    if q.done_on is not null then raise exception 'This line is done. Open it again first' using errcode = 'BKORD'; end if;
    v_kind := coalesce(q.kind, v_kind);
    if v_kind is null or v_kind not in ('FINDING', 'VIOLATION', 'ACTION') then raise exception 'Choose what it is'; end if;
    if v ->> 'title' is null then raise exception 'Enter what was found or what has to be done'; end if;
    if coalesce(v ->> 'about', 'OTHER') not in ('HS_CODE', 'VALUE', 'ORIGIN', 'QUANTITY', 'MOVEMENT', 'DOCUMENTS', 'RECORDS', 'LICENCE', 'DEADLINE', 'OTHER') or coalesce(v ->> 'found_by', 'INTERNAL') not in ('CUSTOMS', 'AUTHORITY', 'INTERNAL', 'AUDITOR') then raise exception 'Choose what it is'; end if;
    if v_on is null or v_on > public.fn_today() then raise exception 'Enter the day it was found, not in the future'; end if;
    if v ->> 'responsible' is null then raise exception 'Choose the responsible person'; end if;
    if v ->> 'due_on' is null then raise exception 'Enter the last day'; end if;
    if (v ->> 'due_on')::date < v_on then raise exception 'The last day is before the first day'; end if;
    if (v ->> 'amount')::numeric < 0 then raise exception 'An amount cannot be below 0'; end if;
    if v ->> 'amount' is not null then v_cur := coalesce(upper(v ->> 'currency'), cst.fn_base_currency(core.tenant_org(v_t))); if not exists (select 1 from md.cur c where c.cur_code = v_cur) then raise exception 'This currency is not in the list'; end if; end if;
    if v ->> 'parent' is not null then
      select * into f from cst.finding x where x.id = (v ->> 'parent')::uuid and x.tenant_id = v_t and x.removed_at is null for update;
      if f.id is null or f.kind = 'ACTION' or v_kind <> 'ACTION' then raise exception 'This line was not found'; end if;
      if f.done_on is not null then raise exception 'This line is done. Open it again first' using errcode = 'BKORD'; end if;
    end if;
    if v ->> 'declaration' is not null and not exists (select 1 from cst.declaration d where d.id = (v ->> 'declaration')::uuid and d.tenant_id = v_t) then raise exception 'Declaration not found'; end if;
    insert into cst.finding as x (id, tenant_id, kind, parent_id, about, title, found_by, found_on, reference, legal_basis, declaration_id, amount, currency, responsible, due_on, note)
      values (v_id, v_t, v_kind, f.id, coalesce(v ->> 'about', 'OTHER'), left(v ->> 'title', 500), coalesce(v ->> 'found_by', 'INTERNAL'), v_on, left(v ->> 'reference', 200), left(v ->> 'legal_basis', 2000), (v ->> 'declaration')::uuid, (v ->> 'amount')::numeric, v_cur, cst.fn_compliance_person(v_t, v ->> 'responsible'), (v ->> 'due_on')::date, left(v ->> 'note', 2000))
      on conflict (id) do update set about = excluded.about, title = excluded.title, found_by = excluded.found_by, found_on = excluded.found_on, reference = excluded.reference, legal_basis = excluded.legal_basis, declaration_id = excluded.declaration_id, amount = excluded.amount, currency = excluded.currency, responsible = excluded.responsible, due_on = excluded.due_on, note = excluded.note, updated_at = now();
    if q.id is null or q.responsible::text is distinct from v ->> 'responsible' then
      perform cst.fn_tell(v_t, array[(v ->> 'responsible')::uuid], case v_kind when 'ACTION' then 'A corrective action waits for you' else 'You are responsible for a compliance finding' end, concat_ws(' · ', v ->> 'due_on', left(v ->> 'title', 200)), '/customs/compliance'); end if;
  end if;
  return v_id;
end $$;

-- the dispute about an HS code begins with both codes and the difference in duty
select pg_temp.patch('public.fn_hs_accepted_save', $a$insert into cst.dispute (id, tenant_id, shipment_id, line_id, about, subject, opened_on, reference, status) values (gen_random_uuid(), v_t, d.shipment_id, l.id, 'HS_CODE', left(v ->> 'why', 1000), public.fn_today(), o.reference, 'OPEN') returning id)$a$,
  $b$insert into cst.dispute (id, tenant_id, shipment_id, line_id, about, subject, our_position, customs_position, amount, currency, opened_on, reference, status) select gen_random_uuid(), v_t, d.shipment_id, l.id, 'HS_CODE', left(v ->> 'why', 1000), 'HS ' || l.hs_code, 'HS ' || o.hs_code, abs((k.j ->> 'difference')::numeric), case when k.j ->> 'difference' is not null then d.currency end, public.fn_today(), o.reference, 'OPEN' from (select cst.fn_hs_pair(l.id) as j) k returning id)$b$);

-- 6. Who may call what -----------------------------------------------------------------------------------------------------------------------

do $$
declare r record;
begin
  for r in select p.oid::regprocedure as f, n.nspname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('fn_compliance_register', 'fn_dispute_save', 'fn_dispute_step', 'fn_finding_save') or n.nspname = 'cst' and p.proname in ('trg_dispute_number', 'fn_register', 'fn_compliance_person') loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    if r.nspname = 'public' then execute format('grant execute on function %s to authenticated', r.f); end if;
  end loop;
end $$;

select public.fn_app_change_note('Compliance', 'The page COMPLIANCE shows sixteen kinds of points in one list, each read from the page where it is kept: licences, permits, guarantees, obligations, reconciliation, HS codes without a decision, missing proof of origin, differences in value, goods moved without a release, missing exit evidence, temporary releases, drawback that was not claimed, inspection findings, disputes, violations and corrective actions. Each dispute with customs has a case file with its number, both positions, the legal basis, the disputed and the final amount, the last day to appeal, a responsible person and all steps. Findings, violations and corrective actions have a responsible person and a last day; a finding closes only after its actions are done.');
