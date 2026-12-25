-- Release 26 (programme V6.0, sections 52 to 56 and 74). The way of a material from the purchase order to the books, forward and backward; the
-- control tower: every open amount of customs by its own kind, never added across kinds; the five questions of an export of a qualified zone, each
-- answered by itself; AfCFTA and non-preferential origin; export support that Finance has recognised; final importation (FNL) as a module of its own.

insert into public.modules (code, name, direction, scope, family, settings_group, sort_order, description) values
  ('FNL', 'Final Importation', 'INBOUND', 'FOREIGN', 'COMPLIANCE', 2, 10,
   'Goods imported for the local market: no ordinary refund. Duty comes back only for goods that were refused for quality and left the country')
on conflict (code) do nothing;
-- who works with customs today keeps the claims for refused goods
insert into public.organization_module_settings (organization_id, module_code, enabled, updated_at)
select s.organization_id, 'FNL', true, now() from public.organization_module_settings s where s.module_code = 'CST' and s.enabled
on conflict (organization_id, module_code) do nothing;

-- 1. Export support that Finance has recognised -------------------------------------------------------------------------------------------------
alter table cst.claim_event drop constraint claim_event_action_check;
alter table cst.claim_event add constraint claim_event_action_check check (action in ('REVIEW', 'BACK', 'APPROVE', 'SUBMIT', 'EXAMINE', 'ASK', 'DECIDE', 'APPEAL', 'RECEIVE', 'WRITE_OFF', 'RECOGNISE', 'REVERSE', 'CLOSE', 'CANCEL'));
create function cst.fn_claim_recognised(p_claim uuid) returns numeric language sql stable set search_path to '' as $$
  select coalesce(sum(e.amount), 0) from cst.claim_event e where e.claim_id = p_claim and e.action = 'RECOGNISE' and not exists (select 1 from cst.claim_event r where r.reverses_id = e.id)
$$;

CREATE OR REPLACE FUNCTION public.fn_rcv_claim_event_save(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_manager_tenant(); c cst.claim; m record; o cst.claim_event; act text := p ->> 'action'; v_to text; v_on date := cst.fn_day(p ->> 'happened_on');
  v_ref text := nullif(trim(p ->> 'reference'), ''); v_note text := nullif(trim(p ->> 'note'), ''); v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_rej numeric := nullif(p ->> 'rejected', '')::numeric;
  allowed constant jsonb := '{"REVIEW": ["DRAFT"], "BACK": ["REVIEW", "READY"], "APPROVE": ["REVIEW"], "SUBMIT": ["READY"], "EXAMINE": ["SUBMITTED", "INFO_REQUESTED"], "ASK": ["SUBMITTED", "UNDER_REVIEW", "APPEALED"],
    "DECIDE": ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "PART_APPROVED", "APPEALED"], "APPEAL": ["PART_APPROVED", "REJECTED"], "RECEIVE": ["PART_APPROVED", "APPROVED", "APPEALED"], "WRITE_OFF": ["PART_APPROVED", "APPROVED"], "RECOGNISE": ["SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED", "PART_APPROVED", "APPROVED", "APPEALED"],
    "REVERSE": ["SUBMITTED", "INFO_REQUESTED", "PART_APPROVED", "APPROVED", "REJECTED", "APPEALED", "UNDER_REVIEW"], "CLOSE": ["PART_APPROVED", "APPROVED", "REJECTED"], "CANCEL": ["DRAFT", "REVIEW", "READY", "SUBMITTED", "UNDER_REVIEW", "INFO_REQUESTED"]}';
begin
  perform public.fn_need_module('CST');
  select * into c from cst.claim where id = nullif(p ->> 'claim_id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Claim not found'; end if;
  if act is null or not allowed ? act then raise exception 'Unknown step'; end if;
  if not (allowed -> act) ? c.status then raise exception 'This step is not possible now. Open the claim again: it may have changed.'; end if;
  if act not in ('REVIEW', 'BACK', 'APPROVE', 'SUBMIT', 'CANCEL') and v_on < c.submitted_on then raise exception 'The day is before the claim was sent'; end if;
  select * into m from cst.fn_claim_money(c.id);
  if act not in ('DECIDE', 'RECEIVE', 'WRITE_OFF', 'RECOGNISE') then v_amount := null; v_rej := null; end if;
  if act in ('SUBMIT', 'DECIDE', 'RECEIVE', 'RECOGNISE') and v_ref is null then raise exception 'Enter the reference of the document that proves it'; end if;
  if act in ('BACK', 'APPEAL', 'WRITE_OFF', 'REVERSE', 'CANCEL') and v_note is null then raise exception 'Enter the reason'; end if;
  v_to := case act when 'REVIEW' then 'REVIEW' when 'BACK' then 'DRAFT' when 'APPROVE' then 'READY' when 'SUBMIT' then 'SUBMITTED' when 'EXAMINE' then 'UNDER_REVIEW' when 'ASK' then 'INFO_REQUESTED'
    when 'APPEAL' then 'APPEALED' when 'CLOSE' then 'CLOSED' when 'CANCEL' then 'CANCELLED' else c.status end;
  if act = 'APPROVE' then
    if c.prepared_by = auth.uid() and coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true) then
      raise exception 'Another person than the one who prepared the claim has to approve it' using errcode = '42501';
    end if;
    if v_note is null and not exists (select 1 from cst.reg_source r where r.id = c.source_id and r.verified_on is not null) then
      raise exception 'The legal source of this claim is not confirmed. Enter why the claim may go ahead.';
    end if;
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

CREATE OR REPLACE FUNCTION public.fn_rcv_claim_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_manager_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_module text := p ->> 'module'; c cst.claim; x jsonb; d cst.declaration; v_line uuid; n int := 0;
  v_no text := nullif(trim(p ->> 'claim_no'), ''); v_cur text := nullif(upper(p ->> 'currency'), ''); v_basis numeric; v_rate numeric; v_amount numeric; g cst.support_programme;
