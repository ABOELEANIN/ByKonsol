set local lock_timeout = '3s';
-- The customs profile of an organization and the customs options of a shipment (docs/adr/0093). What the company is stands in
-- core.company_profile and core.organizations; here stands what customs and the authorities allow it.

create table cst.trade_programme (code text primary key check (code ~ '^[A-Z]{2,10}$'), sort smallint not null, name text not null);
comment on table cst.trade_programme is '[Trade programmes|Customs|code|name] The agreements and programmes under which a company may export or import at a lower duty.';
insert into cst.trade_programme (code, sort, name) values
  ('QIZ', 1, 'Qualifying Industrial Zones'), ('EU', 2, 'EU-Egypt Association Agreement'), ('EFTA', 3, 'EFTA-Egypt Free Trade Agreement'), ('UK', 4, 'UK-Egypt Association Agreement'), ('TURKEY', 5, 'Egypt-Turkey Free Trade Agreement'),
  ('COMESA', 6, 'Common Market for Eastern and Southern Africa'), ('GAFTA', 7, 'Greater Arab Free Trade Area'), ('AGADIR', 8, 'Agadir Agreement'), ('MERCOSUR', 9, 'Egypt-MERCOSUR Free Trade Agreement'), ('AFCFTA', 10, 'African Continental Free Trade Area');
alter table cst.trade_programme enable row level security;
revoke all on cst.trade_programme from public, anon, authenticated;
grant select on cst.trade_programme to authenticated;
create policy read_all on cst.trade_programme for select to authenticated using (true);
select audit.fn_attach('cst.trade_programme');

create table cst.customs_authorization (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('PROCEDURE', 'PROGRAMME', 'REGISTRATION')),
  code text not null,
  number text check (length(btrim(number)) between 1 and 100),
  valid_from date, valid_until date check (valid_until >= valid_from),
  document_ref text check (length(btrim(document_ref)) between 1 and 200),
  note text check (length(btrim(note)) between 1 and 1000),
  created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  ended_at timestamptz, ended_by uuid, ended_why text check (length(btrim(ended_why)) between 1 and 1000),
  check ((ended_at is null) = (ended_why is null)),
  check (kind <> 'REGISTRATION' or number is not null)
);
comment on table cst.customs_authorization is '[Customs authorizations|Customs|id|kind,code,number,valid_until] The customs procedures an organization is authorized for, its trade programmes, and its registrations with the authorities.';
create unique index customs_authorization_once on cst.customs_authorization (tenant_id, kind, code, (case when kind = 'REGISTRATION' then number else '' end)) where ended_at is null;
alter table cst.customs_authorization enable row level security;
revoke all on cst.customs_authorization from public, anon, authenticated;
grant select on cst.customs_authorization to authenticated;
create policy tenant_read on cst.customs_authorization for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()));
create policy "managers: read" on cst.customs_authorization as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on cst.customs_authorization as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));
select audit.fn_attach('cst.customs_authorization');

-- a credit facility of a bank, with its limit, stands beside the guarantees and deposits
alter table cst.guarantee drop constraint guarantee_kind_check, add constraint guarantee_kind_check check (kind in ('BANK', 'LETTER', 'INSURANCE', 'CASH', 'CORPORATE', 'CREDIT', 'OTHER'));

-- what Logistics asks for at STEP 3; Customs confirms or changes it on the customs file
alter table cst.shipment_customs add column asked_regime text references cst.regime (word), add column asked_reason text check (length(btrim(asked_reason)) between 1 and 1000), add column asked_by uuid, add column asked_at timestamptz;
create index shipment_customs_asked_idx on cst.shipment_customs (asked_regime) where asked_regime is not null;

