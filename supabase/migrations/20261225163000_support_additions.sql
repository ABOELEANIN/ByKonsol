-- Export support with what the programme adds or takes off beside its rate (programme V6.0, section 57 and acceptance test 37).
alter table cst.claim_line
  add column if not exists addition numeric(18,2) not null default 0 check (addition >= 0),
  add column if not exists deduction numeric(18,2) not null default 0 check (deduction >= 0),
  add column if not exists adjust_rule text check (length(trim(adjust_rule)) between 1 and 300);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'claim_line_adjusted') then
    alter table cst.claim_line add constraint claim_line_adjusted check ((addition + deduction > 0) = (adjust_rule is not null) and (addition + deduction = 0 or basis is not null));
  end if;
end $$;
comment on column cst.claim_line.addition is 'What the support programme adds to value times rate';
comment on column cst.claim_line.deduction is 'What the support programme takes off';
comment on column cst.claim_line.adjust_rule is 'The rule of the programme for it';

CREATE OR REPLACE FUNCTION public.fn_rcv_claim_save(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := cst.fn_manager_tenant(); v_id uuid := nullif(p ->> 'id', '')::uuid; v_module text := p ->> 'module'; c cst.claim; x jsonb; d cst.declaration; v_line uuid; n int := 0;
  v_no text := nullif(trim(p ->> 'claim_no'), ''); v_cur text := nullif(upper(p ->> 'currency'), ''); v_basis numeric; v_rate numeric; v_amount numeric; v_add numeric; v_less numeric; v_rule text; g cst.support_programme;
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
    n := n + 1; v_line := nullif(x ->> 'declaration_line_id', '')::uuid; v_basis := null; v_rate := null; v_add := 0; v_less := 0; v_rule := null; v_amount := nullif(x ->> 'amount', '')::numeric;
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
      v_amount := round(v_basis * v_rate / 100, 2) + v_add - v_less;
    end if;
    if coalesce(v_amount, 0) <= 0 then raise exception 'Line %: enter an amount above 0', n; end if;
    begin
      insert into cst.claim_line (claim_id, tenant_id, declaration_line_id, basis, rate_pct, addition, deduction, adjust_rule, amount) values (v_id, v_t, v_line, v_basis, v_rate, v_add, v_less, v_rule, v_amount);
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
        'lines', coalesce((select jsonb_agg(jsonb_build_object('declaration_line_id', l.declaration_line_id, 'basis', l.basis, 'rate_pct', l.rate_pct, 'addition', l.addition, 'deduction', l.deduction, 'adjust_rule', l.adjust_rule, 'amount', l.amount,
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

-- where the rules of three modules stand; each waits for a person who confirms it
insert into cst.reg_source (module, jurisdiction, authority, regulation, article, says, url, evidence, note)
  select x.module, 'EG', x.authority, x.regulation, x.article, x.says, x.url, 'SECONDARY', x.note from (values
    ('FNL', 'Egyptian Customs Authority', 'Customs Law 207 of 2020', '37, 62', 'Duty that was paid comes back for goods that were imported and then refused for good, when they leave the country within one year of the payment. The executive regulation has the conditions, also for goods that an authority refused.',
      'https://alberonsy.com/?p=2979', 'Arabic text on the page of a law firm; compare with the Official Gazette. The conditions of the executive regulation were not read.'),
    ('ICA', 'Ministry of Trade and Industry', 'Customs Law 207 of 2020', '33, 36', 'The body named by the minister for trade and industry sets the shares of waste and scrap for materials under temporary admission and drawback.',
      'https://alberonsy.com/?p=2979', 'Arabic text on the page of a law firm; compare with the Official Gazette. The decision that names the body was not read.'),
    ('IDA', 'Industrial Development Authority', 'Law 15 of 2017 on industrial licences', null, 'An industrial facility works under a notification or, where the risk is high, under a licence given before. It is entered in the industrial register, for five years at a time.',
      'https://www.legal500.com/intelligence/egypt/government-public-sector/industrial-registry-and-operating-licenses-in-egypt-procedures-and-law-no-15-of-2017', 'Summary by a law firm without article numbers; the text of the law was not read. Nothing was read about approvals for imported materials and parts.')
  ) x (module, authority, regulation, article, says, url, note)
  where exists (select 1 from md.cnt where cnt_code = 'EG') and not exists (select 1 from cst.reg_source r where r.module = x.module and r.regulation = x.regulation);

select public.fn_app_change_note('Customs', 'Export support: what a programme adds or takes off beside its rate stands on the claim line, with its rule.');