begin
  perform public.fn_need_module('CST');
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
    select v_module || '-' || to_char(current_date, 'YYYY') || '-' || lpad((count(*) + 1)::text, 4, '0') into v_no from cst.claim k where k.tenant_id = v_t and k.module = v_module;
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
    n := n + 1; v_line := nullif(x ->> 'declaration_line_id', '')::uuid; v_basis := null; v_rate := null; v_amount := nullif(x ->> 'amount', '')::numeric;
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
      v_amount := round(v_basis * v_rate / 100, 2);
    end if;
    if coalesce(v_amount, 0) <= 0 then raise exception 'Line %: enter an amount above 0', n; end if;
    begin
      insert into cst.claim_line (claim_id, tenant_id, declaration_line_id, basis, rate_pct, amount) values (v_id, v_t, v_line, v_basis, v_rate, v_amount);
    exception when unique_violation then raise exception 'Line %: this declaration line is in the claim twice', n;
    end;
  end loop;
  perform cst.fn_claims_hold(v_t);
  return v_id;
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
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  return jsonb_build_object(
    'on', jsonb_build_object('CST', public.fn_module_on(v_t, 'CST'), 'DRW', public.fn_module_on(v_t, 'DRW'), 'EDF', public.fn_module_on(v_t, 'EDF'), 'FNL', public.fn_module_on(v_t, 'FNL')),
    'two_people', coalesce((select s.two_people from cst.compliance_setting s where s.tenant_id = v_t), true),
    'notice_days', coalesce((select to_jsonb(s.notice_days) from cst.compliance_setting s where s.tenant_id = v_t), '[30, 7, 1]'), 'organization', v_t, 'me', auth.uid(), 'is_admin', public.is_platform_admin(),
    'guarantees', coalesce((select jsonb_agg(to_jsonb(g) - 'tenant_id' - 'created_by' - 'created_at' - 'updated_at' || jsonb_build_object('last_day', x.last_day, 'used', x.used,
        'moves', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.kind, 'amount', m.amount, 'new_expiry', m.new_expiry, 'moved_on', m.moved_on, 'reference', m.reference, 'note', m.note,
            'declaration_id', m.declaration_id, 'declaration_no', d.declaration_no, 'reverses_id', m.reverses_id, 'reversed', exists (select 1 from cst.guarantee_move r where r.reverses_id = m.id)) order by m.id desc)
          from cst.guarantee_move m left join cst.declaration d on d.id = m.declaration_id where m.guarantee_id = g.id), '[]'))
      order by x.last_day nulls last, g.guarantee_no) from cst.guarantee g join cst.fn_guarantees(v_t) x on x.id = g.id), '[]'),
    'claims', coalesce((select jsonb_agg(to_jsonb(c) - 'tenant_id' - 'created_at' - 'updated_at' || to_jsonb(m) || jsonb_build_object('recognised', cst.fn_claim_recognised(c.id),
        'lines', coalesce((select jsonb_agg(jsonb_build_object('declaration_line_id', l.declaration_line_id, 'basis', l.basis, 'rate_pct', l.rate_pct, 'amount', l.amount,
            'declaration_no', d.declaration_no, 'line_no', dl.line_no, 'item_code', dl.item_code, 'description', dl.description) order by d.declaration_no, dl.line_no)
          from cst.claim_line l join cst.declaration_line dl on dl.id = l.declaration_line_id join cst.declaration d on d.id = dl.declaration_id where l.claim_id = c.id), '[]'),
        'files', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'kind', f.kind, 'file_name', f.file_name, 'storage_path', f.storage_path, 'size_bytes', f.size_bytes, 'added_on', f.created_at::date,
            'by', (select u.full_name from public.users u where u.id = f.created_by), 'removed_why', f.removed_why) order by f.id) from cst.claim_file f where f.claim_id = c.id), '[]'),
        'events', coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'claim_id' - 'created_by' || jsonb_build_object('by', (select u.full_name from public.users u where u.id = e.created_by),
            'reversed', exists (select 1 from cst.claim_event r where r.reverses_id = e.id)) order by e.id desc) from cst.claim_event e where e.claim_id = c.id), '[]'))
      order by c.created_at desc) from cst.claim c cross join lateral cst.fn_claim_money(c.id) m where c.tenant_id = v_t), '[]'),
    'programmes', cst.fn_programmes(), 'deadlines', coalesce((select jsonb_agg(jsonb_build_object('kind', x.kind, 'what', x.what, 'due', x.due, 'days_left', x.due - current_date,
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
          from cst.guarantee g join cst.fn_guarantees(v_t) x on x.id = g.id group by g.currency) g on g.currency = k.currency
        left join (select d.tax_currency as currency, sum(b.paid) as paid, sum(b.entitled) filter (where b.module = 'DRW') as entitled, sum(b.entitled) filter (where b.module = 'FNL') as home_back
          from (select 'DRW' as module, z.* from cst.fn_drawback(v_t) z union all select 'FNL', h.* from cst.fn_home_refund(v_t) h) b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id group by 1) w on w.currency = k.currency
        left join (select c.currency, sum(m.claimed) filter (where c.status in ('DRAFT', 'REVIEW', 'READY')) as draft,
            sum(m.claimed - m.approved - m.rejected) filter (where c.status not in ('DRAFT', 'REVIEW', 'READY')) as pending, sum(m.approved - m.received - m.written_off) as outstanding, sum(m.received) as received,
            sum(m.rejected) as refused, sum(m.claimed) filter (where c.module = 'DRW' and c.status <> 'REJECTED') as asked_duty, sum(m.claimed) filter (where c.module = 'FNL' and c.status <> 'REJECTED') as asked_home
          from cst.claim c cross join lateral cst.fn_claim_money(c.id) m where c.tenant_id = v_t and c.status <> 'CANCELLED' group by c.currency) c on c.currency = k.currency
        group by k.currency) y), '[]'),
    'sources', coalesce((select jsonb_agg(to_jsonb(s) - 'created_at' - 'updated_at' - 'verified_by' order by s.module, s.regulation, s.article) from cst.reg_source s), '[]'));
end $function$;

-- 2. Qualified zones: the parties of a sale, and five questions that are answered apart ------------------------------------------------------------
alter table cst.qiz_entry
  add column consignee text check (length(consignee) <= 200),
  add column broker text check (length(broker) <= 200),
  add constraint qiz_entry_parties_check check (kind = 'EXPORT' or (consignee is null and broker is null));
