-- One register of customs rules with versions and an approval, and one engine that answers for a customs file (docs/adr/0089).
set local lock_timeout = '3s';

create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void language plpgsql as $function$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) by 2 loop
    if length(d) - length(replace(d, p_pairs[i], '')) <> length(p_pairs[i]) then raise exception '%: % was not found once', p_fn, p_pairs[i]; end if;
    d := replace(d, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute d;
end $function$;

create table cst.customs_rule (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid references core.organizations (organization_id),
  rule_no text not null check (length(rule_no) between 1 and 40),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  unique nulls not distinct (tenant_id, rule_no)
);
comment on table cst.customs_rule is '[Customs rules|Customs|rule_no|rule_no,created_at] A customs rule kept as data, with its versions. Without an organization it is the same for every organization.';

create table cst.customs_rule_version (
  id uuid primary key default gen_random_uuid(),
  rule_id uuid not null references cst.customs_rule (id),
  tenant_id uuid references core.organizations (organization_id),
  version smallint not null check (version > 0),
  name text not null check (length(name) between 1 and 200),
  -- when the rule applies: an empty list means any
  jurisdiction char(2) not null default 'EG',
  direction text check (direction in ('IMPORT', 'EXPORT', 'TRANSIT', 'STORAGE')),
  sides text[], regimes text[], activities text[], purposes text[], routes text[], hs_codes text[], origins text[],
  -- what it answers
  result text not null check (result in ('ELIGIBLE', 'CONDITIONS', 'DOCUMENTS', 'APPROVAL', 'RESTRICTED', 'PROHIBITED')),
  condition text check (length(condition) <= 1000),
  documents text[], authority text references cst.permit_authority (code),
  guarantee text check (length(guarantee) <= 300), calculation text check (length(calculation) <= 300),
  deadline_count smallint check (deadline_count > 0), deadline_unit text check (deadline_unit in ('DAY', 'MONTH', 'YEAR')), deadline_from text check (length(deadline_from) <= 200),
  -- what it stands on
  source_code text not null, article text check (length(article) <= 200), law_id text,
  effective_from date not null, effective_to date,
  status text not null default 'DRAFT' check (status in ('DRAFT', 'REVIEWED', 'APPROVED', 'RETIRED')),
  written_by uuid default auth.uid(), written_at timestamptz not null default now(),
  reviewed_by uuid, reviewed_at timestamptz, approved_by uuid, approved_at timestamptz,
  retired_by uuid, retired_at timestamptz, retired_why text check (length(retired_why) <= 1000),
  unique (rule_id, version),
  check (effective_to >= effective_from), check ((deadline_count is null) = (deadline_unit is null)),
  check (result <> 'DOCUMENTS' or cardinality(documents) > 0), check (result <> 'CONDITIONS' or condition is not null), check (status <> 'APPROVED' or approved_at is not null)
);
comment on table cst.customs_rule_version is '[Versions of customs rules|Customs|name|version,name,result,status,effective_from,effective_to] What a customs rule says, for which goods and companies, on which law it stands and from which day. An approved version is never changed: a change is a new version.';
create index customs_rule_version_tenant_idx on cst.customs_rule_version (tenant_id);
create index customs_rule_version_authority_idx on cst.customs_rule_version (authority) where authority is not null;

create table cst.customs_rule_approval (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  version_id uuid not null references cst.customs_rule_version (id),
  approved_by uuid default auth.uid(), approved_at timestamptz not null default now(),
  ended_by uuid, ended_at timestamptz, ended_why text check (length(ended_why) between 1 and 1000),
  check ((ended_at is null) = (ended_why is null))
);
comment on table cst.customs_rule_approval is '[Rules approved by an organization|Customs|version_id|approved_at,ended_at,ended_why] A rule for every organization that one organization approved for itself, before it was approved for all.';
create unique index customs_rule_approval_once on cst.customs_rule_approval (tenant_id, version_id) where ended_at is null;
create index customs_rule_approval_version_idx on cst.customs_rule_approval (version_id);

create table cst.customs_rule_answer (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  file_id uuid not null references cst.customs_file (id) on delete cascade,
  on_day date not null, result text not null, facts jsonb not null, rules jsonb not null, missing text[] not null,
  asked_by uuid default auth.uid(), asked_at timestamptz not null default now()
);
comment on table cst.customs_rule_answer is '[Answers of the customs rules|Customs|result|result,on_day,asked_at] What the rules answered for a customs file, with the day, the facts and the versions used. Never changed: another question is another row.';
create index customs_rule_answer_file_idx on cst.customs_rule_answer (file_id, id desc);
create index customs_rule_answer_tenant_idx on cst.customs_rule_answer (tenant_id);

do $do$
declare t text;
begin
  foreach t in array array['cst.customs_rule', 'cst.customs_rule_version', 'cst.customs_rule_approval', 'cst.customs_rule_answer'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    perform audit.fn_attach(t::regclass);
    execute format('create policy tenant_read on %s for select to authenticated using ((select public.is_platform_admin()) or tenant_id is null or tenant_id = (select public.current_tenant_id()))', t);
    execute format('create policy "managers: read" on %s as restrictive for select to authenticated using ((select public.fn_is_manager()))', t);
    execute format('create policy "modules of the person" on %s as restrictive for select to authenticated using (not (select public.fn_my_module_off(''CST'')))', t);
  end loop;
end $do$;

-- what a version says never changes once it was approved; an answer never changes at all
create function cst.trg_rule_kept() returns trigger language plpgsql set search_path to '' as $$
begin
  if tg_table_name = 'customs_rule_answer' then raise exception 'An answer of the rules is never changed'; end if;
  if old.status in ('APPROVED', 'RETIRED') and to_jsonb(old) - array['status', 'retired_by', 'retired_at', 'retired_why'] is distinct from to_jsonb(new) - array['status', 'retired_by', 'retired_at', 'retired_why'] then raise exception 'An approved rule is never changed. Write a new version.'; end if;
  return new;
end $$;
create trigger trg_10_kept before update on cst.customs_rule_version for each row execute function cst.trg_rule_kept();
create trigger trg_10_kept before update on cst.customs_rule_answer for each row execute function cst.trg_rule_kept();

-- the Customs Manager, the Logistics Director, the Logistics Manager or the Super Admin (owner, 31 December 2026)
create function cst.fn_approves_rules() returns boolean language sql stable set search_path to '' as $$
  select ops.fn_super_decides() or coalesce(public.me_role() in ('logistics_director', 'logistics_manager', 'stakeholder_admin'), false) or ops.fn_work_level(public.current_tenant_id(), public.fn_me(), 'DUTY') >= 3
$$;
-- a version counts when it is approved for all, or by this organization
create function cst.fn_rule_counts(v cst.customs_rule_version, p_tenant uuid) returns boolean language sql stable set search_path to '' as $$
  select v.status = 'APPROVED' or v.status <> 'RETIRED' and exists (select 1 from cst.customs_rule_approval a where a.version_id = v.id and a.tenant_id = p_tenant and a.ended_at is null)
$$;
-- the text the rule stands on was changed, or a newer law touches it: a person reads the rule again, the app never changes it
create function cst.fn_rule_review(v cst.customs_rule_version, p_since timestamptz) returns boolean language sql stable set search_path to '' as $$
  select exists (select 1 from cst.reg_source s where s.code = v.source_code and (s.stated in ('SUPERSEDED', 'DISPUTED') or s.effective_to < current_date or exists (select 1 from cst.reg_source_version h where h.source_id = s.id and h.changed_at > p_since)))
    or v.law_id is not null and exists (select 1 from public.aim_legal_registry l where v.law_id = any (l.amends || l.repeals) and l.first_seen > p_since::date)
$$;

-- Three answers for each scope: true, false, or unknown when the fact is missing
create function cst.fn_rule_scope(p_wanted text[], p_fact text) returns boolean language sql immutable set search_path to '' as $$
  select case when cardinality(coalesce(p_wanted, '{}')) = 0 then true else p_fact = any (p_wanted) end
$$;
create function cst.fn_rule_hs(p_wanted text[], p_hs text) returns boolean language sql immutable set search_path to '' as $$
  select case when cardinality(coalesce(p_wanted, '{}')) = 0 then true when p_hs is null then null
    when exists (select 1 from unnest(p_wanted) h where p_hs like h || '%') then true when exists (select 1 from unnest(p_wanted) h where h like p_hs || '%') then null else false end
$$;
create function cst.fn_rule_line(v cst.customs_rule_version, x jsonb) returns boolean language sql immutable set search_path to '' as $$
  select cst.fn_rule_scope(v.origins, x ->> 'origin') and cst.fn_rule_hs(v.hs_codes, x ->> 'hs')
$$;
-- the authorities that have approved the whole quantity of a goods line
create function cst.fn_line_approvals(p_line uuid) returns jsonb language sql stable set search_path to '' as $$
  select coalesce(jsonb_agg(q.authority order by q.authority), '[]') from (select p.authority from cst.permit_use u join cst.permit p on p.id = u.permit_id join ops.shipment_line x on x.id = u.shipment_line_id
    where u.shipment_line_id = p_line and u.taken_back_at is null and p.ended_at is null and (p.valid_until is null or p.valid_until >= current_date) group by p.authority, x.quantity having sum(u.quantity) >= x.quantity) q
$$;

-- The engine. Facts in, one of 8 results out, with every rule that was used and every fact that is missing.
create function cst.fn_rules_answer(p_tenant uuid, f jsonb, p_day date) returns jsonb language plpgsql stable set search_path to '' as $$
declare v cst.customs_rule_version; r record; x boolean; b boolean; v_no text; v_rules jsonb := '[]'; v_missing text[] := '{}'; v_got text; v_result text; v_open text[]; v_firm text[] := '{}'; v_waits boolean := false; v_lines jsonb := coalesce(f -> 'lines', '[]');
begin
  select array_agg(k order by n) into v_missing from unnest(array['direction', 'purpose', 'route']) with ordinality q (k, n) where f ->> k is null;
  v_missing := coalesce(v_missing, '{}');
  for r in select c.id, c.rule_no from cst.customs_rule c where c.tenant_id is null or c.tenant_id = p_tenant order by c.rule_no, c.id loop
    v_no := r.rule_no;
    -- the newest approved version of that day; without one, what is still being written
    select y.* into v from cst.customs_rule_version y where y.rule_id = r.id and y.status <> 'RETIRED' and p_day between y.effective_from and coalesce(y.effective_to, 'infinity') order by cst.fn_rule_counts(y, p_tenant) desc, y.version desc limit 1;
    continue when v.id is null;
    x := v.jurisdiction = 'EG' and (v.direction is null or v.direction = f ->> 'direction') and cst.fn_rule_scope(v.sides, f ->> 'side') and cst.fn_rule_scope(v.regimes, f ->> 'regime') and cst.fn_rule_scope(v.activities, f ->> 'activity')
      and cst.fn_rule_scope(v.purposes, f ->> 'purpose') and cst.fn_rule_scope(v.routes, f ->> 'route');
    b := true;
    if cardinality(coalesce(v.hs_codes, '{}')) + cardinality(coalesce(v.origins, '{}')) > 0 then
      select case when bool_or(cst.fn_rule_line(v, l)) then true when count(*) = 0 or bool_or(cst.fn_rule_line(v, l) is null) then null else false end into b from jsonb_array_elements(v_lines) l;
    end if;
    x := x and b;
    continue when x is false;
    if x is null then
      select v_missing || coalesce(array_agg(k order by n), '{}') into v_missing from (values (1, 'side', cst.fn_rule_scope(v.sides, f ->> 'side') is null), (2, 'regime', cst.fn_rule_scope(v.regimes, f ->> 'regime') is null), (3, 'activity', cst.fn_rule_scope(v.activities, f ->> 'activity') is null),
        (4, 'hs', b is null and cardinality(coalesce(v.hs_codes, '{}')) > 0 and (v_lines = '[]' or exists (select 1 from jsonb_array_elements(v_lines) l where cst.fn_rule_hs(v.hs_codes, l ->> 'hs') is null))),
        (5, 'origin', b is null and cardinality(coalesce(v.origins, '{}')) > 0 and (v_lines = '[]' or exists (select 1 from jsonb_array_elements(v_lines) l where l ->> 'origin' is null)))) q (n, k, gone) where q.gone and not k = any (v_missing);
      continue;
    end if;
    -- papers that are there and approvals that cover the goods are no longer asked for
    v_open := array(select d from unnest(coalesce(v.documents, '{}')) d where not coalesce(f -> 'papers', '[]') ? d);
    v_got := case when v.result = 'DOCUMENTS' and v_open = '{}' then 'ELIGIBLE'
      when v.result = 'APPROVAL' and v.authority is not null and v_lines <> '[]' and not exists (select 1 from jsonb_array_elements(v_lines) l where cst.fn_rule_line(v, l) and not coalesce(l -> 'approved', '[]') ? v.authority) then 'ELIGIBLE' else v.result end;
    x := cst.fn_rule_counts(v, p_tenant) and exists (select 1 from cst.reg_source s where s.code = v.source_code and cst.fn_source_covers(s.id, p_day));
    if x then v_firm := v_firm || v_got; else v_waits := true; end if;
    v_rules := v_rules || jsonb_build_object('version_id', v.id, 'no', v_no, 'version', v.version, 'name', v.name, 'result', v.result, 'now', v_got, 'counts', x, 'why_not', case when x then null when not cst.fn_rule_counts(v, p_tenant) then 'RULE' else 'SOURCE' end,
      'condition', v.condition, 'documents', to_jsonb(v_open), 'authority', v.authority, 'guarantee', v.guarantee, 'calculation', v.calculation, 'deadline_count', v.deadline_count, 'deadline_unit', v.deadline_unit, 'deadline_from', v.deadline_from, 'source', v.source_code, 'article', v.article);
  end loop;
  -- a prohibition stands whatever is still unknown; what nobody approved is never "eligible"
  v_result := case when 'PROHIBITED' = any (v_firm) then 'PROHIBITED' when 'RESTRICTED' = any (v_firm) then 'RESTRICTED' when v_missing <> '{}' then 'INSUFFICIENT' when v_waits or v_firm = '{}' then 'MANUAL'
    when 'APPROVAL' = any (v_firm) then 'APPROVAL' when 'DOCUMENTS' = any (v_firm) then 'DOCUMENTS' when 'CONDITIONS' = any (v_firm) then 'CONDITIONS' else 'ELIGIBLE' end;
  return jsonb_build_object('result', v_result, 'day', p_day, 'rules', v_rules, 'missing', to_jsonb(v_missing));
end $$;

-- What the app knows about a customs file, in the words of the rules
create function cst.fn_rule_facts(f cst.customs_file) returns jsonb language sql stable set search_path to '' as $$
  select jsonb_strip_nulls(jsonb_build_object('side', g.customs_side, 'regime', o.operating_regime, 'activity', o.org_type, 'purpose', f.purpose, 'route', f.route, 'direction', coalesce(r.direction, case m.code::text when 'FIN' then 'IMPORT' when 'FOU' then 'EXPORT' end))) || jsonb_build_object(
    'lines', coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('item', l.item, 'hs', regexp_replace(l.hs, '\D', '', 'g'), 'origin', l.origin, 'approved', l.approved)) order by l.item, l.id) from (
        select d.id, d.item_code as item, nullif(d.hs_code, '') as hs, d.origin_country as origin, case when d.shipment_line_id is null then '[]' else cst.fn_line_approvals(d.shipment_line_id) end as approved from cst.declaration_line d join cst.declaration c on c.id = d.declaration_id where c.shipment_id = f.shipment_id and c.status <> 'CANCELLED'
        union all select x.id, cst.fn_line_item(x), nullif(i.hs_code, ''), i.default_origin_country, cst.fn_line_approvals(x.id) from ops.shipment_line x left join goods_services.goods_services i on i.organization_uid = core.tenant_org(f.tenant_id) and i.item_code = cst.fn_line_item(x)
          where x.shipment_id = f.shipment_id and not exists (select 1 from cst.declaration_line d join cst.declaration c on c.id = d.declaration_id where d.shipment_line_id = x.id and c.status <> 'CANCELLED')) l), '[]'),
    'papers', coalesce((select jsonb_agg(i.step order by i.step) from cst.customs_file_item i where i.file_id = f.id and i.status <> 'OPEN' and (i.valid_until is null or i.valid_until >= current_date)), '[]'))
  from public.shipments s join public.modules m on m.id = s.module_id join core.organizations o on o.organization_id = s.tenant_id left join core.operating_regime g on g.code = o.operating_regime left join cst.file_route r on r.code = f.route where s.id = f.shipment_id
