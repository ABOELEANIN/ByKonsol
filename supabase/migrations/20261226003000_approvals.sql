-- V7.0, section 33: approvals in one place, handed over during an absence, and told to somebody else when they wait too long.
-- A stand-in decides only through public.fn_approval_decide: every other right of a manager stays with the manager.

-- 1. Hand-overs ------------------------------------------------------------------------------------------------------------------------------------------------
create table ops.approval_handover (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  from_user uuid not null references public.users (id) on delete cascade,
  to_user uuid not null references public.users (id) on delete cascade,
  first_day date not null,
  last_day date not null,
  note text check (length(note) <= 500),
  created_by uuid references public.users (id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid references public.users (id) on delete set null,
  check (from_user <> to_user), check (last_day >= first_day and last_day - first_day < 92)
);
comment on table ops.approval_handover is '[Hand-over of approvals|Organization|first_day|last_day,note] A manager who is away lets another person of the organization approve in the meantime. It ends by itself on the last day, or when the manager is no manager any more.';
create index ix_approval_handover_tenant on ops.approval_handover (tenant_id, last_day);
create index ix_approval_handover_from on ops.approval_handover (from_user);
create index ix_approval_handover_to on ops.approval_handover (to_user);
create index ix_approval_handover_created on ops.approval_handover (created_by);
create index ix_approval_handover_ended on ops.approval_handover (ended_by);

create table ops.approval_decision (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null,
  item text not null,
  label text not null,
  decision text not null check (decision in ('APPROVED', 'REFUSED')),
  note text check (length(note) <= 2000),
  handover_id uuid references ops.approval_handover (id),
  decided_by uuid references public.users (id) on delete set null default auth.uid(),
  decided_at timestamptz not null default now()
);
comment on table ops.approval_decision is '[Decisions on the approvals page|Organization|label|kind,decision,note] Who approved or refused what on the page APPROVALS, and for whom. Never changed.';
comment on column ops.approval_decision.handover_id is 'The hand-over that gave the right to decide; empty: a manager decided in the own name';
create index ix_approval_decision_tenant on ops.approval_decision (tenant_id, id desc);
create index ix_approval_decision_handover on ops.approval_decision (handover_id);
create index ix_approval_decision_by on ops.approval_decision (decided_by);

create table ops.approval_setting (
  tenant_id uuid primary key references core.organizations (organization_id),
  remind_days integer not null default 3 check (remind_days between 1 and 60),
  late_days integer not null default 7 check (late_days between 2 and 90),
  updated_at timestamptz not null default now(),
  check (late_days > remind_days)
);
comment on table ops.approval_setting is '[Reminders of approvals|Organization|tenant_id|remind_days,late_days] After how many days an approval that waits is told to the managers again, and after how many to the Logistics Director. Without a row: 3 and 7 days.';

create table ops.approval_notice (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null,
  item text not null,
  waits_since timestamptz not null,
  step text not null check (step in ('REMINDER', 'LATE')),
  people uuid[] not null,
  told_at timestamptz not null default now(),
  unique (tenant_id, kind, item, waits_since, step)
);
comment on table ops.approval_notice is '[Reminders sent for approvals|Organization|item|kind,step,told_at] Which approval was told to whom because it waited too long. Each step is told once.';

-- lets the functions of the single steps accept a stand-in, only inside one call of public.fn_approval_decide
create table ops.approval_pass (
  user_id uuid not null, tx xid8 not null default pg_current_xact_id(), primary key (user_id, tx)
);
comment on table ops.approval_pass is '[Approval under way|Organization|user_id|user_id] Holds a row only while a stand-in decides, and is empty outside of that moment. Nobody can read or write it.';
alter table ops.approval_pass enable row level security;
revoke all on ops.approval_pass from public, anon, authenticated;
create policy "nobody" on ops.approval_pass for select to authenticated using (false);

do $$ declare t text; begin
  foreach t in array array['approval_handover', 'approval_decision', 'approval_setting', 'approval_notice'] loop
    execute format('alter table ops.%I enable row level security', t);
    execute format('revoke all on ops.%I from public, anon, authenticated', t);
    execute format('grant select on ops.%I to authenticated', t);
    execute format('create policy tenant_read on ops.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    perform audit.fn_attach(format('ops.%I', t)::regclass, '{}');
  end loop;
end $$;
create policy "managers and the two people: read" on ops.approval_handover as restrictive for select to authenticated using ((select public.fn_is_manager()) or (select auth.uid()) in (from_user, to_user));
create policy "managers and the own ones: read" on ops.approval_decision as restrictive for select to authenticated using ((select public.fn_is_manager()) or decided_by = (select auth.uid()));
create policy "managers: read" on ops.approval_setting as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "managers: read" on ops.approval_notice as restrictive for select to authenticated using ((select public.fn_is_manager()));
create trigger trg_10_append_only before update or delete on ops.approval_decision for each row execute function goods_services.guard_append_only();

-- 2. Who may decide ----------------------------------------------------------------------------------------------------------------------------------------------
create function ops.fn_managers(p_tenant uuid) returns table (user_id uuid, director boolean) language sql stable set search_path = '' as $$
  select u.id, u.portal_role = 'logistics_director' from public.users u where u.is_active and u.removed_at is null and (u.tenant_id = p_tenant and u.portal_role in ('logistics_manager', 'stakeholder_admin')
    or u.portal_role = 'logistics_director' and exists (select 1 from public.director_organizations d where d.user_id = u.id and d.tenant_id = p_tenant and d.ended_at is null))
$$;
-- hand-overs that count today: both people are still what they were
create function ops.fn_handovers_now(p_tenant uuid) returns setof ops.approval_handover language sql stable set search_path = '' as $$
  select h.* from ops.approval_handover h join public.users u on u.id = h.to_user where h.tenant_id = p_tenant and h.ended_at is null and current_date between h.first_day and h.last_day
    and u.tenant_id = p_tenant and u.is_active and u.removed_at is null and u.role not in ('EXTERNAL', 'VIEWER') and h.from_user in (select m.user_id from ops.fn_managers(p_tenant) m)
$$;
create or replace function ops.fn_approvers(p_tenant uuid) returns uuid[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(x.id), '{}') from (select m.user_id as id from ops.fn_managers(p_tenant) m union select h.to_user from ops.fn_handovers_now(p_tenant) h) x
$$;
create function ops.fn_pass_now() returns boolean language sql stable set search_path = '' as $$
  select exists (select 1 from ops.approval_pass p where p.user_id = auth.uid() and p.tx = pg_current_xact_id_if_assigned())
$$;
create or replace function ops.fn_may_decide() returns boolean language sql stable security definer set search_path = '' as $$ select public.fn_is_manager() or ops.fn_pass_now() $$;
revoke all on function ops.fn_managers(uuid), ops.fn_handovers_now(uuid), ops.fn_pass_now() from public, anon, authenticated;

create or replace function cst.fn_manager_tenant() returns uuid language plpgsql set search_path = '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() and not ops.fn_pass_now() then raise exception 'Only a manager can change guarantees and claims' using errcode = '42501'; end if;
  if not public.fn_module_on(v_t, 'CST') then raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.claims ' || v_t, 0));
  return v_t;
end $$;

-- 3. Everything that waits for the approval of a second person ------------------------------------------------------------------------------------------------------
-- yes and no are the steps that the decision takes; no is empty where the step cannot be refused here
create function ops.fn_waiting(p_tenant uuid) returns table (kind text, item text, label text, amount numeric, currency text, prepared_by uuid, since timestamptz, page text, yes text, no text) language sql stable set search_path = '' as $$
  select w.* from (
    select 'CUSTOMS'::text as module, 'CLAIM'::text as kind, c.id::text as item, concat_ws(' · ', c.claim_no, c.programme) as label, (select m.claimed from cst.fn_claim_money(c.id) m) as amount, c.currency, c.prepared_by,
        coalesce((select max(e.created_at) from cst.claim_event e where e.claim_id = c.id and e.action = 'REVIEW'), c.updated_at) as since, '/customs/claims' as page, 'APPROVE' as yes, 'BACK' as no from cst.claim c where c.tenant_id = p_tenant and c.status = 'REVIEW'
    union all select 'CUSTOMS', 'SETTLEMENT', s.id::text, concat_ws(' · ', s.settlement_no, s.product), s.principal + s.vat_on_duty + s.other_duty, s.currency, s.prepared_by, s.updated_at, '/customs/settlements',
        case when s.internal = 'REVIEWED' then 'APPROVE' when s.customs = 'ASSESSED' then 'ACCEPT' else 'AUTHORISE' end, case when s.internal = 'REVIEWED' then 'BACK' when s.customs = 'ASSESSED' then 'DISPUTE' end
      from cst.settlement s where s.tenant_id = p_tenant and (s.internal = 'REVIEWED' or s.internal = 'APPROVED' and (s.customs = 'ASSESSED' or s.customs = 'ACCEPTED' and s.authorised_at is null))
    union all select 'CUSTOMS', 'CHARGE_RULE', r.id::text, concat_ws(' · ', r.regime, trim_scale(r.month_pct) || ' %', r.valid_from), null, null, r.created_by, r.created_at, '/customs/settlements', 'APPROVE', 'REFUSE' from cst.charge_rule r where r.tenant_id = p_tenant and r.status = 'PROPOSED'
    union all select 'CUSTOMS', 'OBLIGATION', m.id::text, concat_ws(' · ', d.declaration_no, m.reference), m.amount, 'EGP', m.created_by, m.created_at, '/customs/obligations', 'APPROVE', 'REFUSE'
      from cst.obligation_move m join cst.declaration_line l on l.id = m.line_id join cst.declaration d on d.id = l.declaration_id where m.tenant_id = p_tenant and m.status = 'DRAFT'
    union all select 'CUSTOMS', 'DIFFERENCE', a.id::text, concat_ws(' · ', e.exposure_no, a.reference), a.duty + a.vat, e.currency, a.prepared_by, a.created_at, '/customs/settlements', 'APPROVE', 'REFUSE' from cst.exposure_answer a join cst.exposure e on e.id = a.exposure_id where a.tenant_id = p_tenant and a.status = 'PROPOSED'
    union all select 'CUSTOMS', 'REGIME', m.id::text, concat_ws(' · ', m.move_no, m.item_code, m.lot_no), null, null, m.prepared_by, m.created_at, '/customs/obligations', 'APPROVE', 'WITHDRAW' from cst.regime_move m where m.tenant_id = p_tenant and m.status = 'DRAFT'
    union all select 'LCM', 'COST', a.id::text, concat_ws(' · ', a.adjustment_no, a.reference), null, a.currency, coalesce(a.prepared_by, a.reviewed_by), a.updated_at, '/customs/cost-adjustments', 'APPROVED', 'BACK' from cst.cost_adjustment a where a.tenant_id = p_tenant and a.status = 'REVIEWED'
    union all select 'LCM', 'BILL', b.id::text, concat_ws(' · ', c.party_name, b.bill_no, b.consignment_ref), b.amount, b.currency, b.prepared_by, b.created_at, '/customs/landed-cost', 'ACCEPT', 'DISPUTE' from ops.service_bill b join ops.contract c on c.id = b.contract_id where b.tenant_id = p_tenant and b.status = 'DIFFERS'
    union all select 'ICA', 'NORM', n.id::text, concat_ws(' · ', n.norm_no, n.item_code), null, null, n.prepared_by, n.created_at, '/customs/ica', 'APPROVE', 'WITHDRAW' from cst.norm n where n.tenant_id = p_tenant and n.status = 'DRAFT' and n.layer <> 'SUBMITTED'
    union all select 'ICA', 'YEAR', r.id::text, concat_ws(' · ', y.code, r.version), null, null, r.prepared_by, (select max(s.created_at) from cst.yearly_step s where s.report_id = r.id and s.undone_why is null), '/customs/yearly', 'APPROVAL', null
      from cst.yearly_report r join cst.fiscal_year y on y.id = r.year_id where r.tenant_id = p_tenant and r.status = 'CURRENT' and y.status = 'OPEN' and (select count(*) from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and cst.fn_step_rank(s.step) = 1) = 5
        and not exists (select 1 from cst.yearly_step s where s.report_id = r.id and s.undone_why is null and s.step = 'APPROVAL')
    union all select 'IDA', 'LICENCE', l.id::text, concat_ws(' · ', l.licence_no, l.activity), null, null, l.prepared_by, l.created_at, '/customs/ida', 'APPROVE', 'WITHDRAW' from cst.ida_licence l where l.tenant_id = p_tenant and l.status = 'DRAFT'
    union all select 'IDA', 'NEED', n.id::text, concat_ws(' · ', n.need_no, n.first_day), null, null, n.prepared_by, n.created_at, '/customs/ida', 'APPROVE', 'WITHDRAW' from cst.ida_need n where n.tenant_id = p_tenant and n.status = 'DRAFT' and n.layer <> 'SUBMITTED'
    union all select 'IDA', 'CONTENT', c.id::text, concat_ws(' · ', c.content_no, c.item_code), null, null, c.prepared_by, c.created_at, '/customs/ida', 'APPROVE', 'WITHDRAW' from cst.ida_content c where c.tenant_id = p_tenant and c.status = 'DRAFT'
    union all select 'ZONES', 'CERTIFICATE', c.id::text, concat_ws(' · ', c.certificate_no, c.item_code), null, c.currency, c.prepared_by, c.created_at, '/customs/zones', 'APPROVE', 'CANCEL' from cst.component_certificate c where c.tenant_id = p_tenant and c.status = 'DRAFT'
    union all select 'COO', 'PROOF', o.id::text, concat_ws(' · ', o.proof_no, o.origin_country), null, null, o.prepared_by, o.created_at, '/customs/origin', 'CONFIRM', 'REVOKE' from cst.origin_proof o where o.tenant_id = p_tenant and o.status = 'DRAFT'
    union all select null, 'PURCHASE', q.id::text, concat_ws(' · ', q.request_no, left(q.purpose, 120)), (select sum(l.qty * l.price_guess) from ops.purchase_request_line l where l.request_id = q.id), q.currency, q.prepared_by, q.submitted_at, '/purchase-requests', 'APPROVE', 'REFUSE' from ops.purchase_request q where q.tenant_id = p_tenant and q.status = 'SUBMITTED'
  ) v cross join lateral (select v.kind, v.item, v.label, round(v.amount, 2), v.currency, v.prepared_by, v.since, v.page, v.yes, v.no) w (kind, item, label, amount, currency, prepared_by, since, page, yes, no)
  where v.module is null or public.fn_module_on(p_tenant, 'CST') and case v.module when 'CUSTOMS' then true when 'ZONES' then public.fn_module_on(p_tenant, 'FZN') or public.fn_module_on(p_tenant, 'EZN') else public.fn_module_on(p_tenant, v.module) end
$$;
-- why this person cannot decide about it, empty if possible; and the hand-over that gives the right
create function ops.fn_decide_right(p_tenant uuid, p_prepared uuid, out handover uuid, out why text) language plpgsql stable set search_path = '' as $$
declare v_two boolean := coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = p_tenant), true);
begin
  if v_two and p_prepared = auth.uid() then why := 'OWN'; return; end if;
  if public.fn_is_manager() then return; end if;
  -- the stand-in has the right of the absent manager, and that manager could not approve the own work either
  select h.id into handover from ops.fn_handovers_now(p_tenant) h where h.to_user = auth.uid() and (not v_two or h.from_user is distinct from p_prepared) order by h.first_day, h.id limit 1;
  if handover is null then why := 'FOR_PREPARER'; end if;