create table cst.qiz_check (
  id bigint generated always as identity primary key,
  entry_id uuid not null references cst.qiz_entry (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  topic text not null check (topic in ('ORIGIN', 'QUALIFICATION', 'VALUATION', 'SALE', 'DOCUMENTS')),
  answer text not null check (answer in ('YES', 'NO', 'OPEN')),
  basis text not null check (length(trim(basis)) between 1 and 1000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
comment on table cst.qiz_check is '[Questions of a qualified zone export|Customs|topic|topic,answer,basis] Each question of an export is answered by a person, with what the answer stands on. The newest answer counts; the older ones stay.';
create index ix_qiz_check_entry on cst.qiz_check (entry_id, topic, id desc);
create index ix_qiz_check_tenant on cst.qiz_check (tenant_id);
alter table cst.qiz_check enable row level security;
revoke all on cst.qiz_check from public, anon, authenticated;
grant select on cst.qiz_check to authenticated;
grant all on cst.qiz_check to service_role;
create policy tenant_read on cst.qiz_check for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on cst.qiz_check as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on cst.qiz_check as restrictive for select to authenticated using (not (select public.fn_my_module_off('QIZ')));
select audit.fn_attach('cst.qiz_check'::regclass, '{}');

CREATE OR REPLACE FUNCTION public.fn_qiz_entry_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_qiz_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; c cst.qiz_period; v_kind text := p ->> 'kind'; v_content text := nullif(p ->> 'content', ''); v_day date := nullif(p ->> 'day', '')::date; v_partner text := nullif(trim(p ->> 'partner'), ''); v_doc text := nullif(trim(p ->> 'document_ref'), '');
  v_amount numeric := nullif(p ->> 'amount', '')::numeric; v_cur text := upper(trim(p ->> 'currency')); v_fx numeric := nullif(p ->> 'fx_rate', '')::numeric; v_line uuid := nullif(p ->> 'declaration_line_id', '')::uuid; v_other text;
begin
  perform public.fn_need_module('QIZ');
  select * into c from cst.qiz_period where id = nullif(p ->> 'period_id', '')::uuid and tenant_id = v_t for update;
  if c.id is null then raise exception 'Period not found'; end if;
  if c.status = 'CLOSED' then raise exception 'This period is closed'; end if;
  if v_kind = 'EXPORT' then v_content := null; elsif v_content is null then raise exception 'Choose which content this is'; end if;
  if v_day is null or v_day not between c.first_day and c.last_day then raise exception 'The day has to be within the period'; end if;
  if v_partner is null then raise exception 'Enter who sold or bought'; end if;
  if v_doc is null then raise exception 'Enter the number of the invoice'; end if;
  if coalesce(v_amount, 0) <= 0 then raise exception 'Enter an amount above 0'; end if;
  if not exists (select 1 from md.cur x where x.cur_code = v_cur) then raise exception 'Enter a currency, for example EGP'; end if;
  if v_cur = c.currency then v_fx := 1; elsif coalesce(v_fx, 0) <= 0 then raise exception 'Enter the exchange rate'; end if;
  if v_line is not null and not (v_kind = 'EXPORT' and exists (select 1 from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = v_line and d.tenant_id = v_t and d.direction = 'EXPORT' and d.status = 'RELEASED')) then raise exception 'Choose a released export declaration'; end if;
  select f.name || ', ' || x.first_day || ' – ' || x.last_day into v_other from cst.qiz_entry e join cst.qiz_period x on x.id = e.period_id join cst.qiz_facility f on f.id = x.facility_id
    where e.tenant_id = v_t and e.id is distinct from v_id and ((e.kind = v_kind and e.content is not distinct from v_content and lower(trim(e.partner)) = lower(v_partner) and lower(trim(e.document_ref)) = lower(v_doc)) or e.declaration_line_id = v_line) limit 1;
  if v_other is not null then raise exception 'This invoice or export is already counted: %', v_other; end if;
  if v_id is null then
    insert into cst.qiz_entry (period_id, tenant_id, kind, content, day, partner, document_ref, amount, currency, fx_rate) values (c.id, v_t, v_kind, v_content, v_day, v_partner, v_doc, v_amount, v_cur, v_fx) returning id into v_id;
  end if;
  update cst.qiz_entry set content = v_content, day = v_day, partner = v_partner, document_ref = v_doc, description = nullif(trim(p ->> 'description'), ''), amount = v_amount, currency = v_cur, fx_rate = v_fx, evidence_ref = nullif(trim(p ->> 'evidence_ref'), ''), evidence_until = nullif(p ->> 'evidence_until', '')::date,
    declaration_line_id = v_line, updated_at = now() where id = v_id and period_id = c.id and kind = v_kind;
  if not found then raise exception 'Entry not found'; end if;
  if v_kind = 'EXPORT' then
    update cst.qiz_entry set intermediary = nullif(trim(p ->> 'intermediary'), ''), importer = nullif(trim(p ->> 'importer'), ''), consignee = nullif(trim(p ->> 'consignee'), ''), broker = nullif(trim(p ->> 'broker'), ''), sale_ref = nullif(trim(p ->> 'sale_ref'), ''), transport_ref = nullif(trim(p ->> 'transport_ref'), ''), direct_shipment = nullif(p ->> 'direct_shipment', '')::boolean where id = v_id;
  end if;
  update cst.qiz_period set prepared_by = auth.uid(), updated_at = now() where id = c.id;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_qiz_entries(p_period uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); c cst.qiz_period;
begin
  perform public.fn_need_module('QIZ');
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  select * into c from cst.qiz_period where id = p_period and tenant_id = v_t;
  if c.id is null then raise exception 'Period not found'; end if;
  return coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'period_id' - 'created_at' - 'updated_at' || jsonb_build_object('value', round(e.amount * e.fx_rate, 2),
      'checks', case when e.kind = 'EXPORT' then coalesce((select jsonb_agg(to_jsonb(k) order by k.topic) from (select distinct on (q.topic) q.topic, q.answer, q.basis, q.created_at::date as answered_on, (select u.full_name from public.users u where u.id = q.created_by) as by
        from cst.qiz_check q where q.entry_id = e.id order by q.topic, q.id desc) k), '[]') end,
      'route', case when e.declaration_line_id is not null then (select jsonb_build_object('declaration_no', d.declaration_no, 'pof', (select u.unl_name from md.unl u where u.unl_code = d.customs_office), 'pol', (select u.unl_name from md.unl u where u.unl_code = d.loading_place), 'pod', (select u.unl_name from md.unl u where u.unl_code = d.discharge_place))
        from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = e.declaration_line_id) end,
      -- a purchase counts with evidence of its day; an export is checked against the factory, and what its file still lacks is named beside it
      'state', case when e.kind = 'EXPORT' then cst.fn_qiz_facility_state(c.facility_id, e.day) when e.content = 'OTHER' then 'DOES_NOT_COUNT' when e.evidence_ref is null then 'NO_EVIDENCE' when e.evidence_until < e.day then 'EXPIRED' else 'COUNTS' end,
      'missing', case when e.kind = 'EXPORT' then array_remove(array[case when e.transport_ref is null then 'TRANSPORT' end, case when e.direct_shipment is not true then 'DIRECT' end, case when e.intermediary is not null and e.sale_ref is null then 'SALE' end, case when e.importer is null then 'IMPORTER' end], null) end)
    order by e.kind, e.day, e.document_ref) from cst.qiz_entry e where e.period_id = p_period), '[]');
end $function$;

create function public.fn_qiz_check_save(p jsonb) returns void language plpgsql security definer set search_path to '' as $function$
declare v_t uuid; v_entry uuid := nullif(p ->> 'entry_id', '')::uuid; v_basis text := nullif(trim(p ->> 'basis'), ''); e record;
begin
  perform public.fn_need_module('QIZ');
  v_t := cst.fn_qiz_tenant();
  select x.kind, c.status into e from cst.qiz_entry x join cst.qiz_period c on c.id = x.period_id where x.id = v_entry and x.tenant_id = v_t for update of x;
  if e.kind is null then raise exception 'Entry not found'; end if;
  if e.kind <> 'EXPORT' then raise exception 'Only an export has these questions'; end if;
  if e.status = 'CLOSED' then raise exception 'This period is closed'; end if;
  if coalesce(p ->> 'topic', '') not in ('ORIGIN', 'QUALIFICATION', 'VALUATION', 'SALE', 'DOCUMENTS') then raise exception 'Choose the question'; end if;
  if coalesce(p ->> 'answer', '') not in ('YES', 'NO', 'OPEN') then raise exception 'Choose the answer'; end if;
  if v_basis is null then raise exception 'Enter what the answer stands on'; end if;
  insert into cst.qiz_check (entry_id, tenant_id, topic, answer, basis) values (v_entry, v_t, p ->> 'topic', p ->> 'answer', v_basis);
