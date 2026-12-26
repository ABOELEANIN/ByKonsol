-- Release 38 (programme V7.1, section 18). Nothing goes to an authority on a rule that no official source confirms because somebody typed a note. It needs an exception: the legal basis,
-- the evidence, the records it is for, a last day, and another person who approves it. An exception never makes a rule confirmed. The charge counts from the day of registration of the import.

create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := replace(pg_get_functiondef(f), chr(13), '');
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;

-- 1. The exceptions ---------------------------------------------------------------------------------------------------------------------------------------
create table cst.rule_exception (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  exception_no text not null check (length(trim(exception_no)) between 1 and 60),
  legal_basis text not null check (length(trim(legal_basis)) between 1 and 2000),
  reason text not null check (length(trim(reason)) between 1 and 2000),
  valid_until date not null,
  status text not null default 'PROPOSED' check (status in ('PROPOSED', 'APPROVED', 'REFUSED', 'TAKEN_BACK')),
  prepared_by uuid default auth.uid(),
  decided_by uuid,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'PROPOSED') = (decided_at is null))
);
comment on table cst.rule_exception is '[Exceptions for unconfirmed rules|Customs|exception_no|exception_no,legal_basis,valid_until,status] Allows named records to go to an authority although no official source confirms the rule behind them. Another person approves it on evidence, it ends on a day, and the rule stays unconfirmed.';
create unique index ux_rule_exception_no on cst.rule_exception (tenant_id, upper(trim(exception_no)));

create table cst.rule_exception_item (
  id bigint generated always as identity primary key,
  exception_id uuid not null references cst.rule_exception (id),
  tenant_id uuid not null references core.organizations (organization_id),
  about text not null check (about in ('SETTLEMENT', 'CLAIM', 'CERTIFICATE')),
  about_id uuid not null,
  rule text not null,
  label text not null,
  unique (exception_id, about_id)
);
comment on table cst.rule_exception_item is '[Records of an exception|Customs|label|about,label,rule] The settlements, claims and certificates that an exception is for, and the rule behind each when it was written. Only added to.';
comment on column cst.rule_exception_item.rule is 'The rule or source the record stood on. When the record gets another rule, the exception does not count for it any more.';
create index ix_rule_exception_item_about on cst.rule_exception_item (about_id);
create index ix_rule_exception_item_tenant on cst.rule_exception_item (tenant_id);

create table cst.rule_exception_event (
  id bigint generated always as identity primary key,
  exception_id uuid not null references cst.rule_exception (id),
  tenant_id uuid not null references core.organizations (organization_id),
  action text not null check (action in ('PREPARED', 'APPROVED', 'REFUSED', 'TAKEN_BACK', 'USED')),
  about_id uuid,
  note text check (length(note) <= 2000),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  check ((action = 'USED') = (about_id is not null))
);
comment on table cst.rule_exception_event is '[History of exceptions|Customs|action|action,note,created_at] Every decision on an exception and every record that went to an authority with it. Only added to.';
create index ix_rule_exception_event_exception on cst.rule_exception_event (exception_id);
create index ix_rule_exception_event_tenant on cst.rule_exception_event (tenant_id);
create trigger trg_10_append_only before update or delete on cst.rule_exception_item for each row execute function goods_services.guard_append_only();
create trigger trg_10_append_only before update or delete on cst.rule_exception_event for each row execute function goods_services.guard_append_only();