$$;

-- Asks the rules for a file and keeps the answer; the same answer to the same facts is kept once
create function cst.fn_rule_keep(p_file uuid) returns jsonb language plpgsql set search_path to '' as $$
declare f cst.customs_file; v_facts jsonb; a jsonb; o cst.customs_rule_answer;
begin
  select * into f from cst.customs_file c where c.id = p_file;
  v_facts := cst.fn_rule_facts(f);
  a := cst.fn_rules_answer(f.tenant_id, v_facts, ops.fn_today());
  select * into o from cst.customs_rule_answer x where x.file_id = f.id order by x.id desc limit 1;
  if (o.on_day, o.result, o.facts, o.rules) is distinct from (ops.fn_today(), a ->> 'result', v_facts, a -> 'rules') then
    insert into cst.customs_rule_answer (tenant_id, file_id, on_day, result, facts, rules, missing) values (f.tenant_id, f.id, ops.fn_today(), a ->> 'result', v_facts, a -> 'rules', array(select jsonb_array_elements_text(a -> 'missing')));
  end if;
  return a;
end $$;

create function public.fn_rule_home(p_lang text default 'en') returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  return jsonb_build_object('may_write', ops.fn_may('DUTY', 'PREPARE'), 'may_approve', cst.fn_approves_rules(), 'may_share', ops.fn_super_decides(),
    'rules', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'no', c.rule_no, 'shared', c.tenant_id is null, 'versions', (select jsonb_agg(to_jsonb(v) - array['rule_id', 'tenant_id', 'written_by', 'reviewed_by', 'approved_by', 'retired_by', 'written_at', 'reviewed_at', 'approved_at', 'retired_at', 'jurisdiction'] || jsonb_build_object(
          'counts', cst.fn_rule_counts(v, v_t), 'mine', v.written_by = auth.uid(), 'written', v.written_at::date, 'writer', (select u.full_name from public.users u where u.id = v.written_by), 'approved', coalesce(v.approved_at, a.approved_at)::date,
          'approver', (select u.full_name from public.users u where u.id = coalesce(v.approved_by, a.approved_by)), 'own_approval', a.id is not null, 'review', cst.fn_rule_review(v, coalesce(v.approved_at, a.approved_at, v.written_at)),
          'source_ok', exists (select 1 from cst.reg_source s where s.code = v.source_code and cst.fn_source_confirmed(s.id))) order by v.version desc)
        from cst.customs_rule_version v left join cst.customs_rule_approval a on a.version_id = v.id and a.tenant_id = v_t and a.ended_at is null where v.rule_id = c.id)) order by c.rule_no, c.id)
      from cst.customs_rule c where c.tenant_id is null or c.tenant_id = v_t), '[]'),
    'sources', coalesce((select jsonb_agg(jsonb_build_object('code', s.code, 'regulation', s.regulation, 'article', s.article, 'status', cst.fn_source_status(s)) order by s.code) from cst.reg_source s where s.code is not null), '[]'),
    'authorities', (select jsonb_agg(jsonb_build_object('code', a.code, 'name', a.name) order by a.sort) from cst.permit_authority a where a.code <> 'OTHER'),
    'regimes', (select jsonb_agg(jsonb_build_object('code', g.code, 'name', coalesce(to_jsonb(g) ->> ('name_' || lower(left(p_lang, 2))), g.name_en)) order by g.sort) from core.operating_regime g where g.is_active), 'activities', (select jsonb_agg(jsonb_build_object('code', g.code, 'name', coalesce(to_jsonb(g) ->> ('name_' || lower(left(p_lang, 2))), g.name_en)) order by g.sort) from core.org_type g), 'routes', (select jsonb_agg(r.code order by r.sort) from cst.file_route r), 'steps', (select jsonb_agg(t.code order by t.sort) from cst.file_step t),
    'laws', coalesce((select jsonb_agg(jsonb_build_object('id', l.inst_id, 'title', l.title) order by l.inst_id) from (select distinct on (x.inst_id) x.inst_id, coalesce(x.title_en, x.title_ar) as title from public.aim_legal_registry x where concat_ws(' ', x.title_en, x.title_ar) ~* 'customs|جمرك|جمارك|import|export' order by x.inst_id, x.seq desc limit 500) l), '[]'));