end $function$;

-- 3. AfCFTA, and origin without a preference -------------------------------------------------------------------------------------------------------
insert into cst.reg_source (module, jurisdiction, authority, regulation, article, says, url, effective_from, evidence, note)
select v.* from (values
  ('COO', 'EG', 'African Continental Free Trade Area Secretariat', 'AfCFTA Agreement, Annex 2 on Rules of Origin', '6, 6A, 8, 17, Appendix IV',
   'Goods are originating when they meet the rule of their HS chapter or heading in Appendix IV. Foreign materials that miss the rule may be 15 % of the ex-works price, but not for goods of chapters 50 to 63. Garments of chapters 61 and 62 are made from yarn, with a review after five years; headings 62.03, 62.07, 62.08 and 62.12 from materials of any other heading. A proof of origin is valid for twelve months.',
   'https://au-afcfta.org/wp-content/uploads/2024/02/EN-APPENDIX-IV-AS-AT-COM-12-DECEMBER-2023.pdf', date '2023-12-12', 'OFFICIAL',
   'Annex 2 as of January 2024 and Appendix IV as of 12 December 2023, site of the AfCFTA secretariat. Chapter 61 is marked as not finished there, and cotton fabrics as not agreed. The app counts only Egyptian materials as originating until the list of State Parties is confirmed.'),
  ('COO', 'EG', 'Ministry of Trade and Industry', 'Decree 770 of 2005, regulations of the Import and Export Law', '46 to 51',
   'The General Organization for Export and Import Control issues certificates of origin for countries with a preferential agreement, the chambers of commerce for all other countries. Papers about the origin are kept for five years.',
   'https://www.wipo.int/wipolex/en/text/191626', null::date, 'SECONDARY',
   'English text on the site of WIPO. It names who issues the certificate, not how origin without a preference is worked out: the app has no rule for it and gives no result until an admin has entered one with its source.')
) v (module, jurisdiction, authority, regulation, article, says, url, effective_from, evidence, note)
where not exists (select 1 from cst.reg_source s where s.regulation = v.regulation) and exists (select 1 from md.cnt n where n.cnt_code = v.jurisdiction);
insert into goods_services.origin_scheme (scheme_code, name_ar, name_en, value_basis, share_of, input_valuation, source_id)
select v.code, v.ar, v.en, 'EX_WORKS', 'PRODUCT', 'CUSTOMS_VALUE', (select s.id from cst.reg_source s where s.regulation = v.law) from (values
  ('AFCFTA', 'منطقة التجارة الحرة القارية الأفريقية', 'African Continental Free Trade Area', 'AfCFTA Agreement, Annex 2 on Rules of Origin'),
  ('NON-PREFERENTIAL', 'منشأ غير تفضيلي', 'Origin without a preference', 'Decree 770 of 2005, regulations of the Import and Export Law')) v (code, ar, en, law)
on conflict (scheme_code) do nothing;
insert into goods_services.origin_group_country (scheme_code, group_code, country_code, effective_from) values ('AFCFTA', 'ORIGINATING', 'EG', '2023-12-12') on conflict do nothing;
with t as (select array['5007', '5111', '5112', '5113', '5208', '5209', '5210', '5211', '5212', '5309', '5310', '5311', '5407', '5408', '5512', '5513', '5514', '5515', '5516',
  '5601', '5602', '5603', '5608', '5609', '57', '58', '59', '60', '61', '62', '63'] as cloth)
insert into goods_services.origin_rule (scheme_code, rule_code, hs_prefix, group_code, measure, pct, basis, rule_set, provisional, source, input_hs_prefixes, effective_from, requirement)
select 'AFCFTA', 'FOREIGN_MATERIAL', v.hs, 'NON_ORIGINATING', 'MAX_PCT', 0, 'VALUE', 'A', v.open, 'AfCFTA Annex 2, Appendix IV as of 12 December 2023', case when length(v.hs) = 2 then t.cloth else array[v.hs] end, date '2023-12-12',
  case when length(v.hs) = 2 then 'Manufacture from yarn' else 'Manufacture from materials of any heading other than that of the goods' end
from t, (values ('61', true), ('62', false), ('6203', false), ('6207', false), ('6208', false), ('6212', false)) v (hs, open)
on conflict do nothing;

-- 4. The way of a material ----------------------------------------------------------------------------------------------------------------------------
-- The regime of a lot is that of its import declaration. A site never changes it.
create function cst.fn_trace_lots(p_tenant uuid) returns table (item_code text, lot_no text, name text, uom text, regime text, source text, qty numeric, left_qty numeric, received_on date, line_id uuid, declaration_no text, site_code text)
language sql stable set search_path to '' as $$
  select z.item_code, z.lot_no, g.description, g.base_uom, coalesce(d.regime, z.customs_regime), z.lot_source, z.qty, b.balance_qty, z.received_on, l.id, coalesce(d.declaration_no, z.declaration_ref), z.site_code
  from goods_services.lot z join goods_services.goods_services g on g.organization_uid = z.organization_uid and g.item_code = z.item_code
  left join goods_services.custody_balance b on b.organization_uid = z.organization_uid and b.item_code = z.item_code and b.lot_no = z.lot_no
  left join cst.declaration_line l on l.id = z.declaration_line_id left join cst.declaration d on d.id = l.declaration_id
  where z.organization_uid = core.tenant_org(p_tenant)
$$;
create function cst.fn_trace_tenant() returns uuid language plpgsql stable set search_path to '' as $$
declare v_t uuid := public.current_tenant_id();
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  if not public.fn_is_manager() then raise exception 'This page is for the Logistics Manager and admins.' using errcode = '42501'; end if;
  return v_t;
end $$;

