-- Compliance Tests (V7.2, section 40A): an isolated world of made-up organizations, and the machine that runs one test at a time.
-- NEVER on the live database: it is no migration, `npm run db:sql` refuses it there, and qa.guard() stops every run on it.
-- One test = one transaction part that is always taken back: only its result stays (ops.compliance_result). Nothing is sent anywhere.
drop schema if exists qa cascade;
create schema qa;
revoke all on schema qa from public;
comment on schema qa is 'Compliance Tests: made-up data and the tests themselves. Only on throw-away and test databases, never on the live one';

create function qa.guard() returns void language plpgsql as $$
begin
  if exists (select 1 from public.workflow_settings s where to_jsonb(s) ->> 'app_url' ~* '^https?://(mylogistics\.)?bykonsol\.app') then
    raise exception 'Compliance Tests never run on the live database';
  end if;
end $$;

-- ---------- names of the made-up records of one test
create table qa.id (k text primary key, id uuid not null);
create function qa.id(k text) returns uuid language sql stable security definer set search_path = '' as $$ select i.id from qa.id i where i.k = $1 $$;
create function qa.keep(k text, v uuid) returns uuid language sql security definer set search_path = '' as $$ insert into qa.id values (k, v) on conflict on constraint id_pkey do update set id = excluded.id returning id $$;
create function qa.org(k text) returns text language sql stable security definer set search_path = '' as $$ select o.org_uid::text from core.organizations o where o.organization_id = qa.id(k) $$;