end $$;

create function cst.fn_rule_list(p jsonb, p_key text) returns text[] language sql immutable set search_path to '' as $$
  select array_agg(distinct upper(btrim(x)) order by upper(btrim(x))) from jsonb_array_elements_text(case jsonb_typeof(p -> p_key) when 'array' then p -> p_key else '[]' end) x where btrim(x) <> ''
$$;

create function public.fn_rule_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid; c cst.customs_rule; v cst.customs_rule_version; o cst.customs_rule_version; v_shared boolean := coalesce((p ->> 'shared')::boolean, false); v_kind text;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  perform pg_advisory_xact_lock(hashtextextended('cst.customs_rule', 0));
  if nullif(p ->> 'rule', '') is not null then
    select * into c from cst.customs_rule x where x.id = (p ->> 'rule')::uuid and (x.tenant_id = v_t or x.tenant_id is null);
    if c.id is null then raise exception 'This rule was not found'; end if;
    v_shared := c.tenant_id is null;
    select * into o from cst.customs_rule_version x where x.rule_id = c.id order by x.version desc limit 1 for update;
  end if;
  if v_shared and not ops.fn_super_decides() then raise exception 'This rule is for every organization. Only the Super Admin changes it.' using errcode = '42501'; end if;
  v.name := nullif(btrim(p ->> 'name'), ''); v.direction := nullif(p ->> 'direction', ''); v.result := nullif(p ->> 'result', ''); v.condition := nullif(btrim(p ->> 'condition'), '');
  v.sides := cst.fn_rule_list(p, 'sides'); v.regimes := cst.fn_rule_list(p, 'regimes'); v.activities := cst.fn_rule_list(p, 'activities'); v.purposes := cst.fn_rule_list(p, 'purposes'); v.routes := cst.fn_rule_list(p, 'routes');
  v.hs_codes := cst.fn_rule_list(p, 'hs_codes'); v.origins := cst.fn_rule_list(p, 'origins'); v.documents := cst.fn_rule_list(p, 'documents');
  v.authority := nullif(p ->> 'authority', ''); v.guarantee := nullif(btrim(p ->> 'guarantee'), ''); v.calculation := nullif(btrim(p ->> 'calculation'), '');
  v.deadline_count := nullif(p ->> 'deadline_count', '')::smallint; v.deadline_unit := case when v.deadline_count is not null then coalesce(nullif(p ->> 'deadline_unit', ''), 'DAY') end; v.deadline_from := nullif(btrim(p ->> 'deadline_from'), '');
  v.source_code := nullif(p ->> 'source_code', ''); v.article := nullif(btrim(p ->> 'article'), ''); v.law_id := nullif(btrim(p ->> 'law_id'), ''); v.effective_from := nullif(p ->> 'effective_from', '')::date; v.effective_to := nullif(p ->> 'effective_to', '')::date;
  if v.name is null then raise exception 'Enter the name of the rule'; end if;
  if v.result is null then raise exception 'Choose what the rule answers'; end if;
  if v.source_code is null or not exists (select 1 from cst.reg_source s where s.code = v.source_code) then raise exception 'Choose the legal source of the rule'; end if;
  if v.effective_from is null then raise exception 'Enter the day from which the rule counts'; end if;
  if v.effective_to < v.effective_from then raise exception 'The last day is before the first day'; end if;
  if v.result = 'DOCUMENTS' and v.documents is null then raise exception 'Choose the papers that the rule asks for'; end if;
  if v.result = 'CONDITIONS' and v.condition is null then raise exception 'Enter the condition of the rule'; end if;
  if v.deadline_count <= 0 then raise exception 'Enter the period as a number above zero'; end if;
  if exists (select 1 from unnest(v.hs_codes) h where h !~ '^\d{2,12}$') then raise exception 'An HS code has 2 to 12 digits'; end if;
  if exists (select 1 from unnest(v.origins) x where not exists (select 1 from md.cnt n where n.cnt_code = x)) then raise exception 'Enter a country as its two letters, such as CN'; end if;
  if not coalesce(v.sides, '{}') <@ array['MAINLAND', 'FREE_ZONE', 'ECONOMIC_ZONE'] or exists (select 1 from unnest(v.regimes) x where not exists (select 1 from core.operating_regime g where g.code = x)) or exists (select 1 from unnest(v.activities) x where not exists (select 1 from core.org_type g where g.code = x))
    or exists (select 1 from unnest(v.purposes) x where x !~ '^(IP|EP)\d{2}$') or exists (select 1 from unnest(v.routes) x where not exists (select 1 from cst.file_route g where g.code = x)) or exists (select 1 from unnest(v.documents) x where not exists (select 1 from cst.file_step g where g.code = x))
    then raise exception 'Choose the scope of the rule from the lists'; end if;
  if exists (select 1 from cst.customs_rule_version x join cst.customs_rule y on y.id = x.rule_id where y.tenant_id is not distinct from (case when v_shared then null else v_t end) and y.id is distinct from c.id and x.status <> 'RETIRED' and lower(x.name) = lower(v.name)) then raise exception 'A rule with this name is there already'; end if;
  if c.id is null then
    v_kind := case when v_shared then 'EG-' else 'OWN-' end || case v.direction when 'IMPORT' then 'IMP' when 'EXPORT' then 'EXP' when 'TRANSIT' then 'TRN' when 'STORAGE' then 'STO' else 'ALL' end || '-';
    insert into cst.customs_rule (tenant_id, rule_no) select case when v_shared then null else v_t end, v_kind || lpad((coalesce(max(right(x.rule_no, 4)::int), 0) + 1)::text, 4, '0') from cst.customs_rule x where x.tenant_id is not distinct from (case when v_shared then null else v_t end) and x.rule_no like v_kind || '%' returning * into c;
  end if;
  -- what was approved stays as it was: a change is a new version
  if o.id is not null and o.status in ('DRAFT', 'REVIEWED') and not exists (select 1 from cst.customs_rule_approval a where a.version_id = o.id) then
    update cst.customs_rule_version x set name = v.name, direction = v.direction, sides = v.sides, regimes = v.regimes, activities = v.activities, purposes = v.purposes, routes = v.routes, hs_codes = v.hs_codes, origins = v.origins, result = v.result, condition = v.condition, documents = v.documents, authority = v.authority,
      guarantee = v.guarantee, calculation = v.calculation, deadline_count = v.deadline_count, deadline_unit = v.deadline_unit, deadline_from = v.deadline_from, source_code = v.source_code, article = v.article, law_id = v.law_id, effective_from = v.effective_from, effective_to = v.effective_to,
      status = 'DRAFT', written_by = auth.uid(), written_at = now(), reviewed_by = null, reviewed_at = null where x.id = o.id;
    return c.id;
  end if;
  insert into cst.customs_rule_version (rule_id, tenant_id, version, name, direction, sides, regimes, activities, purposes, routes, hs_codes, origins, result, condition, documents, authority, guarantee, calculation, deadline_count, deadline_unit, deadline_from, source_code, article, law_id, effective_from, effective_to)
    values (c.id, c.tenant_id, coalesce(o.version, 0) + 1, v.name, v.direction, v.sides, v.regimes, v.activities, v.purposes, v.routes, v.hs_codes, v.origins, v.result, v.condition, v.documents, v.authority, v.guarantee, v.calculation, v.deadline_count, v.deadline_unit, v.deadline_from, v.source_code, v.article, v.law_id, v.effective_from, v.effective_to);
  return c.id;