create function pg_temp.change(p_fn regprocedure, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if (length(v) - length(replace(v, p_old, ''))) / length(p_old) <> 1 then raise exception '% does not hold this text once: %', p_fn, left(p_old, 80); end if;
  execute replace(v, p_old, p_new);
end $$;

-- ---------- the profile ----------
create function public.fn_customs_profile(p_lang text default 'en') returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('SHIPMENTS|DUTY', 'SEE'); v_name text := 'name_' || lower(left(p_lang, 2));
begin
  return (select jsonb_build_object('may', ops.fn_may('DUTY', 'PREPARE'), 'structure', coalesce((select jsonb_build_object('code', x.code, 'name', coalesce(to_jsonb(x) ->> v_name, x.name_en)) from core.legal_structure x where x.code = c.legal_structure), jsonb_build_object('code', c.legal_structure_other)),
      'business', (select jsonb_build_object('code', x.code, 'name', coalesce(to_jsonb(x) ->> v_name, x.name_en)) from core.org_type x where x.code = o.org_type), 'regime', jsonb_build_object('code', g.code, 'name', coalesce(to_jsonb(g) ->> v_name, g.name_en)), 'side', g.customs_side, 'zone', o.zone_name,
      'imports', coalesce((select jsonb_agg(jsonb_build_object('code', t.code, 'name', coalesce(to_jsonb(t) ->> v_name, t.name_en)) order by t.sort) from core.trade_capacity t where t.code = any (c.trade_capacities) and t.way in ('IN', 'BOTH')), '[]'),
      'exports', coalesce((select jsonb_agg(jsonb_build_object('code', t.code, 'name', coalesce(to_jsonb(t) ->> v_name, t.name_en)) order by t.sort) from core.trade_capacity t where t.code = any (c.trade_capacities) and t.way in ('OUT', 'BOTH')), '[]'),
      'securities', coalesce((select jsonb_agg(jsonb_build_object('kind', w.kind, 'n', w.n, 'currency', w.currency, 'amount', w.amount) order by w.kind, w.currency) from (select x.kind, x.currency, count(*) as n, sum(x.amount) as amount from cst.guarantee x
          where x.tenant_id = v_t and x.ended_on is null and (x.expires_on is null or x.expires_on >= public.fn_today()) group by 1, 2) w), '[]'),
      'authorities', (select jsonb_agg(jsonb_build_object('value', a.code, 'label', a.code || ' · ' || a.name) order by a.sort) from cst.permit_authority a),
      'programmes', (select jsonb_agg(jsonb_build_object('value', a.code, 'label', a.code || ' · ' || a.name) order by a.sort) from cst.trade_programme a),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'code', a.code, 'number', a.number, 'valid_from', a.valid_from, 'valid_until', a.valid_until, 'document_ref', a.document_ref, 'note', a.note,
          'state', case when a.ended_at is not null then 'ENDED' when a.valid_until < public.fn_today() then 'EXPIRED' when a.valid_from > public.fn_today() then 'LATER' else 'VALID' end, 'ended_why', a.ended_why, 'ended_on', a.ended_at::date)
          order by a.ended_at is not null, a.kind, a.code, a.created_at) from cst.customs_authorization a where a.tenant_id = v_t), '[]'),
      -- registers and licences that are kept in another place
      'elsewhere', coalesce((select jsonb_agg(jsonb_build_object('kind', q.kind, 'number', q.number, 'until', q.until) order by q.n, q.number) from (select 1 as n, 'IMPORTERS' as kind, c.importers_no as number, c.importers_until as until where c.importers_no is not null
          union all select 2, 'EXPORTERS', c.exporters_no, c.exporters_until where c.exporters_no is not null
          union all select 3, 'ZONE', concat_ws(' · ', l.licence_no, l.zone_name), l.valid_to from cst.zone_licence l where l.tenant_id = v_t and coalesce(l.valid_to, 'infinity') >= public.fn_today()
          union all select 4, 'IDA', l.licence_no, l.valid_to from cst.ida_licence l where l.tenant_id = v_t and l.status = 'ACTIVE') q), '[]'),
      -- the regimes no row of the profile has to allow
      'always', to_jsonb(cst.fn_regimes_always(g.customs_side)))
    from core.organizations o left join core.company_profile c on c.organization_id = o.organization_id left join core.operating_regime g on g.code = o.operating_regime where o.organization_id = v_t);
end $$;
create function cst.fn_regimes_always(p_side text) returns text[] language sql immutable set search_path to '' as $$
  select case p_side when 'FREE_ZONE' then array['FZN', 'EXF'] when 'ECONOMIC_ZONE' then array['EZN', 'EXF'] else array['FNL', 'EXF'] end
$$;