do $$
declare t text;
begin
  foreach t in array array['rule_exception', 'rule_exception_item', 'rule_exception_event'] loop
    execute format('alter table cst.%I enable row level security', t);
    execute format('revoke all on cst.%I from public, anon, authenticated', t);
    execute format('grant select on cst.%I to authenticated', t);
    execute format('create policy tenant_read on cst.%I for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), ''{}''::uuid[])))', t);
    execute format('create policy "managers: read" on cst.%I as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on cst.%I as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
    perform audit.fn_attach(format('cst.%I', t)::regclass, '{}');
  end loop;
end $$;

-- 2. Which records stand on a rule that nobody confirmed --------------------------------------------------------------------------------------------------
-- a settlement without duty bears no monthly charge, so no rule of the charge stands behind it
create function cst.fn_unconfirmed(p_tenant uuid) returns table (about text, about_id uuid, rule text, rule_name text, label text, prepared_by uuid) language sql stable set search_path = '' as $$
  select 'SETTLEMENT', s.id, 'charge ' || r.id, concat_ws(' · ', trim_scale(r.month_pct) || ' %', r.basis), concat_ws(' · ', s.settlement_no, s.product), s.prepared_by
    from cst.settlement s join cst.charge_rule r on r.id = s.rule_id where s.tenant_id = p_tenant and s.internal <> 'WITHDRAWN' and s.customs = 'NOT_SENT' and s.principal > 0 and not cst.fn_source_confirmed(r.source_id)
  union all select 'CLAIM', c.id, 'source ' || coalesce(c.source_id::text, 'none'), (select concat_ws(', ', q.regulation, q.article) from cst.reg_source q where q.id = c.source_id), concat_ws(' · ', c.claim_no, c.programme), c.prepared_by
    from cst.claim c where c.tenant_id = p_tenant and c.status in ('DRAFT', 'REVIEW', 'READY') and not cst.fn_source_confirmed(c.source_id)
  union all select 'CERTIFICATE', c.id, 'value ' || r.id, concat_ws(', ', q.regulation, q.article), concat_ws(' · ', c.certificate_no, c.item_code), c.prepared_by
    from cst.component_certificate c join cst.valuation_rule r on r.id = c.rule_id join cst.reg_source q on q.id = r.source_id where c.tenant_id = p_tenant and c.status in ('DRAFT', 'APPROVED') and not cst.fn_source_confirmed(r.source_id)
$$;
create function cst.fn_exception_of(p_about uuid, p_rule text, p_day date) returns uuid language sql stable set search_path = '' as $$
  select e.id from cst.rule_exception_item i join cst.rule_exception e on e.id = i.exception_id where i.about_id = p_about and i.rule = p_rule and e.status = 'APPROVED' and e.valid_until >= greatest(p_day, current_date) order by e.valid_until desc, e.id limit 1
$$;
/* Called before a record goes to an authority. A confirmed rule lets it pass; otherwise only an exception that names it, on the same rule, that still counts today. */
create function cst.fn_may_go_out(p_tenant uuid, p_about uuid, p_day date) returns void language plpgsql set search_path = '' as $$
declare r record; v_id uuid;
begin
  select * into r from cst.fn_unconfirmed(p_tenant) x where x.about_id = p_about;
  if not found then return; end if;
  v_id := cst.fn_exception_of(p_about, r.rule, p_day);
  if v_id is null then
    if exists (select 1 from cst.rule_exception_item i join cst.rule_exception e on e.id = i.exception_id where i.about_id = p_about and e.status = 'APPROVED' and e.valid_until < greatest(p_day, current_date)) then raise exception 'The exception for this record has ended. A new one is needed.'; end if;
    raise exception 'No official source confirms the rule behind this yet. It needs an exception that another person approved: CUSTOMS SETTLEMENTS, EXCEPTIONS.';
  end if;
  insert into cst.rule_exception_event (exception_id, tenant_id, action, about_id, note) values (v_id, p_tenant, 'USED', p_about, r.label);
end $$;
revoke all on function cst.fn_unconfirmed(uuid), cst.fn_exception_of(uuid, text, date), cst.fn_may_go_out(uuid, uuid, date) from public, anon, authenticated;

select pg_temp.splice('public.fn_stl_step(jsonb)', $a$    if v_note is null and exists (select 1 from cst.settlement_amount x where x.settlement_id = s.id and x.stage = 'CALCULATED' and x.code = 'ADDITIONAL_CUSTOMS_CHARGE' and x.amount <> 0) and not (select cst.fn_source_confirmed(r.source_id) from cst.charge_rule r where r.id = s.rule_id) then
      raise exception 'No official source confirms the rule of the monthly charge yet. Enter why this is sent all the same.'; end if;
$a$, $b$    perform cst.fn_may_go_out(v_t, s.id, v_day);
$b$);
select pg_temp.splice('public.fn_rcv_claim_event_save(jsonb)', $a$  elsif act = 'SUBMIT' then
$a$, $b$  elsif act = 'SUBMIT' then
    perform cst.fn_may_go_out(v_t, c.id, v_on);
$b$);
select pg_temp.splice('public.fn_zone_certificate_step(jsonb)', $a$then raise exception 'Enter the number of the customs declaration that releases the goods'; end if;
$a$, $b$then raise exception 'Enter the number of the customs declaration that releases the goods'; end if;
    perform cst.fn_may_go_out(v_t, c.id, v_day);
$b$);

-- 3. Writing an exception down and deciding on it -----------------------------------------------------------------------------------------------------------
create function public.fn_exc_home() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  return jsonb_build_object(
    'exceptions', coalesce((select jsonb_agg(to_jsonb(e) - 'tenant_id' - 'prepared_by' - 'decided_by' - 'decided_at' - 'created_at' || jsonb_build_object('ended', e.valid_until < current_date, 'mine', e.prepared_by = auth.uid(), 'day', e.created_at::date, 'by', (select u.full_name from public.users u where u.id = e.prepared_by), 'decider', (select u.full_name from public.users u where u.id = e.decided_by),
        'items', (select jsonb_agg(jsonb_build_object('about', i.about, 'label', i.label) order by i.id) from cst.rule_exception_item i where i.exception_id = e.id), 'papers', cst.fn_papers(e.id),
        'events', (select jsonb_agg(jsonb_build_object('id', h.id, 'action', h.action, 'day', h.created_at::date, 'note', h.note, 'by', (select u.full_name from public.users u where u.id = h.created_by)) order by h.id desc) from cst.rule_exception_event h where h.exception_id = e.id)) order by e.created_at desc)
      from cst.rule_exception e where e.tenant_id = v_t), '[]'),
    'waiting', coalesce((select jsonb_agg(to_jsonb(x) - 'prepared_by' - 'rule' || jsonb_build_object('covered', cst.fn_exception_of(x.about_id, x.rule, current_date) is not null) order by x.about, x.label) from cst.fn_unconfirmed(v_t) x), '[]'));
end $$;

create function public.fn_exc_save(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_t uuid; v_id uuid; v_until date := nullif(p ->> 'valid_until', '')::date; v_n integer;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  if nullif(trim(p ->> 'exception_no'), '') is null then raise exception 'Enter a number'; end if;
  if nullif(trim(p ->> 'legal_basis'), '') is null then raise exception 'Enter the legal basis: the law, decree or letter that allows it'; end if;
  if nullif(trim(p ->> 'reason'), '') is null then raise exception 'Enter the reason'; end if;
  if v_until is null or v_until < current_date then raise exception 'Enter the last day of the exception. It is not in the past.'; end if;
  if jsonb_typeof(p -> 'records') is distinct from 'array' or jsonb_array_length(p -> 'records') = 0 then raise exception 'Choose the records it is for'; end if;
  insert into cst.rule_exception (tenant_id, exception_no, legal_basis, reason, valid_until) values (v_t, left(trim(p ->> 'exception_no'), 60), left(trim(p ->> 'legal_basis'), 2000), left(trim(p ->> 'reason'), 2000), v_until) returning id into v_id;
  insert into cst.rule_exception_item (exception_id, tenant_id, about, about_id, rule, label) select v_id, v_t, x.about, x.about_id, x.rule, x.label from cst.fn_unconfirmed(v_t) x where x.about_id::text in (select r from jsonb_array_elements_text(p -> 'records') r);
  get diagnostics v_n = row_count;
  if v_n <> (select count(distinct r) from jsonb_array_elements_text(p -> 'records') r) then raise exception 'One of these records needs no exception, or was sent already'; end if;
  insert into cst.rule_exception_event (exception_id, tenant_id, action) values (v_id, v_t, 'PREPARED');
  return v_id;
exception when unique_violation then raise exception 'This number is already used';
end $$;

create function public.fn_exc_step(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare v_t uuid; e cst.rule_exception; act text := p ->> 'action'; v_note text := left(nullif(trim(p ->> 'note'), ''), 2000); v_to text;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_manager_tenant();
  select * into e from cst.rule_exception where id = nullif(p ->> 'id', '')::uuid and tenant_id = v_t for update;
  if e.id is null then raise exception 'Exception not found'; end if;
  if act = 'APPROVE' and e.status = 'PROPOSED' then
    -- always another person, also where an organization switched the second person off for other work
    if auth.uid() is null or e.prepared_by = auth.uid() then raise exception 'Another person than the one who prepared it has to approve it' using errcode = '42501'; end if;
    if exists (select 1 from cst.rule_exception_item i join cst.fn_unconfirmed(v_t) x on x.about_id = i.about_id where i.exception_id = e.id and x.prepared_by = auth.uid()) then raise exception 'You prepared one of the records of this exception. Another person has to approve it.' using errcode = '42501'; end if;
    if e.valid_until < current_date then raise exception 'The last day of this exception is over. Refuse it and write a new one.'; end if;
    if not exists (select 1 from cst.paper f where f.about_id = e.id and f.removed_at is null) then raise exception 'Add the evidence first: the letter, decision or opinion it stands on'; end if;
    v_to := 'APPROVED';
  elsif act = 'REFUSE' and e.status = 'PROPOSED' or act = 'TAKE_BACK' and e.status = 'APPROVED' then
    if v_note is null then raise exception 'Enter the reason'; end if;
    v_to := case act when 'REFUSE' then 'REFUSED' else 'TAKEN_BACK' end;
  else raise exception 'This step does not fit the exception as it is now'; end if;
  update cst.rule_exception set status = v_to, decided_by = auth.uid(), decided_at = now() where id = e.id;
  insert into cst.rule_exception_event (exception_id, tenant_id, action, note) values (e.id, v_t, v_to, v_note);
end $$;
revoke all on function public.fn_exc_home(), public.fn_exc_save(jsonb), public.fn_exc_step(jsonb) from public, anon;
grant execute on function public.fn_exc_home(), public.fn_exc_save(jsonb), public.fn_exc_step(jsonb) to authenticated;

alter table cst.paper drop constraint paper_about_check, add constraint paper_about_check check (about in ('NORM', 'IDA_LICENCE', 'IDA_NEED', 'IDA_CONTENT', 'REGIME_MOVE', 'YEARLY_REPORT', 'SETTLEMENT', 'COST_ADJUSTMENT', 'EXPOSURE_ANSWER', 'GUARANTEE', 'ORDER_SHARE', 'RULE_EXCEPTION'));
select pg_temp.splice('public.fn_cst_paper_save(jsonb)', $a$      when 'GUARANTEE' then$a$, $b$      when 'RULE_EXCEPTION' then exists (select 1 from cst.rule_exception n where n.id = v_of and n.tenant_id = v_t)
      when 'GUARANTEE' then$b$);
select pg_temp.splice('ops.fn_waiting(uuid)', $a$    union all select 'CUSTOMS', 'OBLIGATION',$a$, $b$    union all select 'CUSTOMS', 'EXCEPTION', e.id::text, concat_ws(' · ', e.exception_no, e.valid_until), null, null, e.prepared_by, e.created_at, '/customs/settlements', 'APPROVE', 'REFUSE' from cst.rule_exception e where e.tenant_id = p_tenant and e.status = 'PROPOSED'
    union all select 'CUSTOMS', 'OBLIGATION',$b$);
select pg_temp.splice('public.fn_approval_decide(jsonb)', $a$    when 'OBLIGATION' then$a$, $b$    when 'EXCEPTION' then perform public.fn_exc_step(v_step);
    when 'OBLIGATION' then$b$);

-- 4. The charge counts from the registration of the import ---------------------------------------------------------------------------------------------------
-- another first day needs a rule whose official source was confirmed and was in force on the day of registration
create function cst.fn_source_covers(p_source uuid, p_day date) returns boolean language sql stable set search_path = '' as $$
  select coalesce((select s.verified_on is not null and s.evidence = 'OFFICIAL' and s.effective_from <= p_day and coalesce(s.effective_to, 'infinity') >= p_day from cst.reg_source s where s.id = p_source), false)
$$;
create function cst.trg_settlement_start() returns trigger language plpgsql security definer set search_path = '' as $$
declare v_day date; r cst.charge_rule;
begin
  if tg_op = 'UPDATE' and (new.counts_from, new.rule_id, new.line_id) is not distinct from (old.counts_from, old.rule_id, old.line_id) then return new; end if;
  select d.lodged_at::date into v_day from cst.declaration_line l join cst.declaration d on d.id = l.declaration_id where l.id = new.line_id;
  if new.counts_from is not distinct from v_day then return new; end if;
  select * into r from cst.charge_rule where id = new.rule_id;
  if r.starts_at = 'REGISTERED' or not cst.fn_source_covers(r.source_id, v_day) then raise exception 'The charge counts from the registration of the import on %. Another first day needs a rule with a confirmed official source that was in force on that day.', v_day; end if;
  return new;
end $$;
create trigger trg_15_start before insert or update on cst.settlement for each row execute function cst.trg_settlement_start();
revoke all on function cst.fn_source_covers(uuid, date), cst.trg_settlement_start() from public, anon, authenticated;
select pg_temp.splice('public.fn_stl_rule_step(bigint, text, text)', $a$then perform cst.fn_two_people(v_t, r.created_by);$a$, $b$then
    perform cst.fn_two_people(v_t, r.created_by);
    if r.starts_at <> 'REGISTERED' and not cst.fn_source_confirmed(r.source_id) then raise exception 'A charge that does not count from the registration of the import needs a confirmed official source'; end if;$b$);
-- a source with its confirmation can be named in the rule of an organization
select pg_temp.splice('public.fn_stl_home()', $a$  return jsonb_build_object('organization', v_t,$a$, $b$  return jsonb_build_object('organization', v_t,
    'sources', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'name', concat_ws(', ', q.authority, q.regulation, q.article)) order by q.authority, q.regulation, q.article, q.id) from cst.reg_source q where cst.fn_source_confirmed(q.id)), '[]'),$b$);
select pg_temp.splice('cst.fn_settlement_view(uuid)', $a$    'papers', cst.fn_papers(s.id))$a$, $b$    'exception', (select jsonb_build_object('exception_no', e.exception_no, 'valid_until', e.valid_until) from cst.rule_exception e where e.id = coalesce((select h.exception_id from cst.rule_exception_event h where h.about_id = s.id and h.action = 'USED' order by h.id desc limit 1), cst.fn_exception_of(s.id, 'charge ' || s.rule_id, current_date))),
    'papers', cst.fn_papers(s.id))$b$);

select public.fn_app_change_note('Customs', 'CUSTOMS SETTLEMENTS (/customs/settlements) has the tab EXCEPTIONS. A settlement, refund claim or component certificate whose rule no official source confirms is not sent to customs or released because of a note any more. It needs an exception with a legal basis, evidence, the records it is for and a last day, approved by another person, also on /approvals. The rule stays unconfirmed. The monthly charge always counts from the registration of the import; another first day needs a rule with a confirmed official source that was in force then.');