exception
  when check_violation or foreign_key_violation then raise exception 'Choose the scope of the rule from the lists';
end $$;

create function public.fn_rule_step(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_t uuid; v cst.customs_rule_version; v_do text := p ->> 'action'; v_note text := nullif(btrim(p ->> 'note'), ''); v_super boolean := ops.fn_super_decides(); v_shared boolean;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'PREPARE');
  select * into v from cst.customs_rule_version x where x.id = nullif(p ->> 'version', '')::uuid and (x.tenant_id = v_t or x.tenant_id is null) for update;
  if v.id is null then raise exception 'This rule was not found'; end if;
  v_shared := v.tenant_id is null;
  if v_do in ('APPROVED', 'RETIRED') and not cst.fn_approves_rules() then raise exception 'The Customs Manager, the Logistics Director or the Logistics Manager approves a customs rule' using errcode = '42501'; end if;
  if v_do in ('REVIEWED', 'DRAFT') and v_shared and not v_super then raise exception 'This rule is for every organization. Only the Super Admin changes it.' using errcode = '42501'; end if;
  if v_do = 'REVIEWED' then
    if v.status = 'REVIEWED' then return; end if;
    if v.status <> 'DRAFT' then raise exception 'Only a draft is reviewed'; end if;
    if v.written_by = auth.uid() and not v_super then raise exception 'Another person than the one who wrote the rule has to check it' using errcode = '42501'; end if;
    update cst.customs_rule_version set status = 'REVIEWED', reviewed_by = auth.uid(), reviewed_at = now() where id = v.id;
  elsif v_do = 'DRAFT' then
    if v.status <> 'REVIEWED' then raise exception 'Only a reviewed rule goes back to a draft'; end if;
    update cst.customs_rule_version set status = 'DRAFT', reviewed_by = null, reviewed_at = null where id = v.id;
  elsif v_do = 'APPROVED' then
    if cst.fn_rule_counts(v, v_t) and (v.status = 'APPROVED' or not v_super) then return; end if;
    if v.status not in ('DRAFT', 'REVIEWED') then raise exception 'This version has ended. Write a new one.'; end if;
    -- only the Super Admin approves a rule that the same person wrote
    if v.written_by = auth.uid() and not v_super then raise exception 'Another person than the one who wrote the rule has to approve it' using errcode = '42501'; end if;
    if v_shared and not v_super then insert into cst.customs_rule_approval (tenant_id, version_id) values (v_t, v.id);
    else update cst.customs_rule_version set status = 'APPROVED', approved_by = auth.uid(), approved_at = now() where id = v.id; end if;
  elsif v_do = 'RETIRED' then
    if v_note is null then raise exception 'Enter the reason'; end if;
    if v_shared and not v_super then
      update cst.customs_rule_approval a set ended_at = now(), ended_by = auth.uid(), ended_why = left(v_note, 1000) where a.version_id = v.id and a.tenant_id = v_t and a.ended_at is null;
      if not found then raise exception 'Only the Super Admin ends a rule for every organization' using errcode = '42501'; end if;
    elsif v.status <> 'RETIRED' then update cst.customs_rule_version set status = 'RETIRED', retired_by = auth.uid(), retired_at = now(), retired_why = left(v_note, 1000) where id = v.id; end if;
  else raise exception 'Unknown step'; end if;