create function public.fn_trace_home(p_find text default null) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_t uuid; v_co text; v_find text := '%' || replace(replace(replace(lower(trim(coalesce(p_find, ''))), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_trace_tenant(); v_co := core.tenant_org(v_t);
  return jsonb_build_object(
    'lots', coalesce((select jsonb_agg(to_jsonb(x) - 'line_id' order by x.received_on desc, x.item_code, x.lot_no) from (select * from cst.fn_trace_lots(v_t) z
      where lower(concat_ws(' ', z.item_code, z.lot_no, z.name, z.declaration_no)) like v_find order by z.received_on desc, z.item_code, z.lot_no limit 200) x), '[]'),
    'exports', coalesce((select jsonb_agg(to_jsonb(x) order by x.consumption_id desc) from (
      select c.consumption_id, c.output_item as item_code, c.output_lot as lot_no, g.description as name, c.qty, c.uom, c.as_of, d.declaration_no from goods_services.export_consumption c
        left join goods_services.goods_services g on g.organization_uid = v_co and g.item_code = c.output_item left join cst.declaration_line l on l.id = c.declaration_line_id left join cst.declaration d on d.id = l.declaration_id
      where c.organization_uid = v_co and c.kind = 'BUILD' and not exists (select 1 from goods_services.export_consumption r where r.organization_uid = v_co and r.reverses_id = c.consumption_id)
        and lower(concat_ws(' ', c.output_item, c.output_lot, g.description, d.declaration_no)) like v_find order by c.consumption_id desc limit 200) x), '[]'),
    -- one material can lie under several regimes: each keeps its own balance
    'balances', coalesce((select jsonb_agg(to_jsonb(x) order by x.item_code, x.regime) from (select z.item_code, max(z.name) as name, max(z.uom) as uom, z.regime, count(*) as lots, sum(z.qty) as qty, sum(z.left_qty) as left_qty
      from cst.fn_trace_lots(v_t) z where z.source <> 'PRODUCTION' and z.item_code in (select y.item_code from cst.fn_trace_lots(v_t) y where y.source <> 'PRODUCTION' and lower(concat_ws(' ', y.item_code, y.lot_no, y.name, y.declaration_no)) like v_find
        group by y.item_code order by max(y.received_on) desc, y.item_code limit 100) group by z.item_code, z.regime) x), '[]'));
end $function$;

-- what a quantity of each regime can lead to at most. An approval of the Industrial Control Authority never changes the regime.
create function cst.fn_regime_most(p_regime text, p_qty numeric) returns jsonb language sql immutable set search_path to '' as $$
  select jsonb_build_object('drawback', case p_regime when 'DRAWBACK' then p_qty else 0 end, 'discharge', case when p_regime in ('TEMP_ADMISSION', 'TEMPORARY_ADMISSION') then p_qty else 0 end)
$$;

create function public.fn_trace_export(p_consumption bigint) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_t uuid; v_co text; c goods_services.export_consumption;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_trace_tenant(); v_co := core.tenant_org(v_t);
  select * into c from goods_services.export_consumption x where x.organization_uid = v_co and x.consumption_id = p_consumption;
  if c.consumption_id is null then raise exception 'Export write-off not found'; end if;
  return jsonb_build_object('consumption_id', c.consumption_id, 'item_code', c.output_item, 'lot_no', c.output_lot, 'qty', c.qty, 'uom', c.uom, 'as_of', c.as_of,
    'declaration_no', (select d.declaration_no from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = c.declaration_line_id),
    'recipe', (select 'v' || r.version from goods_services.recipe r where r.recipe_id = c.recipe_id),
    'materials', coalesce((select jsonb_agg(to_jsonb(x) || cst.fn_regime_most(x.regime, x.qty) order by x.item_code, x.lot_no) from (
      select z.item_code, z.lot_no, max(z.name) as name, max(z.uom) as uom, z.regime, max(z.declaration_no) as declaration_no, sum(a.qty) as qty from goods_services.export_consumption_alloc a join cst.fn_trace_lots(v_t) z on z.item_code = a.input_item and z.lot_no = a.input_lot
      where a.organization_uid = v_co and a.consumption_id = c.consumption_id group by z.item_code, z.lot_no, z.regime) x), '[]'));
end $function$;

create function cst.fn_trace_steps(p_tenant uuid, p_item text, p_lot text, p_line uuid) returns table (place integer, kind text, day date, reference text, detail text, qty numeric, uom text, by text)
language sql stable set search_path to '' as $$
  with co as (select core.tenant_org(p_tenant) as uid), z as (select l.* from goods_services.lot l, co where l.organization_uid = co.uid and l.item_code = p_item and l.lot_no = p_lot), g as (select x.base_uom from goods_services.goods_services x, co where x.organization_uid = co.uid and x.item_code = p_item),
    d as (select d.*, l.line_no, l.quantity, l.uom as line_uom, l.description from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = p_line)
  select 10, 'ORDER', null::date, w.order_ref, null::text, null::numeric, null::text, null::text from goods_services.lot_packing w, co where w.organization_uid = co.uid and w.item_code = p_item and w.lot_no = p_lot and w.order_ref is not null
  union all select distinct on (v.invoice_no) 20, 'INVOICE', v.invoice_date::date, v.invoice_no, v.description, i.quantity, v.uom, null from cst.declaration_line_invoice i join ops.v_invoice_line_pick v on v.id = i.invoice_line_id where i.declaration_line_id = p_line
  union all select 30, 'PACKING', null, z.consignment_ref, concat_ws(' · ', w.packages, w.pallets), null, null, null from goods_services.lot_packing w join z on z.organization_uid = w.organization_uid and z.item_code = w.item_code and z.lot_no = w.lot_no where w.packages is not null or w.pallets is not null
  union all select 40, 'SHIPMENT', h.started_at::date, h.reference, h.description, null, null, null from d join public.shipments h on h.id = d.shipment_id
  union all select 50, 'DECLARATION', d.lodged_at::date, d.declaration_no || ' / ' || d.line_no, d.description, d.quantity, d.line_uom, null from d
  union all select 55, 'FILED_AT', d.lodged_at::date, (select u.unl_name from md.unl u where u.unl_code = d.customs_office), null, null, null, null from d where d.customs_office is not null
  union all select 60, 'CLEARED', d.released_at::date, d.declaration_no, null, null, null, null from d where d.released_at is not null
  union all select 70, 'RECEIPT', z.received_on, z.lot_no, z.site_code, z.qty, g.base_uom, null from z, g
  union all select 80, m.kind, m.moved_on, o.order_no, concat_ws(' · ', o.item_code, o.batch_no), sum(m.qty), max(g.base_uom), null from cst.fn_made_moves(p_tenant) m join cst.fn_made(p_tenant) o on o.order_id = m.order_id cross join g where m.item_code = p_item and m.lot_no = p_lot group by m.kind, m.moved_on, o.order_no, o.item_code, o.batch_no having sum(m.qty) <> 0
  union all select distinct 85, 'APPROVAL', n.document_on, n.document_no, n.norm_no || ' v' || n.version || ' · ' || n.item_code, null::numeric, null, null from cst.norm n where n.tenant_id = p_tenant and n.layer = 'ACCEPTED' and n.status in ('APPROVED', 'REPLACED') and exists (select 1 from cst.norm_line k where k.norm_id = n.id and k.item_code = p_item)
      and exists (select 1 from cst.fn_made(p_tenant) o join cst.fn_made_moves(p_tenant) m on m.order_id = o.order_id where o.item_code = n.item_code and m.item_code = p_item and m.lot_no = p_lot and coalesce(o.finished_on, current_date) between n.valid_from and coalesce(n.valid_to, 'infinity'))
  union all select 90, 'USED_IN', c.consumed_on, c.output_item || ' · ' || c.output_lot, null, c.qty, g.base_uom, null from goods_services.lot_consumption c, co, g where c.organization_uid = co.uid and c.input_item = p_item and c.input_lot = p_lot
      and not exists (select 1 from goods_services.export_consumption_alloc a where a.organization_uid = co.uid and a.lot_consumption_id = c.id)
  union all select 100, 'EXPORTED', c.as_of, coalesce(e.declaration_no, c.consumption_id::text), concat_ws(' · ', c.output_item, c.output_lot, c.qty || ' ' || c.uom), sum(a.qty), max(g.base_uom), max((select u.full_name from public.users u where u.id = c.created_by))
    from goods_services.export_consumption_alloc a join co on co.uid = a.organization_uid join goods_services.export_consumption c on c.organization_uid = a.organization_uid and c.consumption_id = a.consumption_id and c.kind = 'BUILD' cross join g left join cst.declaration_line el on el.id = c.declaration_line_id left join cst.declaration e on e.id = el.declaration_id
    where a.input_item = p_item and a.input_lot = p_lot and not exists (select 1 from goods_services.export_consumption r where r.organization_uid = co.uid and r.reverses_id = c.consumption_id) group by c.as_of, e.declaration_no, c.consumption_id, c.output_item, c.output_lot, c.qty, c.uom
  union all select 110, r.reason, r.released_on, r.declaration_ref, r.note, r.qty, g.base_uom, (select u.full_name from public.users u where u.id = r.created_by) from goods_services.custody_release r, co, g where r.organization_uid = co.uid and r.item_code = p_item and r.lot_no = p_lot and r.kind = 'RELEASE'
      and not exists (select 1 from goods_services.custody_release b where b.organization_uid = co.uid and b.reverses_id = r.release_id)
  union all select 115, 'REFUSED', q.inspected_on, q.case_no, q.reason, q.rejected_qty, g.base_uom, (select u.full_name from public.users u where u.id = q.prepared_by) from cst.quality_rejection q, g where q.tenant_id = p_tenant and q.item_code = p_item and q.lot_no = p_lot
  union all select 120, 'SETTLEMENT', coalesce(s.assessed_on, s.found_on), s.settlement_no, s.cause, s.qty, s.uom, (select u.full_name from public.users u where u.id = s.prepared_by) from cst.settlement s where s.tenant_id = p_tenant and s.line_id = p_line and s.internal <> 'WITHDRAWN'
  union all select 130, 'COST_ADJUSTMENT', a.booked_on, a.adjustment_no, a.reason, null, null, (select u.full_name from public.users u where u.id = a.prepared_by) from cst.cost_adjustment a where a.tenant_id = p_tenant and a.line_id = p_line and a.status <> 'WITHDRAWN'
  union all select 140, 'BOOKED', e.happened_on, e.reference, a.adjustment_no, null, null, (select u.full_name from public.users u where u.id = e.created_by) from cst.cost_adjustment a join cst.cost_adjustment_event e on e.adjustment_id = a.id and e.action in ('POSTED', 'RECONCILED') where a.tenant_id = p_tenant and a.line_id = p_line and a.status <> 'WITHDRAWN'
$$;

create function public.fn_trace_lot(p_item text, p_lot text) returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_t uuid; v_co text; z record;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_trace_tenant(); v_co := core.tenant_org(v_t);
  select * into z from cst.fn_trace_lots(v_t) x where x.item_code = p_item and x.lot_no = p_lot;
  if z.item_code is null then raise exception 'Lot not found'; end if;
  return jsonb_build_object('lot', to_jsonb(z) - 'line_id', 'places', (select to_jsonb(y) from cst.fn_lot_places(v_co, p_item, p_lot) y), 'cost', case when z.source <> 'PRODUCTION' and public.fn_module_on(v_t, 'LCM') then cst.fn_lot_cost(v_co, p_item, p_lot) end,
    'steps', coalesce((select jsonb_agg(to_jsonb(s) order by s.place, s.day nulls first, s.reference) from cst.fn_trace_steps(v_t, p_item, p_lot, z.line_id) s), '[]'),
    -- backward: the lots that went into it
    'materials', coalesce((select jsonb_agg(to_jsonb(x) || cst.fn_regime_most(x.regime, x.qty) order by x.item_code, x.lot_no) from (select y.item_code, y.lot_no, max(y.name) as name, max(y.uom) as uom, y.regime, max(y.declaration_no) as declaration_no, sum(c.qty) as qty
      from goods_services.lot_consumption c join cst.fn_trace_lots(v_t) y on y.item_code = c.input_item and y.lot_no = c.input_lot where c.organization_uid = v_co and c.output_item = p_item and c.output_lot = p_lot group by y.item_code, y.lot_no, y.regime) x), '[]'));
end $function$;

-- 5. The control tower ----------------------------------------------------------------------------------------------------------------------------------
-- One figure for each question, currency by currency. Amounts of different kinds are never added: the same duty can be suspended, covered and claimed.
create function cst.fn_tower_money(p_tenant uuid) returns table (area text, kind text, currency text, amount numeric, unknown bigint) language sql stable set search_path to '' as $$
  with o as (select x.*, d.tax_currency as cur, d.regime from cst.fn_obligations(p_tenant) x join cst.declaration_line l on l.id = x.line_id join cst.declaration d on d.id = l.declaration_id),
    c as (select k.module, k.status, k.currency as cur, m.*, cst.fn_claim_recognised(k.id) as recognised from cst.claim k cross join lateral cst.fn_claim_money(k.id) m where k.tenant_id = p_tenant and k.status <> 'CANCELLED'),
    s as (select x.internal, x.customs, x.currency as cur, y.* from cst.settlement x cross join lateral cst.fn_settlement_sums(x.id) y where x.tenant_id = p_tenant and x.internal <> 'WITHDRAWN'),
    a as (select x.status, x.currency as cur, p.amount, p.accounting, x.id from cst.cost_adjustment x join cst.cost_adjustment_part p on p.adjustment_id = x.id where x.tenant_id = p_tenant and x.status not in ('DRAFT', 'REVIEWED', 'WITHDRAWN')),
    al as (select x.currency as cur, k.* from cst.cost_adjustment x join cst.cost_adjustment_lot k on k.adjustment_id = x.id where x.tenant_id = p_tenant and x.status not in ('DRAFT', 'REVIEWED', 'WITHDRAWN')),
    g as (select x.currency as cur, x.amount, f.used, f.last_day from cst.guarantee x join cst.fn_guarantees(p_tenant) f on f.id = x.id)
  select 'OBLIGATIONS', 'PAID_DUTY', o.cur, sum(o.paid), count(*) filter (where o.paid is null) from o where o.component = 'DUTY' group by o.cur
  union all select 'OBLIGATIONS', 'PAID_VAT', o.cur, sum(o.paid), count(*) filter (where o.paid is null) from o where o.component = 'VAT' group by o.cur
  union all select 'OBLIGATIONS', 'SUSPENDED_DUTY', o.cur, sum(o.suspended), count(*) filter (where o.suspended is null) from o where o.component = 'DUTY' group by o.cur
  union all select 'OBLIGATIONS', 'SUSPENDED_VAT', o.cur, sum(o.suspended), count(*) filter (where o.suspended is null) from o where o.component = 'VAT' group by o.cur
  union all select 'OBLIGATIONS', 'OUTSTANDING', o.cur, sum(o.payable), count(*) filter (where o.payable is null) from o group by o.cur
  union all select 'GUARANTEES', 'FACILITIES', g.cur, sum(g.amount), 0 from g where coalesce(g.last_day, current_date) >= current_date group by g.cur
  union all select 'GUARANTEES', 'IN_USE', g.cur, sum(g.used), 0 from g group by g.cur
  union all select 'GUARANTEES', 'FREE', g.cur, sum(greatest(g.amount - g.used, 0)), 0 from g where coalesce(g.last_day, current_date) >= current_date group by g.cur
  union all select 'GUARANTEES', 'UNSECURED', v.currency, sum(greatest(0, v.needed - v.covered)), count(*) filter (where v.needed is null) from cst.fn_obligation_cover(p_tenant) v group by v.currency
  union all select 'RECOVERY', 'DRW_ENTITLED', d.tax_currency, sum(b.entitled), count(*) filter (where b.refund_pct is null) from cst.fn_drawback(p_tenant) b join cst.declaration_line l on l.id = b.line_id join cst.declaration d on d.id = l.declaration_id where public.fn_module_on(p_tenant, 'DRW') group by d.tax_currency
  union all select 'RECOVERY', 'DRW_OPEN', c.cur, sum(c.approved - c.received - c.written_off), 0 from c where c.module = 'DRW' group by c.cur
  union all select 'RECOVERY', 'DRW_RECEIVED', c.cur, sum(c.received), 0 from c where c.module = 'DRW' group by c.cur
  union all select 'RECOVERY', 'FNL_CLAIMED', c.cur, sum(c.claimed), 0 from c where c.module = 'FNL' and c.status not in ('DRAFT', 'REVIEW', 'READY') group by c.cur
  union all select 'RECOVERY', 'FNL_RECEIVED', c.cur, sum(c.received), 0 from c where c.module = 'FNL' group by c.cur
  union all select 'SETTLEMENTS', 'ESTIMATED_DUTY', s.cur, sum(s.amount), count(*) filter (where s.amount is null) from s where s.code in ('DUTY_PRINCIPAL_DUE', 'OTHER_DUTY_ADJUSTMENT') and not s.assessed group by s.cur
  union all select 'SETTLEMENTS', 'MONTHLY_CHARGE', s.cur, sum(s.amount), count(*) filter (where s.amount is null) from s where s.code = 'ADDITIONAL_CUSTOMS_CHARGE' group by s.cur
  union all select 'SETTLEMENTS', 'VAT_ON_CHARGE', s.cur, sum(s.amount), count(*) filter (where s.amount is null) from s where s.code = 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE' group by s.cur
  union all select 'SETTLEMENTS', 'ASSESSED', s.cur, sum(s.amount), 0 from s where s.assessed group by s.cur
  union all select 'SETTLEMENTS', 'PAID', s.cur, sum(s.paid), 0 from s group by s.cur
  union all select 'SETTLEMENTS', 'TO_PAY', s.cur, sum(s.amount - s.paid), count(*) filter (where s.amount is null) from s where s.customs <> 'CLOSED' group by s.cur
  union all select 'LANDED_COST', 'FIRST_COST', y.cur, sum(y.total), count(*) filter (where y.total is null) from (select distinct on (al.item_code, al.lot_no) al.cur, (al.original ->> 'total')::numeric as total from al order by al.item_code, al.lot_no, al.adjustment_id) y where public.fn_module_on(p_tenant, 'LCM') group by y.cur
  union all select 'LANDED_COST', 'ADDED_TO_COST', al.cur, sum(al.capitalised), 0 from al where public.fn_module_on(p_tenant, 'LCM') group by al.cur
  union all select 'LANDED_COST', 'IN_STOCK', al.cur, sum(coalesce((al.places ->> 'RAW')::numeric, 0) + coalesce((al.places ->> 'WIP')::numeric, 0) + coalesce((al.places ->> 'PRODUCTS')::numeric, 0)), 0 from al where public.fn_module_on(p_tenant, 'LCM') group by al.cur
  union all select 'LANDED_COST', 'EXPENSE', a.cur, sum(a.amount), 0 from a where a.accounting = 'EXPENSE' and public.fn_module_on(p_tenant, 'LCM') group by a.cur
  union all select 'SUPPORT', x.kind, c.cur, sum(x.amount), 0 from c cross join lateral (values
      ('EDF_ESTIMATED', case when c.status in ('DRAFT', 'REVIEW') then c.claimed end), ('EDF_READY', case when c.status = 'READY' then c.claimed end), ('EDF_SUBMITTED', case when c.status not in ('DRAFT', 'REVIEW', 'READY') then c.claimed end), ('EDF_APPROVED', c.approved), ('EDF_REFUSED', c.rejected),
      ('EDF_RECOGNISED', c.recognised), ('EDF_RECEIVED', c.received), ('EDF_OUTSTANDING', c.approved - c.received - c.written_off)) x (kind, amount) where c.module = 'EDF' and x.amount is not null and public.fn_module_on(p_tenant, 'EDF') group by x.kind, c.cur
$$;
create function cst.fn_tower_counts(p_tenant uuid) returns table (area text, kind text, n bigint, late bigint) language sql stable set search_path to '' as $$
  select 'INDUSTRIAL', 'LICENCES', count(*), count(*) filter (where l.valid_to < current_date) from cst.ida_licence l where l.tenant_id = p_tenant and l.status in ('ACTIVE', 'SUSPENDED') and public.fn_module_on(p_tenant, 'IDA')
  union all select 'INDUSTRIAL', 'IMPORT_APPROVALS', count(*), count(*) filter (where n.last_day < current_date) from cst.ida_need n where n.tenant_id = p_tenant and n.layer = 'APPROVED' and n.status = 'APPROVED' and public.fn_module_on(p_tenant, 'IDA')
  union all select 'INDUSTRIAL', 'CAPACITY_OVER', count(*) filter (where y.used_pct > 100), 0 from (select distinct x.line_id, x.used_pct from cst.fn_ida_line_year(p_tenant, extract(year from current_date)::int) x) y where public.fn_module_on(p_tenant, 'IDA')
  union all select 'INDUSTRIAL', 'LOCAL_CONTENT', count(*), count(*) filter (where c.valid_to < current_date) from cst.ida_content c where c.tenant_id = p_tenant and c.status = 'APPROVED' and public.fn_module_on(p_tenant, 'IDA')
  union all select 'INDUSTRIAL', 'ICA_ACCEPTED', count(*), count(*) filter (where n.valid_to < current_date) from cst.norm n where n.tenant_id = p_tenant and n.layer = 'ACCEPTED' and n.status = 'APPROVED' and public.fn_module_on(p_tenant, 'ICA')
  union all select 'INDUSTRIAL', 'ICA_WAITING', count(*), 0 from cst.norm n where n.tenant_id = p_tenant and n.layer = 'SUBMITTED' and n.status = 'SENT' and public.fn_module_on(p_tenant, 'ICA')
  union all select 'INDUSTRIAL', 'ICA_DISPUTES', count(*), 0 from cst.norm_dispute n where n.tenant_id = p_tenant and n.status <> 'CLOSED' and public.fn_module_on(p_tenant, 'ICA')
  union all select 'SETTLEMENTS', 'OPEN_SETTLEMENTS', count(*), count(*) filter (where s.due_on < current_date) from cst.settlement s where s.tenant_id = p_tenant and s.internal <> 'WITHDRAWN' and s.customs <> 'CLOSED'
  union all select 'LANDED_COST', 'FINANCE_TO_ANSWER', count(*), count(*) filter (where a.answer_by < current_date) from cst.cost_adjustment a where a.tenant_id = p_tenant and a.status in ('APPROVED', 'NOTIFIED') and public.fn_module_on(p_tenant, 'LCM')
  union all select 'TRADE', 'PROOFS', count(*), count(*) filter (where p.valid_until < current_date) from cst.origin_proof p where p.tenant_id = p_tenant and p.status = 'CONFIRMED' and public.fn_module_on(p_tenant, 'COO')
  union all select 'TRADE', 'PROOFS_DRAFT', count(*), 0 from cst.origin_proof p where p.tenant_id = p_tenant and p.status = 'DRAFT' and public.fn_module_on(p_tenant, 'COO')
  union all select 'TRADE', 'QIZ_AT_RISK', count(*), 0 from cst.qiz_period p where p.tenant_id = p_tenant and p.status = 'OPEN' and cst.fn_qiz_result(p.id) ->> 'state' in ('NOT_MET', 'EVIDENCE_MISSING', 'FACILITY') and public.fn_module_on(p_tenant, 'QIZ')
  union all select 'TRADE', 'QIZ_NO_EVIDENCE', count(*), 0 from cst.qiz_entry e join cst.qiz_period p on p.id = e.period_id where e.tenant_id = p_tenant and p.status = 'OPEN' and e.kind = 'INPUT' and e.content <> 'OTHER' and (e.evidence_ref is null or e.evidence_until < e.day) and public.fn_module_on(p_tenant, 'QIZ')
$$;
-- the ports by what they do: filed at, loaded at, discharged at. Days are counted only where both days are known.
create function cst.fn_tower_ports(p_tenant uuid) returns table (role text, direction text, code text, name text, declarations bigint, cleared bigint, clearing_days numeric, dwell bigint, dwell_days numeric, fees jsonb) language sql stable set search_path to '' as $$
  with d as (select x.*, (select jsonb_object_agg(t.tax_currency, t.n) from (select x.tax_currency, sum(y.paid_amount) as n from cst.declaration_line l join cst.declaration_tax y on y.line_id = l.id where l.declaration_id = x.id and y.tax_type in ('SERVICE_FEE', 'DEVELOPMENT_FEE') having sum(y.paid_amount) > 0) t) as paid_fees
      from cst.declaration x where x.tenant_id = p_tenant and x.status <> 'CANCELLED'),
    r as (select v.role, d.direction, v.code, d.id, extract(epoch from d.released_at - d.lodged_at) / 86400 as clearing, d.paid_fees, d.tax_currency,
        case when v.role = 'POD' then (select max(coalesce(u.left_on, current_date) - u.arrived_on) from ops.consignment_unit u where u.tenant_id = p_tenant and u.shipment_id = d.shipment_id and u.arrived_on is not null) end as dwell
      from d cross join lateral (values ('POF', d.customs_office), ('POL', case when d.direction = 'EXPORT' then d.loading_place end), ('POD', case when d.direction = 'IMPORT' then d.discharge_place end)) v (role, code) where v.code is not null)
  select r.role, r.direction, r.code, (select u.unl_name from md.unl u where u.unl_code = r.code), count(*), count(r.clearing), round(avg(r.clearing), 1), count(r.dwell), round(avg(r.dwell), 1),
    (select jsonb_object_agg(f.k, f.n) from (select e.key as k, sum(e.value::numeric) as n from r b cross join lateral jsonb_each_text(b.paid_fees) e where r.role = 'POF' and b.role = r.role and b.direction = r.direction and b.code = r.code group by e.key) f)
  from r group by r.role, r.direction, r.code
$$;
create function public.fn_tower_home() returns jsonb language plpgsql stable security definer set search_path to '' as $function$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_trace_tenant();
  return jsonb_build_object('as_of', now(), 'on', (select jsonb_object_agg(m.code, public.fn_module_on(v_t, m.code::text)) from public.modules m where m.family::text = 'COMPLIANCE'),
    'money', coalesce((select jsonb_agg(to_jsonb(x)) from cst.fn_tower_money(v_t) x), '[]'), 'counts', coalesce((select jsonb_agg(to_jsonb(x)) from cst.fn_tower_counts(v_t) x), '[]'),
    'ports', coalesce((select jsonb_agg(to_jsonb(x) order by x.role, x.direction, x.declarations desc, x.code) from cst.fn_tower_ports(v_t) x), '[]'),
    'days', coalesce((select jsonb_agg(to_jsonb(x) || jsonb_build_object('days_left', x.due - current_date) order by x.due, x.kind, x.what) from (select * from cst.fn_last_days(v_t) y where y.due is not null order by y.due, y.kind, y.what limit 100) x), '[]'));
end $function$;

do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'public'::regnamespace and (p.proname like 'fn\_trace\_%' or p.proname in ('fn_tower_home', 'fn_qiz_check_save')) loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'cst'::regnamespace and (p.proname like 'fn\_trace\_%' or p.proname like 'fn\_tower\_%' or p.proname in ('fn_claim_recognised', 'fn_regime_most')) loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

select public.fn_app_change_note('Customs', 'New page MATERIAL TRACE: a lot from its purchase order, invoice and import declaration through production to the export, the settlement and the books, and an export back to the lots and customs regimes it was made of. New page CONTROL TOWER: what is open at customs, in guarantees, claims, industrial approvals, settlements, landed cost, export support and origin, each amount by itself, with the ports by what they do. Exports of a qualified zone have five questions that are answered apart. Origin checks know the African Continental Free Trade Area and origin without a preference. Export support has an amount recognised by Finance. FINAL IMPORTATION (FNL) is a module that can be switched on and off.');