end $$;
revoke all on function ops.fn_waiting(uuid), ops.fn_decide_right(uuid, uuid) from public, anon, authenticated;

create function public.fn_approval_decide(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); w record; r record; v_yes boolean := (p ->> 'approve')::boolean; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000); act text; v_step jsonb;
begin
  if v_t is null or not public.fn_is_manager() and not exists (select 1 from ops.fn_handovers_now(v_t) h where h.to_user = auth.uid()) then raise exception 'Only a manager, or a person who stands in for one, can approve here' using errcode = '42501'; end if;
  if v_yes is null then raise exception 'Choose approve or refuse'; end if;
  select * into w from ops.fn_waiting(v_t) x where x.kind = p ->> 'kind' and x.item = p ->> 'item';
  if w.kind is null then raise exception 'This does not wait for an approval any more'; end if;
  select * into r from ops.fn_decide_right(v_t, w.prepared_by);
  -- refusing the own work is always possible for a manager, as on the page of the record
  if r.why = 'OWN' and (v_yes or not public.fn_is_manager()) then raise exception 'Another person than the one who prepared it has to approve it' using errcode = '42501'; end if;
  if r.why = 'FOR_PREPARER' then raise exception 'You stand in for the person who prepared this. Another manager has to decide.' using errcode = '42501'; end if;
  act := case when v_yes then w.yes else w.no end;
  if act is null then raise exception 'This cannot be refused here. Open its page.'; end if;
  if not v_yes and v_note is null then raise exception 'Enter the reason'; end if;
  if r.handover is not null then insert into ops.approval_pass (user_id) values (auth.uid()); end if;
  v_step := jsonb_build_object('id', w.item, 'action', act, 'note', v_note);
  case w.kind
    when 'CLAIM' then perform public.fn_rcv_claim_event_save(v_step || jsonb_build_object('claim_id', w.item));
    when 'SETTLEMENT' then perform public.fn_stl_step(v_step);
    when 'CHARGE_RULE' then perform public.fn_stl_rule_step(w.item::bigint, act, v_note);
    when 'OBLIGATION' then perform public.fn_obl_move_step(v_step);
    when 'DIFFERENCE' then perform public.fn_exp_answer_step(w.item::uuid, act, v_note);
    when 'REGIME' then perform public.fn_rgm_step(v_step);
    when 'COST' then perform public.fn_lca_step(v_step);
    when 'BILL' then perform public.fn_bill_step(w.item::uuid, act, v_step);
    when 'NORM' then perform public.fn_ica_norm_step(v_step);
    when 'YEAR' then perform public.fn_fyr_step(jsonb_build_object('report_id', w.item, 'step', act, 'note', v_note));
    when 'LICENCE' then perform public.fn_ida_licence_step(v_step);
    when 'NEED' then perform public.fn_ida_need_step(v_step);
    when 'CONTENT' then perform public.fn_ida_content_step(v_step);
    when 'CERTIFICATE' then perform public.fn_zone_certificate_step(v_step);
    when 'PROOF' then perform public.fn_coo_proof_step(v_step);
    when 'PURCHASE' then perform public.fn_purchase_request_step(w.item::uuid, act, v_note);
  end case;
  delete from ops.approval_pass x where x.user_id = auth.uid();
  insert into ops.approval_decision (tenant_id, kind, item, label, decision, note, handover_id) values (v_t, w.kind, w.item, w.label, case when v_yes then 'APPROVED' else 'REFUSED' end, v_note, r.handover);