end $$;

-- what the rules say about a file now, and what they answered before
create function public.fn_rule_answers(p_file uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid; f cst.customs_file; v_facts jsonb;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  select * into f from cst.customs_file c where c.id = p_file and c.tenant_id = v_t;
  if f.id is null then raise exception 'This customs file was not found'; end if;
  v_facts := cst.fn_rule_facts(f);
  return cst.fn_rules_answer(v_t, v_facts, ops.fn_today()) || jsonb_build_object('facts', v_facts, 'before', coalesce((select jsonb_agg(jsonb_build_object('id', q.id, 'on', q.on_day, 'result', q.result, 'by', (select u.full_name from public.users u where u.id = q.asked_by),
      'rules', (select coalesce(jsonb_agg((e ->> 'no') || ' / ' || (e ->> 'version')), '[]') from jsonb_array_elements(q.rules) e)) order by q.id desc) from (select * from cst.customs_rule_answer x where x.file_id = f.id order by x.id desc limit 20) q), '[]'));
end $$;
create function public.fn_rule_ask(p_file uuid) returns text language plpgsql security definer set search_path to '' as $$
declare f cst.customs_file;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p_file::text, 'PREPARE');
  return cst.fn_rule_keep(f.id) ->> 'result';
end $$;

-- the answer is kept when a file is made ready, and what an approved rule prohibits does not go to customs
select pg_temp.change('public.fn_file_step(jsonb)', $a$    update cst.customs_file set ready_at = now(), ready_by = auth.uid()$a$, $a$    if cst.fn_rule_keep(f.id) ->> 'result' = 'PROHIBITED' then raise exception 'An approved customs rule prohibits this. Read WHAT THE RULES SAY on this file.'; end if;
    update cst.customs_file set ready_at = now(), ready_by = auth.uid()$a$);