create function public.fn_customs_profile_save(p jsonb) returns uuid language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('DUTY', 'PREPARE'); a cst.customs_authorization; v_why text := nullif(btrim(p ->> 'note'), '');
begin
  if nullif(p ->> 'id', '') is not null then
    select * into a from cst.customs_authorization x where x.id = (p ->> 'id')::uuid and x.tenant_id = v_t for update;
    if a.id is null then raise exception 'This line of the customs profile was not found'; end if;
  end if;
  if p ->> 'action' = 'END' then
    if a.id is null then raise exception 'This line of the customs profile was not found'; end if;
    if a.ended_at is not null then return a.id; end if;
    if v_why is null then raise exception 'Enter the reason'; end if;
    update cst.customs_authorization x set ended_at = now(), ended_by = auth.uid(), ended_why = left(v_why, 1000), updated_at = now() where x.id = a.id;
    return a.id;
  elsif p ->> 'action' is distinct from 'SAVE' then raise exception 'Unknown step'; end if;
  if a.ended_at is not null then raise exception 'This line has ended and stays as it is. Enter a new one'; end if;
  a.kind := coalesce(a.kind, p ->> 'kind'); a.code := coalesce(a.code, p ->> 'code');
  if not coalesce(case a.kind when 'PROCEDURE' then exists (select 1 from cst.regime r where r.code = a.code) when 'PROGRAMME' then exists (select 1 from cst.trade_programme r where r.code = a.code)
      when 'REGISTRATION' then exists (select 1 from cst.permit_authority r where r.code = a.code) end, false) then raise exception 'Choose what this line is about from the list'; end if;
  a.number := left(nullif(btrim(p ->> 'number'), ''), 100); a.valid_from := nullif(p ->> 'valid_from', '')::date; a.valid_until := nullif(p ->> 'valid_until', '')::date;
  if a.kind = 'REGISTRATION' and a.number is null then raise exception 'Enter the number of the registration'; end if;
  if a.valid_until < a.valid_from then raise exception 'The last day is before the first day'; end if;
  if exists (select 1 from cst.customs_authorization x where x.tenant_id = v_t and x.ended_at is null and x.id is distinct from a.id and x.kind = a.kind and x.code = a.code and (a.kind <> 'REGISTRATION' or x.number = a.number)) then
    raise exception 'This is in the customs profile already: %', a.code; end if;
  if a.id is null then insert into cst.customs_authorization (tenant_id, kind, code, number, valid_from, valid_until, document_ref, note) values (v_t, a.kind, a.code, a.number, a.valid_from, a.valid_until, left(nullif(btrim(p ->> 'document_ref'), ''), 200), left(v_why, 1000)) returning id into a.id;
  else update cst.customs_authorization x set number = a.number, valid_from = a.valid_from, valid_until = a.valid_until, document_ref = left(nullif(btrim(p ->> 'document_ref'), ''), 200), note = left(v_why, 1000), updated_at = now() where x.id = a.id; end if;
  return a.id;
end $$;

-- ---------- the options of a shipment ----------
-- FITS, APPROVAL (possible, but something outside the profile has to be settled first) or OUT, with the reasons. An approved customs rule counts through the routes of the regime
create function cst.fn_customs_options(p_shipment uuid) returns table (regime text, code text, state text, why text[], sort smallint) language sql stable security definer set search_path to '' as $$
  select r.word, r.code, case when w.out <> '{}' then 'OUT' when w.ask <> '{}' then 'APPROVAL' else 'FITS' end, w.out || w.ask, r.sort
  from public.shipments s join public.modules m on m.id = s.module_id join core.organizations o on o.organization_id = s.tenant_id left join core.operating_regime g on g.code = o.operating_regime
    join cst.regime r on case m.code::text when 'FIN' then 'IMPORT' when 'FOU' then 'EXPORT' end = any (r.ways)
    left join lateral (select f from cst.customs_file f where f.shipment_id = s.id order by f.part_no limit 1) f on true
    left join lateral (select bool_or(a.valid_until is null or a.valid_until >= public.fn_today()) as valid from cst.customs_authorization a where a.tenant_id = s.tenant_id and a.kind = 'PROCEDURE' and a.code = r.code and a.ended_at is null) a on true
    left join lateral (select min(case x.answer when 'PROHIBITED' then 2 when 'RESTRICTED' then 1 when 'APPROVAL' then 1 else 0 end) as law from (select cst.fn_rules_answer(s.tenant_id, cst.fn_rule_facts(f.f) || jsonb_build_object('route', q.code, 'direction', q.direction), public.fn_today()) ->> 'result' as answer
        from cst.file_route q where (f.f).id is not null and q.regime = r.word and q.direction = case m.code::text when 'FIN' then 'IMPORT' else 'EXPORT' end) x) l on true
    cross join lateral (select array_remove(array[
          case when r.code = 'FZN' and g.customs_side is distinct from 'FREE_ZONE' or r.code = 'EZN' and g.customs_side is distinct from 'ECONOMIC_ZONE' then 'SIDE' end,
          case when r.code in ('TAD', 'DRW', 'TMP') and not public.fn_module_on(s.tenant_id, r.code) then 'MODULE' end,
          case when l.law = 2 then 'LAW' end], null) as out,
        array_remove(array[
          case when r.code = any (cst.fn_regimes_always(g.customs_side)) then null when a.valid is null then 'PROFILE' when not a.valid then 'EXPIRED' end,
          case when r.code = 'TAD' and s.trade_capacity <> 'IPD' or r.code = 'DRW' and s.trade_capacity in ('IOU', 'ISV') then 'CAPACITY' end,
          case when r.code in ('RIM', 'REX') and not exists (select 1 from cst.customs_file e where e.shipment_id = s.id and e.earlier) then 'EARLIER' end,
          case when l.law = 1 then 'RULE' end], null) as ask) w
  where s.id = p_shipment