end $$;

create function public.fn_approval_handover_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_from uuid := coalesce(nullif(p ->> 'from_user', '')::uuid, auth.uid()); v_to uuid := nullif(p ->> 'to_user', '')::uuid; v_first date := nullif(p ->> 'first_day', '')::date; v_last date := nullif(p ->> 'last_day', '')::date; v_id uuid; h ops.approval_handover;
begin
  if v_t is null or not public.fn_is_manager() then raise exception 'Only a manager can hand over approvals' using errcode = '42501'; end if;
  if nullif(p ->> 'end', '') is not null then
    select * into h from ops.approval_handover x where x.id = (p ->> 'end')::uuid and x.tenant_id = v_t for update;
    if h.id is null then raise exception 'Hand-over not found'; end if;
    if h.ended_at is not null or h.last_day < current_date then raise exception 'This hand-over has ended already'; end if;
    update ops.approval_handover set ended_at = now(), ended_by = auth.uid() where id = h.id;
    return h.id;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('ops.approval_handover ' || v_t, 0));
  if not exists (select 1 from ops.fn_managers(v_t) m where m.user_id = v_from) then raise exception 'Choose the manager who is away'; end if;
  if v_to is null or not exists (select 1 from public.users u where u.id = v_to and u.tenant_id = v_t and u.is_active and u.removed_at is null and u.role not in ('EXTERNAL', 'VIEWER')) then raise exception 'Choose a person of this organization'; end if;
  if exists (select 1 from ops.fn_managers(v_t) m where m.user_id = v_to) then raise exception 'This person is a manager and can approve already'; end if;
  if v_first is null or v_last is null or v_last < v_first then raise exception 'Enter the first and the last day'; end if;
  if v_first < current_date then raise exception 'The first day lies in the past'; end if;
  if v_last - v_first >= 92 then raise exception 'Up to three months at a time'; end if;
  if exists (select 1 from ops.approval_handover x where x.tenant_id = v_t and x.from_user = v_from and x.ended_at is null and x.first_day <= v_last and x.last_day >= v_first) then raise exception 'The approvals of this manager are handed over in these days already'; end if;
  insert into ops.approval_handover (tenant_id, from_user, to_user, first_day, last_day, note) values (v_t, v_from, v_to, v_first, v_last, left(nullif(trim(p ->> 'note'), ''), 500)) returning id into v_id;
  perform cst.fn_tell(v_t, array[v_to], 'You approve for a manager who is away', concat_ws(' · ', (select u.full_name from public.users u where u.id = v_from), v_first, v_last), '/approvals');
  return v_id;
