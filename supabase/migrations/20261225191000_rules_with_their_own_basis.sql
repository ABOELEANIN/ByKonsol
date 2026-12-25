-- Release 28, part B (programme V7.0). The refund for goods that were refused and sent back stands on a rule of its own and no longer on the
-- drawback schemes: a change of drawback changes nothing for goods imported for home use. And a rule of the monthly charge counts only after a
-- second person approved it; until an official source confirms it, everything worked out with it says so.

-- 1. The rule for refused goods -----------------------------------------------------------------------------------------------------------------------
create table cst.refused_goods_rule (
  id bigint generated always as identity primary key,
  country_code text not null check (country_code ~ '^[A-Z]{2}$'),
  refund_pct numeric(9, 4) not null check (refund_pct between 0 and 100),
  return_months integer not null check (return_months > 0),
  effective_from date not null,
  effective_to date check (effective_to >= effective_from),
  basis text not null check (length(trim(basis)) between 1 and 1000),
  source_id uuid references cst.reg_source (id),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (country_code, effective_from)
);
comment on table cst.refused_goods_rule is '[Rules for refused goods|Customs|country_code|refund_pct,return_months,effective_from] How much of the duty of a final importation comes back for goods that were refused for their quality and sent back, and within how many months after the payment. It has nothing to do with drawback.';
create index ix_refused_goods_rule_source on cst.refused_goods_rule (source_id);
create trigger trg_50_no_overlap after insert or update on cst.refused_goods_rule for each row execute function goods_services.guard_no_overlap('country_code');
alter table cst.refused_goods_rule enable row level security;
revoke all on cst.refused_goods_rule from public, anon, authenticated;
grant select on cst.refused_goods_rule to authenticated;
create policy read_all on cst.refused_goods_rule for select to authenticated using (true);
select audit.fn_attach('cst.refused_goods_rule');
-- the numbers that were used until today, so that nothing changes on the day of the release
insert into cst.refused_goods_rule (country_code, refund_pct, return_months, effective_from, effective_to, basis)
  select split_part(e.scheme_code, '-', 1), e.refund_pct, e.return_months, e.effective_from, e.effective_to, 'Taken over from the rules of drawback on 25 December 2026. Not confirmed by an official source for refused goods.'
  from goods_services.entitlement_scheme e where e.kind = 'DRAWBACK' and e.return_months is not null;

create function cst.fn_refused_goods_rule(p_country text, p_day date) returns cst.refused_goods_rule language sql stable set search_path = '' as $$
  select r from cst.refused_goods_rule r where r.country_code = p_country and r.effective_from <= p_day and (r.effective_to is null or r.effective_to >= p_day) order by r.effective_from desc limit 1
$$;