-- The start list: what the routes and the checklist of the app already say, as drafts. Nobody has approved one yet, so none of them answers "eligible".
do $do$
declare r record; v_id uuid;
begin
  for r in select * from (values
    ('EG-IMP-0001', 'Temporary admission of production inputs', 'IMPORT', null::text[], array['IP02', 'IP10'], array['IM03'], 'CONDITIONS', 'The materials are used in production and the products are exported.', null::text[], 'Against a guarantee for the duty and taxes', 18, 'MONTH', 'The release', 'EG-TEMP-ADMISSION'),
    ('EG-IMP-0002', 'ACID number for imports from abroad', 'IMPORT', null, null, array['IM01', 'IM02', 'IM03', 'IM04', 'IM05', 'IM08', 'IM09', 'IM11', 'IM13'], 'DOCUMENTS', null, array['ACID'], null, 6, 'MONTH', 'The day of the ACID number', 'EG-ACI'),
    ('EG-IMP-0003', 'Temporary release with re-export', 'IMPORT', null, null, array['IM04'], 'CONDITIONS', 'The goods can be recognized and leave the country again.', null, 'A cash or bank guarantee', 1, 'YEAR', 'The release', 'EG-TEMP-RELEASE'),
    ('EG-IMP-0004', 'Drawback is declared at the import', 'IMPORT', null, null, array['IM05'], 'CONDITIONS', 'Duty and taxes are paid at the import, and the product is exported.', null, null, 18, 'MONTH', 'The release', 'EG-DRAWBACK'),
    ('EG-IMP-0005', 'Permit of the free zone before the declaration', 'IMPORT', array['FREE_ZONE'], null, array['IM09', 'IM15'], 'DOCUMENTS', null, array['ZONE'], null, null, null, null, 'EG-FREE-ZONE'),
    ('EG-IMP-0006', 'Permit of the economic zone before the declaration', 'IMPORT', array['ECONOMIC_ZONE'], null, array['IM11', 'IM16'], 'DOCUMENTS', null, array['ZONE'], null, null, null, null, 'EG-ECONOMIC-ZONE'),
    ('EG-EXP-0001', 'UCRD for exports from Egypt', 'EXPORT', null, null, null, 'DOCUMENTS', null, array['UCRD'], null, null, null, null, 'EG-EXPORT-SYSTEM'),
    ('EG-EXP-0002', 'Export of goods made under temporary admission', 'EXPORT', null, null, array['EX07'], 'CONDITIONS', 'The export names the imports its material came from.', array['ICA_LETTER'], null, null, null, null, 'EG-TEMP-ADMISSION')
  ) q (no, name, direction, sides, purposes, routes, result, condition, documents, guarantee, n, unit, since, source) loop
    insert into cst.customs_rule (rule_no) values (r.no) returning id into v_id;
    insert into cst.customs_rule_version (rule_id, version, name, direction, sides, purposes, routes, result, condition, documents, guarantee, deadline_count, deadline_unit, deadline_from, source_code, effective_from)
      values (v_id, 1, r.name, r.direction, r.sides, r.purposes, r.routes, r.result, r.condition, r.documents, r.guarantee, r.n, r.unit, r.since, r.source, '2027-01-01');
  end loop;