end $$;

create function public.fn_approval_setting_save(p_remind integer, p_late integer) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null or not public.fn_is_manager() then raise exception 'Only a manager can change this' using errcode = '42501'; end if;
  if p_remind is null or p_late is null or p_remind not between 1 and 60 or p_late not between 2 and 90 or p_late <= p_remind then raise exception 'Enter 1 to 60 days for the reminder, and more days for the message to the Logistics Director'; end if;
  insert into ops.approval_setting (tenant_id, remind_days, late_days) values (v_t, p_remind, p_late) on conflict (tenant_id) do update set remind_days = excluded.remind_days, late_days = excluded.late_days, updated_at = now();
end $$;

create function public.fn_approvals() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid := public.current_tenant_id(); v_manager boolean := public.fn_is_manager();
begin
  if not ops.fn_works_here() then raise exception 'Only people of the organization can see this' using errcode = '42501'; end if;
  return jsonb_build_object('manager', v_manager, 'me', auth.uid(),
    'stands_in', (select coalesce(jsonb_agg(jsonb_build_object('name', u.full_name, 'last_day', h.last_day) order by h.last_day), '[]') from ops.fn_handovers_now(v_t) h join public.users u on u.id = h.from_user where h.to_user = auth.uid()),
    'setting', (select jsonb_build_object('remind', coalesce(max(s.remind_days), 3), 'late', coalesce(max(s.late_days), 7)) from ops.approval_setting s where s.tenant_id = v_t),
    'waiting', case when v_manager or exists (select 1 from ops.fn_handovers_now(v_t) h where h.to_user = auth.uid()) then
      (select coalesce(jsonb_agg(jsonb_build_object('kind', w.kind, 'item', w.item, 'label', w.label, 'amount', w.amount, 'currency', w.currency, 'since', w.since, 'days', current_date - w.since::date, 'page', w.page, 'step', w.yes, 'can_refuse', w.no is not null, 'why', r.why,
        'by', (select u.full_name from public.users u where u.id = w.prepared_by)) order by w.since), '[]') from ops.fn_waiting(v_t) w cross join lateral ops.fn_decide_right(v_t, w.prepared_by) r) else '[]' end,
    'people', case when v_manager then (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name, 'manager', exists (select 1 from ops.fn_managers(v_t) m where m.user_id = u.id)) order by u.full_name), '[]') from public.users u
        where u.is_active and u.removed_at is null and (u.tenant_id = v_t and u.role not in ('EXTERNAL', 'VIEWER') or u.id in (select m.user_id from ops.fn_managers(v_t) m))) else '[]' end,
    'handovers', (select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'from', f.full_name, 'to', t.full_name, 'first_day', h.first_day, 'last_day', h.last_day, 'note', h.note, 'ended_on', h.ended_at::date,
          'state', case when h.ended_at is not null then 'ENDED' when h.last_day < current_date then 'OVER' when h.first_day > current_date then 'COMING' when exists (select 1 from ops.fn_handovers_now(v_t) n where n.id = h.id) then 'NOW' else 'OFF' end) order by h.first_day desc, h.created_at desc), '[]')
        from (select * from ops.approval_handover x where x.tenant_id = v_t and (v_manager or auth.uid() in (x.from_user, x.to_user)) order by x.first_day desc limit 200) h join public.users f on f.id = h.from_user join public.users t on t.id = h.to_user),
    'decisions', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'kind', d.kind, 'label', d.label, 'decision', d.decision, 'note', d.note, 'day', d.decided_at, 'by', (select u.full_name from public.users u where u.id = d.decided_by),
          'for', (select u.full_name from ops.approval_handover h join public.users u on u.id = h.from_user where h.id = d.handover_id)) order by d.id desc), '[]')
        from (select * from ops.approval_decision x where x.tenant_id = v_t and (v_manager or x.decided_by = auth.uid()) order by x.id desc limit 500) d));