CREATE OR REPLACE FUNCTION cst.fn_home_refund(p_tenant uuid)
 RETURNS TABLE(line_id uuid, paid numeric, refund_pct numeric, last_day date, share_used numeric, share_proven numeric, entitled numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select l.id, t.paid_amount, k.refund_pct, y.last_day, s.used, s.proven, round(t.paid_amount * s.proven * coalesce(k.refund_pct, 0) / 100, 2)
  from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id
  join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY' and t.paid_amount > 0
  join cst.fn_return_rule(p_tenant) y on y.line_id = l.id
  left join lateral cst.fn_refused_goods_rule(d.country_code, d.paid_at::date) k on true
  cross join lateral (select greatest(sum(z.qty), max(case when l.uom is null or l.uom = g.base_uom then l.quantity end)) as qty
    from goods_services.lot z join goods_services.goods_services g on g.organization_uid = z.organization_uid and g.item_code = z.item_code where z.organization_uid = core.tenant_org(p_tenant) and z.declaration_line_id = l.id) q
  cross join lateral (select coalesce(sum(r.qty), 0) as qty, coalesce(sum(r.qty) filter (where r.proven), 0) as proven from cst.fn_returns(p_tenant) r where r.import_line = l.id) b
  cross join lateral (select least(1, coalesce(b.qty / nullif(q.qty, 0), 0)) as used, least(1, coalesce(b.proven / nullif(q.qty, 0), 0)) as proven) s
  where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.regime = 'HOME_USE' and d.status in ('PAID', 'RELEASED')
$function$;

CREATE OR REPLACE FUNCTION cst.fn_return_rule(p_tenant uuid)
 RETURNS TABLE(line_id uuid, last_day date)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select l.id, (d.paid_at::date + make_interval(months => s.return_months))::date
  from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id
  join cst.declaration_tax t on t.line_id = l.id and t.tax_type = 'DUTY' and t.paid_amount > 0
  join lateral (select r.return_months from cst.fn_refused_goods_rule(d.country_code, d.paid_at::date) r where d.regime = 'HOME_USE' and r.id is not null
    union all (select e.return_months from goods_services.entitlement_scheme e where d.regime = 'DRAWBACK' and e.kind = 'DRAWBACK' and e.scheme_code like d.country_code || '-%' and e.effective_from <= d.paid_at::date
    and (e.effective_to is null or e.effective_to >= d.paid_at::date) order by e.effective_from desc limit 1)) s on s.return_months is not null
  where d.tenant_id = p_tenant and d.direction = 'IMPORT' and d.regime in ('HOME_USE', 'DRAWBACK') and d.status in ('PAID', 'RELEASED')
$function$;


-- Rules of a country belong to the platform. A new one ends the one before it; the day of payment decides which one counts
create function public.fn_fnl_rule_save(p jsonb) returns bigint language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_day date := nullif(p ->> 'effective_from', '')::date; v_country text := upper(coalesce(nullif(trim(p ->> 'country_code'), ''), 'EG')); r cst.refused_goods_rule;
begin
  if not public.is_platform_admin() then raise exception 'Only the Portal Admin sets the rules of a country' using errcode = '42501'; end if;
  if nullif(p ->> 'refund_pct', '') is null then raise exception 'Enter how much of the duty comes back'; end if;
  if nullif(p ->> 'return_months', '') is null then raise exception 'Enter within how many months the goods have to leave'; end if;
  if v_day is null then raise exception 'Enter the first day'; end if;
  if nullif(trim(p ->> 'basis'), '') is null then raise exception 'Enter what this stands on'; end if;
  perform pg_advisory_xact_lock(hashtextextended('cst.refused_goods_rule ' || v_country, 0));
  select * into r from cst.refused_goods_rule x where x.country_code = v_country order by x.effective_from desc limit 1 for update;
  if r.effective_from >= v_day then raise exception 'A newer rule starts on %', r.effective_from; end if;
  if r.id is not null and (r.effective_to is null or r.effective_to >= v_day) then update cst.refused_goods_rule set effective_to = v_day - 1 where id = r.id; end if;
  insert into cst.refused_goods_rule (country_code, refund_pct, return_months, effective_from, basis, source_id)
    values (v_country, (p ->> 'refund_pct')::numeric, (p ->> 'return_months')::integer, v_day, left(trim(p ->> 'basis'), 1000), nullif(p ->> 'source_id', '')::uuid) returning id into v_id;
  return v_id;
exception when check_violation or numeric_value_out_of_range then raise exception 'The refund lies between 0 and 100 percent, and the months above 0';
end $$;

create function public.fn_fnl_rules() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.fn_need_module('CST');
  if not public.is_platform_admin() then perform cst.fn_manager_tenant(); end if;
  return jsonb_build_object('can_edit', public.is_platform_admin(),
    'rules', coalesce((select jsonb_agg(to_jsonb(r) - 'created_by' - 'created_at' || jsonb_build_object('confirmed', cst.fn_source_confirmed(r.source_id)) order by r.country_code, r.effective_from desc) from cst.refused_goods_rule r), '[]'),
    'sources', case when public.is_platform_admin() then coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', concat_ws(', ', s.regulation, s.article), 'confirmed', cst.fn_source_confirmed(s.id)) order by s.regulation, s.article) from cst.reg_source s where s.module in ('FNL', 'CST')), '[]') else '[]' end);
end $$;

-- 2. Rules of the monthly charge are approved by a second person ----------------------------------------------------------------------------------------
alter table cst.charge_rule add column status text not null default 'PROPOSED' check (status in ('PROPOSED', 'APPROVED', 'REFUSED')),
  add column decided_by uuid, add column decided_at timestamptz, add column decided_why text check (length(decided_why) <= 1000);
comment on column cst.charge_rule.status is 'Only an approved rule is used. Whether an official source confirms it is another question: that stands at its source.';
drop trigger trg_10_append_only on cst.charge_rule;
update cst.charge_rule set status = 'APPROVED', decided_at = now(), decided_why = 'In use before approvals were recorded (release 28)';
alter table cst.charge_rule add constraint charge_rule_decided_check check ((status = 'PROPOSED') = (decided_at is null));
alter table cst.charge_rule drop constraint charge_rule_tenant_id_regime_valid_from_key;
create unique index ux_charge_rule_day on cst.charge_rule (tenant_id, regime, valid_from) nulls not distinct where status <> 'REFUSED';
create function cst.trg_charge_rule_stays() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then raise exception 'A rule of the monthly charge stays. Set a new one.' using errcode = '23514'; end if;
  if old.status <> 'PROPOSED' or to_jsonb(new) - '{status,decided_by,decided_at,decided_why}'::text[] <> to_jsonb(old) - '{status,decided_by,decided_at,decided_why}'::text[] then
    raise exception 'A rule of the monthly charge is not changed. Set a new one from another day.' using errcode = '23514'; end if;
  return new;
end $$;
create trigger trg_10_stays before update or delete on cst.charge_rule for each row execute function cst.trg_charge_rule_stays();

CREATE OR REPLACE FUNCTION cst.fn_charge_rule(p_tenant uuid, p_regime text, p_day date)
 RETURNS cst.charge_rule
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select r from cst.charge_rule r where r.status = 'APPROVED' and (r.tenant_id = p_tenant or r.tenant_id is null) and r.regime in ('ANY', p_regime) and r.valid_from <= p_day
  order by r.tenant_id is null, r.regime = 'ANY', r.valid_from desc limit 1
$function$;

CREATE OR REPLACE FUNCTION public.fn_stl_rule_save(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; v_id bigint;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if nullif(p ->> 'month_pct', '') is null then raise exception 'Enter the rate for a month'; end if;
  if nullif(trim(p ->> 'basis'), '') is null then raise exception 'Enter what this stands on'; end if;
  if nullif(p ->> 'valid_from', '') is null then raise exception 'Enter the first day'; end if;
  insert into cst.charge_rule (tenant_id, regime, month_pct, part_month, starts_at, vat_pct, basis, valid_from, source_id) values (v_t, coalesce(nullif(p ->> 'regime', ''), 'ANY'), (p ->> 'month_pct')::numeric, coalesce(nullif(p ->> 'part_month', ''), 'FULL'), coalesce(nullif(p ->> 'starts_at', ''), 'REGISTERED'),
    nullif(p ->> 'vat_pct', '')::numeric, left(trim(p ->> 'basis'), 1000), (p ->> 'valid_from')::date, nullif(p ->> 'source_id', '')::uuid) returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception 'A rule for this regime already starts on this day';
  when foreign_key_violation then raise exception 'Source not found';
  when check_violation or numeric_value_out_of_range then raise exception 'A rate lies between 0 and 100';
end $function$;


create function public.fn_stl_rule_step(p_id bigint, p_action text, p_note text default null) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; r cst.charge_rule;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  select * into r from cst.charge_rule where id = p_id and tenant_id = v_t for update;
  if r.id is null then raise exception 'Rule not found'; end if;
  if r.status <> 'PROPOSED' or p_action is null or p_action not in ('APPROVE', 'REFUSE') then raise exception 'This step does not fit the rule as it is now'; end if;
  if p_action = 'APPROVE' then perform cst.fn_two_people(v_t, r.created_by);
  elsif nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  update cst.charge_rule set status = case p_action when 'APPROVE' then 'APPROVED' else 'REFUSED' end, decided_by = auth.uid(), decided_at = now(), decided_why = left(nullif(trim(p_note), ''), 1000) where id = r.id;
end $$;

CREATE OR REPLACE FUNCTION public.fn_stl_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  return jsonb_build_object('organization', v_t,
    'settlements', coalesce((select jsonb_agg(cst.fn_settlement_view(s.id) order by s.created_at desc) from cst.settlement s where s.tenant_id = v_t), '[]'),
    'rules', coalesce((select jsonb_agg(to_jsonb(r) - 'tenant_id' - 'created_by' - 'created_at' - 'source_id' - 'decided_by' || jsonb_build_object('own', r.tenant_id is not null, 'mine', r.created_by = auth.uid(), 'decider', (select u.full_name from public.users u where u.id = r.decided_by), 'by', (select u.full_name from public.users u where u.id = r.created_by), 'confirmed', cst.fn_source_confirmed(r.source_id)) order by r.tenant_id is null, r.regime, r.valid_from desc)
      from cst.charge_rule r where r.tenant_id = v_t or r.tenant_id is null), '[]'),
    -- every difference of the yearly reports, where it stands, and what was answered
    'found', coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'yearly_line_id' - 'updated_at' - 'created_at' || to_jsonb(f) || jsonb_build_object('year', y.code, 'version', r.version, 'year_open', y.status = 'OPEN', 'treatment', case when e.kind <> 'EXCESS' then 'INFORMATION' when e.regime = 'DRAWBACK' then 'OVERCLAIM' else 'DUTY_DUE' end,
          'declaration_no', d.declaration_no, 'line_no', l.line_no,
          'orders', coalesce((select jsonb_agg(jsonb_build_object('order_no', o.order_no, 'finished_on', o.finished_on, 'accepted', o.accepted, 'actual', o.actual, 'excess', o.excess, 'favourable', o.favourable, 'figures', (select n.norm_no || ' v' || n.version from cst.norm n where n.id = o.norm_id)) order by o.finished_on, o.order_no) from cst.yearly_order o where o.yearly_line_id = e.yearly_line_id), '[]'),
          'settlements', (select string_agg(s.settlement_no, ', ' order by s.settlement_no) from cst.settlement_exposure z join cst.settlement s on s.id = z.settlement_id where z.exposure_id = e.id and s.internal <> 'WITHDRAWN'),
          'history', (select jsonb_agg(jsonb_build_object('id', h.id, 'what', h.what, 'version', (select g.version from cst.yearly_report g where g.id = h.report_id), 'qty_before', h.qty_before, 'qty', h.qty, 'duty_before', h.duty_before, 'duty', h.duty, 'day', h.created_at::date) order by h.id desc) from cst.exposure_event h where h.exposure_id = e.id),
          'answers', coalesce((select jsonb_agg(to_jsonb(w) - 'tenant_id' - 'exposure_id' - 'prepared_by' - 'decided_by' - 'created_at' - 'decided_at' || jsonb_build_object('mine', w.prepared_by = auth.uid(), 'day', w.created_at::date, 'decided_on', w.decided_at::date, 'by', (select u.full_name from public.users u where u.id = w.prepared_by), 'decider', (select u.full_name from public.users u where u.id = w.decided_by), 'papers', cst.fn_papers(w.id)) order by w.created_at desc)
            from cst.exposure_answer w where w.exposure_id = e.id), '[]')) order by y.starts_on desc, e.duty desc, e.exposure_no)
      from cst.exposure e join cst.fn_exposures(v_t) f on f.id = e.id join cst.fiscal_year y on y.id = e.year_id join cst.yearly_report r on r.id = e.report_id left join cst.declaration_line l on l.id = e.line_id left join cst.declaration d on d.id = l.declaration_id where e.tenant_id = v_t), '[]'),
    'lines', coalesce((select jsonb_agg(jsonb_build_object('line_id', l.id, 'declaration_no', d.declaration_no, 'line_no', l.line_no, 'description', coalesce(l.description, l.item_code), 'regime', d.regime, 'registered_on', d.lodged_at::date, 'currency', d.tax_currency, 'duty', o.duty, 'vat', o.vat) order by d.lodged_at desc, d.declaration_no, l.line_no)
      from cst.declaration d join cst.declaration_line l on l.declaration_id = d.id left join (select b.line_id, max(b.assessed) filter (where b.component = 'DUTY') as duty, max(b.assessed) filter (where b.component = 'VAT') as vat from cst.fn_obligations(v_t) b group by 1) o on o.line_id = l.id
      where d.tenant_id = v_t and d.direction = 'IMPORT' and d.status not in ('DRAFT', 'CANCELLED') and d.lodged_at is not null), '[]'));
end $function$;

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

do $$
declare f regprocedure;
begin
  foreach f in array array['public.fn_fnl_rule_save(jsonb)', 'public.fn_fnl_rules()', 'public.fn_stl_rule_step(bigint, text, text)']::regprocedure[] loop
    execute format('revoke all on function %s from public, anon', f); execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