$$;
-- one of them is proposed: the regime of the route, of the class of the goods, temporary admission for production, else what the side of the company always may
create function cst.fn_option_proposed(p_shipment uuid) returns text language sql stable security definer set search_path to '' as $$
  select x.regime from cst.fn_customs_options(p_shipment) x join public.shipments s on s.id = p_shipment join core.organizations o on o.organization_id = s.tenant_id left join core.operating_regime g on g.code = o.operating_regime
    left join lateral (select case when count(distinct d.regime) = 1 then min(d.regime) end as word from cst.fn_division(p_shipment) d where d.basis in ('CLASS', 'ROUTE')) d on true
  where x.state <> 'OUT' and (x.regime = d.word or x.state = 'FITS' and (x.code = 'TAD' and s.trade_capacity = 'IPD' or x.code = any (cst.fn_regimes_always(g.customs_side))))
  order by (x.regime = d.word) is true desc, x.code = 'TAD' desc, x.sort limit 1
$$;
-- registrations that have ended, and authorities that an approved rule names for this shipment without a registration: a warning, never a stop
create function cst.fn_registers_short(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  with a as (select x.code, max(x.valid_until) as until, bool_or(x.valid_until is null or x.valid_until >= public.fn_today()) as valid from cst.customs_authorization x join public.shipments s on s.id = p_shipment and s.tenant_id = x.tenant_id where x.kind = 'REGISTRATION' and x.ended_at is null group by 1),
    n as (select distinct q ->> 'authority' as code from public.shipments s join lateral (select f from cst.customs_file f where f.shipment_id = s.id order by f.part_no limit 1) f on true cross join lateral jsonb_array_elements(cst.fn_rules_answer(s.tenant_id, cst.fn_rule_facts(f.f), public.fn_today()) -> 'rules') q
      where s.id = p_shipment and (q ->> 'counts')::boolean and q ->> 'now' <> 'ELIGIBLE' and q ->> 'authority' is not null)
  select coalesce(jsonb_agg(jsonb_build_object('code', w.code, 'until', w.until) order by w.code), '[]') from (select a.code, a.until from a where not a.valid union all select n.code, null from n where n.code <> 'OTHER' and not exists (select 1 from a where a.code = n.code)) w
$$;
create function public.fn_customs_options(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare v_t uuid := public.current_tenant_id(); v jsonb;
begin
  -- a company without Customs, and a shipment that customs does not clear, have no options
  if v_t is null or not ops.fn_may('SHIPMENTS|DUTY', 'SEE') or not public.fn_module_on(v_t, 'CST') or public.fn_my_module_off('CST') then return null; end if;
  select jsonb_build_object('may', ops.fn_may('SHIPMENTS|DUTY', 'PREPARE') and s.status::text not in ('COMPLETED', 'CANCELLED') and not exists (select 1 from cst.fn_ship_declarations(s.id)), 'proposed', cst.fn_option_proposed(s.id),
      'asked', case when h.asked_regime is not null then jsonb_build_object('regime', h.asked_regime, 'why', h.asked_reason, 'on', h.asked_at::date, 'by', (select u.full_name from public.users u where u.id = h.asked_by)) end,
      'registers', cst.fn_registers_short(s.id), 'options', (select jsonb_agg(jsonb_build_object('regime', x.regime, 'state', x.state, 'why', x.why) order by x.sort) from cst.fn_customs_options(s.id) x)) into v
    from public.shipments s join public.modules m on m.id = s.module_id left join cst.shipment_customs h on h.shipment_id = s.id where s.id = p_shipment and s.tenant_id = v_t and not s.is_request and m.code::text in ('FIN', 'FOU');
  return v;
end $$;
create function public.fn_customs_option_ask(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare v_t uuid := cst.fn_work_tenant('SHIPMENTS|DUTY', 'PREPARE'); v_ship uuid := nullif(p ->> 'shipment', '')::uuid; v_word text := nullif(p ->> 'regime', ''); v_why text := left(nullif(btrim(p ->> 'reason'), ''), 1000); v_state text;
begin
  perform 1 from public.shipments s where s.id = v_ship and s.tenant_id = v_t and not s.is_request for update;
  if not found then raise exception 'Shipment not found'; end if;
  if exists (select 1 from cst.fn_ship_declarations(v_ship)) then raise exception 'This shipment has a declaration already. Customs changes the regime there'; end if;
  if v_word is not null then
    select x.state into v_state from cst.fn_customs_options(v_ship) x where x.regime = v_word;
    if v_state is null or v_state = 'OUT' then raise exception 'This customs regime is not possible for this shipment'; end if;
    if v_state = 'APPROVAL' and v_why is null then raise exception 'Enter the reason'; end if;
  end if;
  if not exists (select 1 from cst.shipment_customs h where h.shipment_id = v_ship) then perform cst.fn_file_open(v_ship); end if;
  update cst.shipment_customs h set asked_regime = v_word, asked_reason = case when v_word is not null then v_why end, asked_by = case when v_word is not null then auth.uid() end, asked_at = case when v_word is not null then now() end
    where h.shipment_id = v_ship and (h.asked_regime, h.asked_reason) is distinct from (v_word, case when v_word is not null then v_why end);
end $$;

-- the goods that are left follow what Logistics asked for, until the route of the file says it
select pg_temp.change('cst.fn_division(uuid)', $a$coalesce(k.regime, p.regime, case$a$, $a$coalesce(k.regime, p.regime, (select h.asked_regime from cst.shipment_customs h where h.shipment_id = s.id), case$a$);
select pg_temp.change('cst.fn_division(uuid)', $a$then 'ROUTE' else 'PLAIN' end$a$, $a$then 'ROUTE' when exists (select 1 from cst.shipment_customs h where h.shipment_id = s.id and h.asked_regime is not null) then 'ASKED' else 'PLAIN' end$a$);
select pg_temp.change('cst.fn_whole_file(uuid)', $a$'parts', (select$a$, $a$'asked', case when h.asked_regime is not null then jsonb_build_object('regime', h.asked_regime, 'why', h.asked_reason, 'on', h.asked_at::date, 'by', (select u.full_name from public.users u where u.id = h.asked_by)) end, 'parts', (select$a$);
-- the last day of a line of the profile is told like that of a permit
select pg_temp.change('cst.fn_paper_days(uuid)', $a$union all select 'IDA_LICENCE',$a$, $a$union all select 'AUTHORIZATION', concat_ws(' · ', a.code, a.number), a.valid_until from cst.customs_authorization a where a.tenant_id = p_tenant and a.ended_at is null and a.valid_until is not null and public.fn_module_on(p_tenant, 'CST')
  union all select 'IDA_LICENCE',$a$);

revoke all on function public.fn_customs_profile(text), public.fn_customs_profile_save(jsonb), public.fn_customs_options(uuid), public.fn_customs_option_ask(jsonb), cst.fn_regimes_always(text), cst.fn_customs_options(uuid), cst.fn_option_proposed(uuid), cst.fn_registers_short(uuid) from public, anon;
revoke all on function cst.fn_regimes_always(text), cst.fn_customs_options(uuid), cst.fn_option_proposed(uuid), cst.fn_registers_short(uuid) from authenticated;
grant execute on function public.fn_customs_profile(text), public.fn_customs_profile_save(jsonb), public.fn_customs_options(uuid), public.fn_customs_option_ask(jsonb) to authenticated;
select pg_temp.change('cst.fn_last_days_tell'::regproc::regprocedure, $a$when 'CONTRACT' then 'Contract ends'$a$, $a$when 'CONTRACT' then 'Contract ends' when 'AUTHORIZATION' then 'Customs authorization ends'$a$);
select ops.fn_text_fields_add('{"cst.customs_authorization|tenant_id|ended_why,note",cst.shipment_customs|tenant_id|asked_reason}');
select public.fn_app_change_note('Customs files', 'CUSTOMS FILES has the tab CUSTOMS PROFILE: the ten levels of the company, the customs procedures it is authorized for, its trade programmes and its registrations with the authorities, with number, paper and last day. OPEN STEPS reminds before the last day.');
select public.fn_app_change_note('Shipments', 'The page of a FIN or FOU has the card CUSTOMS OPTIONS: which customs regimes fit the company, the capacity and the customs rules, and why another does not. The app proposes one, Logistics asks for one, and Customs confirms or changes it on the customs file.');