end $$;

-- 4. What waits too long ------------------------------------------------------------------------------------------------------------------------------------------
create function ops.fn_approval_tell(p_tenant uuid) returns void language plpgsql set search_path = '' as $$
declare v_remind integer; v_late integer; v_step text; v_days integer; v_people uuid[]; v_lines text[]; v_told uuid[];
begin
  select coalesce(max(s.remind_days), 3), coalesce(max(s.late_days), 7) into v_remind, v_late from ops.approval_setting s where s.tenant_id = p_tenant;
  foreach v_step in array array['REMINDER', 'LATE'] loop
    v_days := case v_step when 'REMINDER' then v_remind else v_late end;
    -- late: the Logistics Director; without one the managers hear it again
    select coalesce(case when v_step = 'LATE' then array_agg(m.user_id) filter (where m.director) end, ops.fn_approvers(p_tenant)) into v_people from ops.fn_managers(p_tenant) m;
    continue when cardinality(v_people) = 0;
    with new as (insert into ops.approval_notice (tenant_id, kind, item, waits_since, step, people)
        select p_tenant, w.kind, w.item, w.since, v_step, v_people from ops.fn_waiting(p_tenant) w where current_date - w.since::date >= v_days on conflict do nothing returning kind, item)
      select array_agg(w.label || ' · ' || (current_date - w.since::date) order by w.since) into v_lines from new n join ops.fn_waiting(p_tenant) w on w.kind = n.kind and w.item = n.item;
    if v_lines is not null then
      v_told := cst.fn_tell(p_tenant, v_people, case v_step when 'REMINDER' then 'Approvals that wait' else 'Approvals that wait too long' end,
        array_to_string(v_lines[1:10], E'\n') || case when cardinality(v_lines) > 10 then E'\n+ ' || cardinality(v_lines) - 10 else '' end, '/approvals');
    end if;
  end loop;