-- ---------- what a test writes down: one row for each step
create table qa.step (n integer generated always as identity primary key, actor text, action text not null, channel text not null default 'database function', expected jsonb not null, actual jsonb not null, ok boolean not null, records jsonb);
create function qa.now_is() returns text language sql stable as $$ select coalesce(nullif(current_setting('qa.actor', true), ''), 'system') $$;
create function qa.see(p_action text, p_expected jsonb, p_actual jsonb, p_records jsonb default null, p_channel text default 'database function') returns void language sql security definer set search_path = '' as $$
  insert into qa.step (actor, action, channel, expected, actual, ok, records) values (qa.now_is(), p_action, p_channel, p_expected, coalesce(p_actual, '{}'),
    -- numbers are compared as numbers, field by field; a missing field is a difference
    not exists (select 1 from jsonb_each(p_expected) e where case when jsonb_typeof(e.value) = 'number' and jsonb_typeof(p_actual -> e.key) = 'number' then (e.value #>> '{}')::numeric <> (p_actual ->> e.key)::numeric else (p_actual -> e.key) is distinct from e.value end), p_records) $$;

-- ---------- people
create function qa.act(k text) returns void language plpgsql set search_path = '' as $$
begin
  perform set_config('qa.actor', k, false);
  perform set_config('byk.ctx', '', false);
  perform set_config('request.jwt.claims', json_build_object('sub', qa.id(k), 'role', 'authenticated', 'aal', 'aal2')::text, false);
  perform set_config('request.jwt.claim.sub', qa.id(k)::text, false);
end $$;
/** Runs one statement as this person, with the rights of the app and no more, and forces what is checked at the end. */
create function qa.run_as(k text, p_sql text) returns text language plpgsql set search_path = '' as $$
declare r text;
begin
  perform qa.act(k);
  set local role authenticated;
  execute p_sql into r;
  set constraints all immediate;
  set constraints all deferred;
  reset role;
  return r;
exception when others then
  reset role;
  raise;
end $$;
/** The same for a preparation: it has to work, and says which one did not. */
create function qa.do(k text, p_sql text) returns text language plpgsql set search_path = '' as $$
begin
  return qa.run_as(k, p_sql);
exception when others then raise exception 'Preparation as % failed: % (%)', k, sqlerrm, left(p_sql, 300) using errcode = 'QA000';
end $$;
create function qa.rpc(fn text, variadic p text[]) returns text language sql immutable set search_path = '' as $$ select format('select public.%I(%s)', fn, (select string_agg(case when x is null then 'null' else quote_literal(x) end, ', ') from unnest(p) x)) $$;
create function qa.call(k text, fn text, p jsonb) returns text language sql set search_path = '' as $$ select qa.do(k, qa.rpc(fn, p::text)) $$;

-- rows of the database that must not change when something is refused
create function qa.counts() returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('declarations', (select count(*) from cst.declaration), 'declaration_lines', (select count(*) from cst.declaration_line), 'shipment_lines', (select count(*) from ops.shipment_line),
    'shipment_qty', (select coalesce(sum(quantity), 0) from ops.shipment_line), 'taxes', (select count(*) from cst.declaration_tax), 'messages', (select count(*) from public.agent_email_outbox) + (select count(*) from public.wa_messages),
    'mails', (select count(*) from public.email_messages), 'adjustments', (select count(*) from cst.cost_adjustment)) $$;
/** A statement that has to be refused for the reason that is meant (p_reason) and leaves nothing behind. Another error is no proof. */
create function qa.refuse(k text, p_action text, p_sql text, p_reason text, p_channel text default 'database function') returns void language plpgsql set search_path = '' as $$
declare v_was jsonb := qa.counts(); v_said text; v_state text; v_kept jsonb;
begin
  perform qa.act(k);
  begin
    perform qa.run_as(k, p_sql);
    v_kept := qa.counts();
    raise exception 'saved' using errcode = 'QA001';
  exception when sqlstate 'QA001' then null;
    when others then get stacked diagnostics v_said = message_text, v_state = returned_sqlstate;
  end;
  perform qa.see(p_action, jsonb_build_object('decision', 'REJECT', 'reason_is_meant', true, 'nothing_saved', true),
    jsonb_build_object('decision', case when v_kept is null then 'REJECT' else 'ACCEPT' end, 'reason_is_meant', case when v_kept is null then v_said ~* p_reason end, 'nothing_saved', qa.counts() = v_was and v_kept is null, 'message', v_said, 'code', v_state), null, p_channel);
end $$;
/** A statement that has to work; what it saved is read back with p_read (one JSON object) and compared. */
create function qa.accept(k text, p_action text, p_sql text, p_read text default null, p_expected jsonb default '{}', p_channel text default 'database function') returns void language plpgsql set search_path = '' as $$
declare v_said text; v_got jsonb := '{}';
begin
  begin
    perform qa.run_as(k, p_sql);
    if p_read is not null then execute p_read into v_got; end if;
  exception when others then v_said := sqlerrm;
  end;
  perform qa.see(p_action, jsonb_build_object('decision', 'ACCEPT') || p_expected, jsonb_build_object('decision', case when v_said is null then 'ACCEPT' else 'REJECT' end) || coalesce(v_got, '{}') || case when v_said is null then '{}' else jsonb_build_object('message', v_said) end, null, p_channel);
end $$;

-- ---------- the list of tests
create table qa.test (
  id text primary key, module text not null, requirement text not null, scenario text, title text not null, owner text not null default 'Logistics Manager',
  purpose text not null, inputs text not null, fn text not null, sort integer not null, severity text not null default 'CRITICAL'
);
create function qa.add(p_id text, p_module text, p_requirement text, p_scenario text, p_title text, p_purpose text, p_inputs text, p_fn text) returns void language sql set search_path = '' as $$
  insert into qa.test (id, module, requirement, scenario, title, purpose, inputs, fn, sort) values (p_id, p_module, p_requirement, p_scenario, p_title, p_purpose, p_inputs, p_fn, (select coalesce(max(sort), 0) + 1 from qa.test)) $$;

/** Runs one test and takes everything back except the answer. An error outside a step means BLOCKED, never passed. */
create function qa.run_test(p_id text) returns jsonb language plpgsql set search_path = '' as $$
declare v_fn text; v_steps jsonb; v_said text; v_at text; v_from timestamptz := clock_timestamp();
begin
  perform qa.guard();
  select x.fn into v_fn from (select t.id, t.fn from qa.test t union all select t.id, t.fn from qa.probe t) x where x.id = p_id;
  if v_fn is null then raise exception 'There is no test %', p_id; end if;
  begin
    truncate qa.id, qa.step restart identity;
    perform qa.world();
    execute format('select qa.%I(%L)', v_fn, p_id);
    select jsonb_agg(jsonb_build_object('n', s.n, 'actor', s.actor, 'action', s.action, 'channel', s.channel, 'expected', s.expected, 'actual', s.actual, 'ok', s.ok, 'records', s.records) order by s.n) into v_steps from qa.step s;
    raise exception 'taken back' using errcode = 'QA009';
  exception when sqlstate 'QA009' then null;
    when others then get stacked diagnostics v_said = message_text, v_at = pg_exception_context;
      v_said := v_said || ' | ' || left(v_at, 400);
  end;
  perform set_config('request.jwt.claims', '{}', false); perform set_config('request.jwt.claim.sub', '', false); perform set_config('byk.ctx', '', false); perform set_config('qa.actor', '', false);
  return jsonb_build_object('test_id', p_id, 'status', case when v_said is not null or v_steps is null then 'BLOCKED' when exists (select 1 from jsonb_array_elements(v_steps) s where not (s ->> 'ok')::boolean) then 'VERIFIED FAIL' else 'VERIFIED PASS' end,
    'blocked_why', coalesce(v_said, case when v_steps is null then 'The test wrote nothing down' end), 'steps', coalesce(v_steps, '[]'), 'ms', round(extract(epoch from clock_timestamp() - v_from) * 1000));
end $$;