end $do$;

do $do$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p where p.pronamespace = 'cst'::regnamespace and p.proname in ('trg_rule_kept', 'fn_approves_rules', 'fn_rule_counts', 'fn_rule_review', 'fn_rule_scope', 'fn_rule_hs', 'fn_rule_line', 'fn_line_approvals', 'fn_rules_answer', 'fn_rule_facts', 'fn_rule_keep', 'fn_rule_list') loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $do$;
revoke all on function public.fn_rule_home(text), public.fn_rule_save(jsonb), public.fn_rule_step(jsonb), public.fn_rule_answers(uuid), public.fn_rule_ask(uuid) from public, anon;
grant execute on function public.fn_rule_home(text), public.fn_rule_save(jsonb), public.fn_rule_step(jsonb), public.fn_rule_answers(uuid), public.fn_rule_ask(uuid) to authenticated;

select public.fn_app_change_note('Customs rules', 'The tab CUSTOMS RULES on the page CUSTOMS FILES keeps every customs rule as data: for which companies, goods and routes it counts, what it answers, its legal source and its days. The Customs Manager, the Logistics Director or the Logistics Manager approves a rule that another person wrote; the Super Admin alone may approve an own rule. An approved rule is never changed: a change is a new version.');
select public.fn_app_change_note('Customs files', 'Each customs file shows WHAT THE RULES SAY with one of 8 answers. A rule that nobody approved, or whose legal source is not confirmed, answers "Manual legal review required". Every answer is kept with its day, its facts and the versions of the rules, and a file that an approved rule prohibits cannot be made ready.');
