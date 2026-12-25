-- Release 28, part D (programme V7.0, sections 20 and 21). When an assessment of customs is accepted, the change of the landed cost is prepared by
-- the app itself, once for each settlement, and Finance gets a message when it is approved. What could not be prepared says why and is tried again.
create table cst.cost_job (
  settlement_id uuid primary key references cst.settlement (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  status text not null default 'PENDING' check (status in ('PENDING', 'DONE', 'FAILED')),
  tries integer not null default 0,
  error text check (length(error) <= 1000),
  adjustment_id uuid references cst.cost_adjustment (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table cst.cost_job is '[Landed cost after a settlement|Customs|settlement_id|status,tries,error] For each settlement whose assessment was accepted: whether the change of the landed cost was prepared, and if not, why. One row for each settlement, so nothing is prepared twice.';
create index ix_cost_job_tenant on cst.cost_job (tenant_id);
create index ix_cost_job_adjustment on cst.cost_job (adjustment_id);
create index ix_cost_job_open on cst.cost_job (updated_at) where status <> 'DONE';
alter table cst.cost_job enable row level security;
revoke all on cst.cost_job from public, anon, authenticated;
grant select on cst.cost_job to authenticated;
create policy tenant_read on cst.cost_job for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on cst.cost_job as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on cst.cost_job as restrictive for select to authenticated using (not (select public.fn_my_module_off('LCM')));
select audit.fn_attach('cst.cost_job');

-- One message to people of an organization; nobody of them left means its managers
create function cst.fn_tell(p_tenant uuid, p_users uuid[], p_title text, p_message text, p_page text) returns void language plpgsql security definer set search_path = '' as $$
declare v_users uuid[];
begin
  select array_agg(u.id) into v_users from public.users u where u.id = any (p_users) and u.is_active and u.removed_at is null;
  if v_users is null then select array_agg(u.id) into v_users from public.users u where u.is_active and u.removed_at is null and (u.tenant_id = p_tenant and u.portal_role in ('logistics_manager', 'stakeholder_admin')
      or u.portal_role = 'logistics_director' and exists (select 1 from public.director_organizations d where d.user_id = u.id and d.tenant_id = p_tenant and d.ended_at is null)); end if;
  -- a message to nobody would be read by everyone
  if v_users is not null then insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page) values (p_tenant, p_title, p_message, v_users, p_page); end if;
end $$;
revoke all on function cst.fn_tell(uuid, uuid[], text, text, text) from public, anon, authenticated;

/* Prepares the change of the landed cost of one settlement, or brings an open one up to the newest assessment. Called again it changes nothing.
   Its preparer is nobody: whoever reviews it may not approve it. */
create function cst.fn_cost_follow(p_settlement uuid) returns text language plpgsql security definer set search_path = '' as $$
declare s cst.settlement; a cst.cost_adjustment; v_regime text; v_cur text; v_no text; v_finance uuid; v_status text := 'DONE'; v_error text; v_id uuid; v_told boolean := false;
begin
  select * into s from cst.settlement where id = p_settlement;
  if s.id is null or s.internal <> 'APPROVED' or s.customs not in ('ACCEPTED', 'CLOSED') then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.claims ' || s.tenant_id, 0));
  insert into cst.cost_job as j (settlement_id, tenant_id) values (s.id, s.tenant_id) on conflict (settlement_id) do update set updated_at = now();
  if not public.fn_module_on(s.tenant_id, 'LCM') then return 'PENDING'; end if;
  begin
    select * into a from cst.cost_adjustment x where x.settlement_id = s.id and x.status in ('DRAFT', 'REVIEWED') for update;
    if a.id is not null and not exists (select 1 from cst.fn_to_adjust(s.id) x full join (select y.code, y.amount from cst.cost_adjustment_part y where y.adjustment_id = a.id) q on q.code = x.code where coalesce(x.amount, 0) <> coalesce(q.amount, 0)) then v_id := a.id;
    elsif not exists (select 1 from cst.fn_to_adjust(s.id) x where x.amount <> 0) then
      if a.id is not null then
        update cst.cost_adjustment set status = 'WITHDRAWN', updated_at = now() where id = a.id;
        perform cst.fn_adjustment_note(a.id, 'WITHDRAWN', null, s.assessment_no, 'The new assessment changes nothing in the cost');
      end if;
    else
      select d.regime, d.tax_currency into v_regime, v_cur from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = s.line_id;
      if v_cur is distinct from cst.fn_base_currency(core.tenant_org(s.tenant_id)) then raise exception 'The landed cost is counted in %, this declaration in %', cst.fn_base_currency(core.tenant_org(s.tenant_id)), v_cur; end if;
      if a.id is null then
        if cst.fn_day_closed(s.tenant_id, current_date) then raise exception 'The period of % is closed. Choose a day in an open period.', current_date; end if;
        v_no := left(s.settlement_no, 52);
        if exists (select 1 from cst.cost_adjustment x where x.tenant_id = s.tenant_id and x.adjustment_no = v_no) then
          v_no := v_no || '-' || (select min(n) from generate_series(2, 9999) n where not exists (select 1 from cst.cost_adjustment x where x.tenant_id = s.tenant_id and x.adjustment_no = v_no || '-' || n)); end if;
        select x.finance_person into v_finance from cst.cost_adjustment x join public.users u on u.id = x.finance_person and u.is_active and u.removed_at is null where x.tenant_id = s.tenant_id order by x.created_at desc limit 1;
        insert into cst.cost_adjustment (tenant_id, adjustment_no, version, line_id, settlement_id, cause, currency, booked_on, reference, reason, finance_person, prepared_by)
          values (s.tenant_id, v_no, 1 + (select count(*) from cst.cost_adjustment b where b.line_id = s.line_id and b.status <> 'WITHDRAWN'), s.line_id, s.id,
            case v_regime when 'TEMP_ADMISSION' then 'TAD_SETTLEMENT' when 'FREE_ZONE' then 'FZN_SETTLEMENT' when 'ECONOMIC_ZONE' then 'EZN_SETTLEMENT' else 'ADDITIONAL_DUTY' end, v_cur, current_date, left(coalesce(s.assessment_no, s.settlement_no), 200), left(s.cause, 1000), v_finance, null) returning id into v_id;
        perform cst.fn_adjustment_note(v_id, 'PREPARED', null, s.assessment_no, null);
      else
        v_id := a.id;
        update cst.cost_adjustment set status = 'DRAFT', reviewed_by = null, reference = left(coalesce(s.assessment_no, s.settlement_no), 200), updated_at = now() where id = v_id;
        perform cst.fn_adjustment_note(v_id, 'BACK', null, s.assessment_no, 'Customs assessed again');
      end if;
      delete from cst.cost_adjustment_part where adjustment_id = v_id;
      insert into cst.cost_adjustment_part (adjustment_id, tenant_id, code, amount) select v_id, s.tenant_id, x.code, x.amount from cst.fn_to_adjust(s.id) x where x.amount <> 0;
      perform cst.fn_adjustment_build(v_id); v_told := true;
    end if;
  exception when others then v_status := 'FAILED'; v_error := left(sqlerrm, 1000); v_id := null; end;
  update cst.cost_job j set status = v_status, error = v_error, tries = j.tries + 1, adjustment_id = coalesce(v_id, j.adjustment_id), updated_at = now() where j.settlement_id = s.id;
  if v_told and v_status = 'DONE' then perform cst.fn_tell(s.tenant_id, null, 'A change of the landed cost waits for review', concat_ws(' · ', (select x.adjustment_no from cst.cost_adjustment x where x.id = v_id), s.settlement_no, s.assessment_no), '/customs/cost-adjustments'); end if;
  return v_status;
end $$;
revoke all on function cst.fn_cost_follow(uuid) from public, anon, authenticated;

-- Every day: what was not prepared yet, for example because the goods had not arrived
create function cst.fn_cost_jobs_run() returns integer language plpgsql security definer set search_path = '' as $$
declare r record; n integer := 0;
begin
  for r in select j.settlement_id from cst.cost_job j where j.status <> 'DONE' order by j.updated_at limit 500 loop
    if cst.fn_cost_follow(r.settlement_id) = 'DONE' then n := n + 1; end if;
  end loop;
  return n;
end $$;
revoke all on function cst.fn_cost_jobs_run() from public, anon, authenticated;
select cron.schedule('landed-cost-after-settlement', '20 5 * * *', 'select cst.fn_cost_jobs_run()');

create function public.fn_lca_retry(p_settlement uuid) returns text language plpgsql security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant();
  if not exists (select 1 from cst.settlement s where s.id = p_settlement and s.tenant_id = v_t) then raise exception 'Settlement not found'; end if;
  perform cst.fn_cost_follow(p_settlement);
  return (select j.error from cst.cost_job j where j.settlement_id = p_settlement);
end $$;
revoke all on function public.fn_lca_retry(uuid) from public, anon;
grant execute on function public.fn_lca_retry(uuid) to authenticated;

CREATE OR REPLACE FUNCTION public.fn_stl_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; s cst.settlement; act text := p ->> 'action'; v_day date := cst.fn_day(p ->> 'day'); v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_amounts jsonb;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  select * into s from cst.settlement where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if s.id is null then raise exception 'Settlement not found'; end if;
  if act in ('SUBMIT', 'ASSESS', 'CLOSE') and v_ref is null then raise exception 'Enter the number of the paper'; end if;
  if act in ('BACK', 'DISPUTE', 'WITHDRAW') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'REVIEW' and s.internal = 'DRAFT' then
    update cst.settlement set internal = 'REVIEWED', updated_at = now() where id = s.id;
  elsif act = 'BACK' and s.internal in ('REVIEWED', 'APPROVED') and s.customs = 'NOT_SENT' then
    delete from cst.settlement_amount where settlement_id = s.id;
    update cst.settlement set internal = 'DRAFT', approved_by = null, approved_at = null, updated_at = now() where id = s.id;
  elsif act = 'APPROVE' and s.internal = 'REVIEWED' then
    perform cst.fn_two_people(v_t, s.prepared_by);
    perform cst.fn_settlement_keep(s.id, 'CALCULATED', cst.fn_settlement_now(s.id), v_day);
    update cst.settlement set internal = 'APPROVED', approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = s.id;
  elsif act = 'SUBMIT' and s.internal = 'APPROVED' and s.customs = 'NOT_SENT' then
    if v_note is null and exists (select 1 from cst.settlement_amount x where x.settlement_id = s.id and x.stage = 'CALCULATED' and x.code = 'ADDITIONAL_CUSTOMS_CHARGE' and x.amount <> 0) and not (select cst.fn_source_confirmed(r.source_id) from cst.charge_rule r where r.id = s.rule_id) then
      raise exception 'No official source confirms the rule of the monthly charge yet. Enter why this is sent all the same.'; end if;
    perform cst.fn_settlement_keep(s.id, 'SUBMITTED', cst.fn_settlement_now(s.id), v_day);
    update cst.settlement set customs = 'SUBMITTED', submitted_on = v_day, updated_at = now() where id = s.id;
  elsif act = 'ASSESS' and s.customs in ('SUBMITTED', 'ASSESSED', 'DISPUTED', 'ACCEPTED') then
    v_amounts := jsonb_build_object('DUTY_PRINCIPAL_DUE', p -> 'duty', 'ADDITIONAL_CUSTOMS_CHARGE', p -> 'charge', 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE', p -> 'vat', 'OTHER_DUTY_ADJUSTMENT', coalesce(nullif(p -> 'other_duty', 'null'), '0'), 'OTHER_VAT_ADJUSTMENT', coalesce(nullif(p -> 'other_vat', 'null'), '0'));
    if exists (select 1 from jsonb_each_text(v_amounts) a where nullif(a.value, '') is null or a.value::numeric < 0) then raise exception 'Enter each amount of the assessment. An amount that customs did not ask for is 0.'; end if;
    if exists (select 1 from cst.fn_settlement_sums(s.id) x where (v_amounts ->> x.code)::numeric < x.paid) then raise exception 'More than this was paid already'; end if;
    perform cst.fn_settlement_keep(s.id, 'ASSESSED', v_amounts, v_day);
    update cst.settlement set customs = 'ASSESSED', assessed_on = v_day, assessment_no = left(v_ref, 100), authorised_at = null, authorised_by = null, updated_at = now() where id = s.id;
  elsif act = 'DISPUTE' and s.customs = 'ASSESSED' then
    update cst.settlement set customs = 'DISPUTED', updated_at = now() where id = s.id;
  elsif act = 'ACCEPT' and s.customs in ('ASSESSED', 'DISPUTED') then
    perform cst.fn_two_people(v_t, s.prepared_by);
    update cst.settlement set customs = 'ACCEPTED', updated_at = now() where id = s.id;
    perform cst.fn_settlement_post(s.id);
    perform cst.fn_cost_follow(s.id);
  elsif act = 'AUTHORISE' and s.customs = 'ACCEPTED' and s.authorised_at is null then
    perform cst.fn_two_people(v_t, s.prepared_by);
    update cst.settlement set authorised_at = now(), authorised_by = auth.uid(), updated_at = now() where id = s.id;
  elsif act = 'FINANCE' and s.customs in ('ACCEPTED', 'CLOSED') and s.finance_at is null then
    update cst.settlement set finance_at = now(), finance_by = auth.uid(), updated_at = now() where id = s.id;
  elsif act = 'CLOSE' and s.customs = 'ACCEPTED' then
    if cst.fn_settlement_paid(s.id) <> 'PAID' then raise exception 'It is closed when everything is paid'; end if;
    if not exists (select 1 from cst.paper f where f.about_id = s.id and f.kind in ('DECISION', 'CERTIFICATE') and f.removed_at is null) then raise exception 'Add the document of the authority first'; end if;
    update cst.settlement set customs = 'CLOSED', updated_at = now() where id = s.id;
  elsif act = 'WITHDRAW' and s.internal <> 'WITHDRAWN' and s.customs in ('NOT_SENT', 'SUBMITTED') then
    update cst.settlement set internal = 'WITHDRAWN', customs = 'NOT_SENT', updated_at = now() where id = s.id;
  else raise exception 'This step does not fit the settlement as it is now'; end if;
  perform cst.fn_settlement_note(s.id, act, v_day, v_ref, v_note);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_lca_step(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; a cst.cost_adjustment; act text := p ->> 'action'; v_day date := coalesce(cst.fn_day(p ->> 'day'), current_date); v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_what text;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant();
  select * into a from cst.cost_adjustment where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if a.id is null then raise exception 'Adjustment not found'; end if;
  if act in ('BACK', 'WITHDRAWN', 'DISPUTED') and v_note is null then raise exception 'Enter the reason'; end if;
  if act = 'REVIEWED' and a.status = 'DRAFT' then
    if a.reverses_id is null then perform cst.fn_adjustment_build(a.id); end if;
    update cst.cost_adjustment set status = act, reviewed_by = auth.uid(), updated_at = now() where id = a.id;
  elsif act = 'BACK' and a.status = 'REVIEWED' then
    update cst.cost_adjustment set status = 'DRAFT', reviewed_by = null, updated_at = now() where id = a.id;
  elsif act = 'WITHDRAWN' and a.status in ('DRAFT', 'REVIEWED') then
    update cst.cost_adjustment set status = act, updated_at = now() where id = a.id;
  elsif act = 'APPROVED' and a.status = 'REVIEWED' then
    perform cst.fn_two_people(v_t, coalesce(a.prepared_by, a.reviewed_by));
    if exists (select 1 from cst.cost_adjustment_part x where x.adjustment_id = a.id and x.accounting is null) then raise exception 'Finance has not set the treatment of every amount yet. Set it on the page CUSTOMS OBLIGATIONS, then send this back to draft.'; end if;
    select string_agg(k.lot_no, ', ') into v_what from cst.cost_adjustment_lot k where k.adjustment_id = a.id and k.base_total is null;
    if v_what is not null then raise exception 'The landed cost of lot % is not known yet', v_what; end if;
    if cst.fn_day_closed(v_t, a.booked_on) then raise exception 'The period of % is closed. Choose a day in an open period.', a.booked_on; end if;
    if a.reverses_id is null and a.settlement_id is not null and exists (select 1 from cst.fn_to_adjust(a.settlement_id) x full join (select y.code, y.amount from cst.cost_adjustment_part y where y.adjustment_id = a.id) q on q.code = x.code where coalesce(x.amount, 0) <> coalesce(q.amount, 0)) then
      raise exception 'The assessment has changed since this was prepared. Send it back to draft and save it again.'; end if;
    update cst.cost_adjustment set status = act, approved_by = auth.uid(), approved_at = now(), updated_at = now() where id = a.id;
  elsif act = 'DISPUTED' and a.status in ('NOTIFIED', 'ACKNOWLEDGED', 'TREATED') then
    update cst.cost_adjustment set status = act, updated_at = now() where id = a.id;
  elsif act = cst.fn_adjustment_next(a.status) then
    if act = 'NOTIFIED' and a.finance_person is null and v_ref is null then raise exception 'Enter how Finance was informed: the number of the letter or message'; end if;
    -- the person of Finance who opens it here is the evidence; for all others the letter or message is
    if act = 'NOTIFIED' and v_ref is null and a.finance_person is distinct from auth.uid() then raise exception 'Finance counts as informed when its person opens this, or with the number of the letter or message'; end if;
    if act in ('ACKNOWLEDGED', 'TREATED') and a.finance_person is distinct from auth.uid() and v_ref is null then raise exception 'Only the person of Finance confirms this here. Otherwise enter the number of the letter or message.' using errcode = '42501'; end if;
    if act in ('POSTED', 'RECONCILED') and v_ref is null then raise exception 'Enter the number of the entry in the books'; end if;
    if act = 'POSTED' and exists (select 1 from cst.cost_adjustment_event e where e.tenant_id = v_t and e.action = 'POSTED' and upper(e.reference) = upper(v_ref)) then raise exception 'This entry in the books belongs to another adjustment'; end if;
    update cst.cost_adjustment set status = act, updated_at = now() where id = a.id;
  else raise exception 'This step does not fit the adjustment as it is now'; end if;
  perform cst.fn_adjustment_note(a.id, act, v_day, v_ref, v_note);
  -- the message tells Finance; that Finance knows it is only written down when its person opens it
  if act = 'APPROVED' then perform cst.fn_tell(v_t, array[a.finance_person], 'A change of the landed cost waits for Finance', concat_ws(' · ', a.adjustment_no, a.reference, a.answer_by), '/customs/cost-adjustments'); end if;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_lca_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; v_org text;
begin
  perform public.fn_need_module('LCM');
  v_t := cst.fn_lcm_tenant(); v_org := core.tenant_org(v_t);
  return jsonb_build_object('organization', v_t, 'currency', cst.fn_base_currency(v_org),
    'people', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name) from public.users u where u.tenant_id = v_t and coalesce(u.is_active, true)), '[]'),
    'adjustments', coalesce((select jsonb_agg(cst.fn_adjustment_view(a.id) order by a.created_at desc) from cst.cost_adjustment a where a.tenant_id = v_t), '[]'),
    -- settlements whose assessment was accepted and whose amounts are not all in the cost
    'waiting', coalesce((select jsonb_agg(jsonb_build_object('settlement_id', s.id, 'settlement_no', s.settlement_no, 'line_id', s.line_id, 'cause', s.cause, 'assessment_no', s.assessment_no, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'regime', d.regime, 'currency', s.currency, 'qty', s.qty, 'uom', s.uom,
          'amounts', (select jsonb_object_agg(x.code, x.amount) from cst.fn_to_adjust(s.id) x), 'prepared', exists (select 1 from cst.cost_adjustment a where a.settlement_id = s.id and a.status in ('DRAFT', 'REVIEWED')),
          'job', (select jsonb_build_object('status', j.status, 'error', j.error, 'tries', j.tries, 'day', j.updated_at::date) from cst.cost_job j where j.settlement_id = s.id)) order by s.assessed_on, s.settlement_no)
      from cst.settlement s join cst.declaration_line l on l.id = s.line_id join cst.declaration d on d.id = l.declaration_id where s.tenant_id = v_t and s.internal = 'APPROVED' and s.customs in ('ACCEPTED', 'CLOSED') and exists (select 1 from cst.fn_to_adjust(s.id) x where x.amount <> 0)), '[]'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'description', coalesce(l.description, l.item_code), 'regime', d.regime, 'registered_on', d.lodged_at::date, 'currency', d.tax_currency,
          'lots', (select jsonb_agg(jsonb_build_object('item_code', z.item_code, 'lot_no', z.lot_no, 'qty', z.qty) || to_jsonb(q) order by z.item_code, z.lot_no) from goods_services.lot z cross join lateral cst.fn_lot_places(v_org, z.item_code, z.lot_no) q where z.organization_uid = v_org and z.declaration_line_id = l.id)) order by d.lodged_at desc, d.declaration_no, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED') and exists (select 1 from goods_services.lot z where z.organization_uid = v_org and z.declaration_line_id = l.id)), '[]'));
end $function$;

-- settlements that were accepted before today and are not in the cost yet: the job of tomorrow morning prepares them
insert into cst.cost_job (settlement_id, tenant_id) select s.id, s.tenant_id from cst.settlement s where s.internal = 'APPROVED' and s.customs in ('ACCEPTED', 'CLOSED') and exists (select 1 from cst.fn_to_adjust(s.id) x where x.amount <> 0);