end $$;
create function ops.fn_approval_job() returns void language plpgsql set search_path = '' as $$
declare t record;
begin
  for t in select distinct u.tenant_id from public.users u join core.organizations o on o.organization_id = u.tenant_id where u.is_active and u.removed_at is null and u.tenant_id is not null order by 1 loop
    -- one organization that fails does not keep the others waiting
    begin perform ops.fn_approval_tell(t.tenant_id);
    exception when others then insert into public.app_error_log (path, message) values ('ops.fn_approval_job', left(sqlerrm, 1000)); end;
  end loop;
end $$;
revoke all on function ops.fn_approval_tell(uuid), ops.fn_approval_job() from public, anon, authenticated;
select cron.schedule('approvals-waiting', '15 5 * * *', 'select ops.fn_approval_job()');

revoke all on function public.fn_approval_decide(jsonb), public.fn_approval_handover_save(jsonb), public.fn_approval_setting_save(integer, integer), public.fn_approvals() from public, anon;
grant execute on function public.fn_approval_decide(jsonb), public.fn_approval_handover_save(jsonb), public.fn_approval_setting_save(integer, integer), public.fn_approvals() to authenticated;

select public.fn_app_change_note('Organization', 'New page APPROVALS: everything that waits for a second person in one list, with approve and refuse. A manager who is away hands approvals over to another person for up to three months; the history shows who decided for whom. After 3 days the managers are reminded, after 7 days the Logistics Director is told; both numbers can be changed.');
