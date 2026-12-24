-- Visitors of a demo edit it as its Logistics Manager. What they change is kept here, row by row, and RESET DEMO puts it back.
-- What people with a password change in the demo organizations is not theirs and stays.

create table core.demo_change (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  table_name text not null,
  op char(1) not null check (op in ('I', 'U', 'D')),
  row_key jsonb not null,
  old_row jsonb,
  new_row jsonb,
  changed text[]
);
create index demo_change_row on core.demo_change (table_name, row_key);
alter table core.demo_change enable row level security;
revoke all on core.demo_change from anon, authenticated;
comment on table core.demo_change is 'What demo visitors changed since the last RESET DEMO: the row before the change, and which columns. Emptied by core.fn_demo_undo. new_row only for tables without a primary key';

create table core.demo_reset (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  by_user uuid references public.users (id) on delete set null,
  changes integer not null
);
alter table core.demo_reset enable row level security;
revoke all on core.demo_reset from anon, authenticated;
select audit.fn_attach('core.demo_reset');
create index demo_reset_by_user on core.demo_reset (by_user);
comment on table core.demo_reset is 'When the demo was put back with RESET DEMO, by whom and how many changes of visitors went';

create function core.fn_demo_keep(p_table oid, p_op text, o jsonb, n jsonb) returns void
language plpgsql security definer set search_path to ''
as $$
declare
  v_table text := (select s.nspname || '.' || c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace s on s.oid = c.relnamespace where c.oid = p_table);
  pk text[] := (select array_agg(a.attname::text order by a.attnum) from pg_catalog.pg_index i join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey) where i.indrelid = p_table and i.indisprimary);
  k_old jsonb := coalesce((select jsonb_object_agg(c, o -> c) from unnest(pk) c where o is not null), '{}');
  k_new jsonb := coalesce((select jsonb_object_agg(c, n -> c) from unnest(pk) c where n is not null), '{}');
begin
  -- one visitor cannot fill the database
  if (select max(id) - min(id) from core.demo_change) > 40000 or pg_column_size(coalesce(n, o)) > 500000 then
    raise exception 'The demo is full of changes. A Portal Admin can reset it in the settings.';
  end if;
  if p_op = 'U' and k_old <> k_new then
    insert into core.demo_change (table_name, op, row_key, old_row) values (v_table, 'D', k_old, o);
    insert into core.demo_change (table_name, op, row_key) values (v_table, 'I', k_new);
  else
    insert into core.demo_change (table_name, op, row_key, old_row, new_row, changed)
    values (v_table, p_op, case when p_op = 'D' then k_old else k_new end, o, case when pk is null then n end,
      case when p_op = 'U' then (select array_agg(e.key) from jsonb_each(n) e where e.value is distinct from o -> e.key) end);
  end if;
end $$;
revoke all on function core.fn_demo_keep(oid, text, jsonb, jsonb) from public, anon, authenticated;
comment on function core.fn_demo_keep(oid, text, jsonb, jsonb) is 'Keeps one change of a demo visitor for RESET DEMO. Called by the change history (audit.fn_log) and by core.trg_demo_keep';

-- The change history sees every change of nearly every table: the same function, with the line for visitors
create or replace function audit.fn_log() returns trigger
language plpgsql security definer set search_path to 'audit', 'public', 'pg_temp'
as $function$
declare
  pk text[];  o jsonb;  n jsonb;  k text;  d_old jsonb := '{}';  d_new jsonb := '{}';  key jsonb := '{}';
  ignore text[] := coalesce(tg_argv, '{}');
  ctx jsonb := public.fn_ctx();
begin
  select array_agg(a.attname order by a.attnum) into pk
  from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
  where i.indrelid = tg_relid and i.indisprimary;
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  if core.fn_demo_visitor() and o is distinct from n then perform core.fn_demo_keep(tg_relid, left(tg_op, 1), o, n); end if;
  foreach k in array coalesce(pk, '{}') loop key := key || jsonb_build_object(k, coalesce(n, o) -> k); end loop;
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      if k <> all(ignore) and (o -> k) is distinct from (n -> k) then
        d_old := d_old || jsonb_build_object(k, o -> k);  d_new := d_new || jsonb_build_object(k, n -> k);
      end if;
    end loop;
    if d_new = '{}'::jsonb then return null; end if;
    o := d_old; n := d_new;
  end if;
  insert into audit.change_log (table_name, op, row_key, old_values, new_values, acting)
  values (tg_table_schema || '.' || tg_table_name, left(tg_op, 1), key, audit.fn_clean(o), audit.fn_clean(n),
          nullif(jsonb_strip_nulls(jsonb_build_object('mgr', ctx -> 'mgr', 'ext', ctx -> 'ext', 'int_user', ctx -> 'int_user')), '{}'::jsonb));
  return null;
end $function$;

-- Tables with a history of their own
create function core.trg_demo_keep() returns trigger
language plpgsql security definer set search_path to ''
as $$
begin
  perform core.fn_demo_keep(tg_relid, left(tg_op, 1), case when tg_op <> 'INSERT' then to_jsonb(old) end, case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return null;
end $$;
do $$
declare t text;
begin
  foreach t in array '{public.partner_contacts,public.org_units,public.role_terms,public.tenant_entities,public.tenants,public.workflow_nodes,public.workflow_edges,public.workflow_snapshots,public.workflow_changes,public.workflow_publishes,public.workflow_notifications,public.workflow_schedules,public.workflow_annotations,public.workflow_events,public.workflow_run_edges,public.workflow_knowledge,public.form_counters,public.map_shipments,public.record_texts,public.ui_table_layouts,public.agent_email_outbox,public.agent_email_threads,public.wa_messages,public.aim_learn_queue,goods_services.lot_origin_history,goods_services.goods_services_status_history}'::text[] loop
    execute format('create trigger zz_demo_keep after insert or update or delete on %s for each row when (core.fn_demo_visitor()) execute function core.trg_demo_keep()', t);
  end loop;
end $$;

-- What visitors may not do: people, rights, sign-ins, mailboxes and message channels ("refuse"), and what would send a message or
-- ask the paid AI as a side effect of an ordinary edit ("skip": the edit is kept, the message is not made).
create function core.trg_demo_off() returns trigger
language plpgsql security definer set search_path to ''
as $$
begin
  if tg_argv[0] = 'skip' then return null; end if;
  -- a consequence of an ordinary edit, for example the link to a deleted shipment
  if tg_op <> 'INSERT' and pg_trigger_depth() > 1 then return case when tg_op = 'DELETE' then old else new end; end if;
  -- the language of a visitor is not the language of the next one
  if tg_table_name = 'users' and tg_op = 'UPDATE' then
    if to_jsonb(new) - '{language,updated_at}'::text[] = to_jsonb(old) - '{language,updated_at}'::text[] then return null; end if;
  end if;
  if tg_table_name = 'workflow_nodes' then
    if new.kind in ('START', 'TASK', 'DECISION', 'APPROVAL', 'CONDITION', 'NOTIFY', 'WAIT', 'END', 'SUBFLOW') then return new; end if;
  end if;
  raise exception 'This is switched off in the demo.';
end $$;
do $$
declare t text;
begin
  foreach t in array '{public.users,public.memberships,public.role_grants,public.grant_scopes,public.role_permissions,public.permissions,public.portal_roles,public.portal_invites,public.director_organizations,public.account_recovery,public.password_change_log,public.act_as_sessions,public.act_as_internal_sessions,public.act_as_manager_sessions,public.organization_signups,public.organization_upgrade_requests,public.organization_connections,public.tenant_connections,public.organization_mailboxes,public.user_mailboxes,public.user_whatsapp,public.wa_link_codes,public.wecom_accounts,public.wecom_contacts,public.agent_email_outbox,public.agent_email_threads,public.workflow_ai_recipients,public.workflow_settings,public.session_limits,public.ai_budget}'::text[] loop
    execute format('create trigger a_demo_off before insert or update or delete on %s for each row when (core.fn_demo_visitor()) execute function core.trg_demo_off(''refuse'')', t);
  end loop;
  foreach t in array '{public.wa_messages,public.name_translations,public.aim_learn_queue,md.place_name,md.name_job}'::text[] loop
    execute format('create trigger a_demo_off before insert on %s for each row when (core.fn_demo_visitor()) execute function core.trg_demo_off(''skip'')', t);
  end loop;
end $$;
-- steps that send mail, call other systems or ask the AI run later, without the visitor
create trigger a_demo_off before insert or update on public.workflow_nodes for each row when (core.fn_demo_visitor()) execute function core.trg_demo_off('refuse');

-- Texts of visitors are not sent to the paid translation, now or by the nightly sweep
create function core.trg_demo_text_waits() returns trigger
language plpgsql security definer set search_path to ''
as $$
begin
  if core.fn_demo_visitor() or exists (select 1 from core.demo_change d where d.table_name = new.tbl and d.row_key = new.pk) then return null; end if;
  return new;
end $$;
create trigger a_demo_text_waits before insert or update of state on public.record_texts for each row when (new.state = 'waiting') execute function core.trg_demo_text_waits();

-- An organization that is not only in the demo (the general directory, or on the list of somebody else) is not the visitor's to change
create function core.fn_demo_org_ours(p_uid text) returns boolean
language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from core.demo_account d join core.organizations o on o.organization_id = d.organization_id where o.org_uid::text = p_uid)
    or (exists (select 1 from core.organization_partners p join core.organizations o on o.org_uid = p.organization_uid join core.demo_account d on d.organization_id = o.organization_id where p.partner_uid::text = p_uid)
        or exists (select 1 from core.demo_change c where c.table_name = 'core.organizations' and c.op = 'I' and c.row_key ->> 'org_uid' = p_uid))
      and not exists (select 1 from core.organization_partners p join core.organizations o on o.org_uid = p.organization_uid where p.partner_uid::text = p_uid and not exists (select 1 from core.demo_account d where d.organization_id = o.organization_id))
      and not exists (select 1 from core.demo_change c where c.table_name = 'core.organization_partners' and c.op = 'I' and c.row_key ->> 'partner_uid' = p_uid
        and not exists (select 1 from core.demo_change m where m.table_name = 'core.organizations' and m.op = 'I' and m.row_key ->> 'org_uid' = p_uid))
$$;
create function core.trg_demo_org_ours() returns trigger
language plpgsql security definer set search_path to ''
as $$
begin
  if not core.fn_demo_org_ours(old.org_uid::text) then raise exception 'This is switched off in the demo.'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
do $$
declare t text;
begin
  foreach t in array '{core.organizations,core.org_identifiers,core.org_locations}'::text[] loop
    execute format('create trigger a_demo_org_ours before update or delete on %s for each row when (core.fn_demo_visitor()) execute function core.trg_demo_org_ours()', t);
  end loop;
end $$;
revoke all on function core.trg_demo_keep(), core.trg_demo_off(), core.trg_demo_text_waits(), core.trg_demo_org_ours(), core.fn_demo_org_ours(text) from public, anon, authenticated;

-- RESET DEMO. For every row that visitors touched: a row they made goes, a row they deleted comes back, and in a row they changed
-- only their columns go back, so that later work of others stays. Touched rows are taken out first and put in again at the end:
-- so a number that was moved from one row to another never meets itself. Triggers are off meanwhile (session_replication_role).
create function core.fn_demo_undo() returns integer
language plpgsql security definer set search_path to 'pg_catalog', 'pg_temp'
as $$
declare
  n integer; r record; f record; v_on text; v_cols text; v_missing jsonb; v_value jsonb; v_level integer := 0; v_more boolean;
begin
  -- waits for visitors who are saving, and lets no other begin until this is done
  lock table core.demo_change in exclusive mode;
  select count(*) into n from core.demo_change;
  if n = 0 then return 0; end if;
  set local session_replication_role = replica;

  -- tables without a primary key: back one by one, the last change first
  for r in select c.*, to_regclass(c.table_name) tab from core.demo_change c
    where to_regclass(c.table_name) is not null and not exists (select 1 from pg_index i where i.indrelid = to_regclass(c.table_name) and i.indisprimary) order by c.id desc
  loop
    if r.op <> 'D' then execute format('delete from %1$s where ctid = (select x.ctid from %1$s x where to_jsonb(x) = $1 limit 1)', r.tab) using r.new_row; end if;
    if r.op <> 'I' then execute format('insert into %1$s select * from jsonb_populate_record(null::%1$s, $1)', r.tab) using r.old_row; end if;
  end loop;

  drop table if exists pg_temp.demo_work, pg_temp.demo_gone;
  create temp table demo_work on commit drop as
    select row_number() over () id, to_regclass(c.table_name) tab, c.row_key, (array_agg(c.op order by c.id))[1] first_op, bool_or(c.op = 'D') deleted, (array_agg(c.old_row order by c.id))[1] old_row,
      (select array_agg(distinct x) from core.demo_change y, unnest(y.changed) x where y.table_name = c.table_name and y.row_key = c.row_key) changed, null::jsonb now_row, null::jsonb final
    from core.demo_change c where exists (select 1 from pg_index i where i.indrelid = to_regclass(c.table_name) and i.indisprimary) group by c.table_name, c.row_key;
  create temp table demo_gone (level integer, tab regclass, gone jsonb) on commit drop;

  for r in select distinct tab from pg_temp.demo_work loop
    select string_agg(format('t.%1$I = k.%1$I', a.attname), ' and ') into v_on from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey) where i.indrelid = r.tab and i.indisprimary;
    execute format('update pg_temp.demo_work w set now_row = to_jsonb(t) from pg_temp.demo_work x cross join lateral jsonb_populate_record(null::%1$s, x.row_key) k join %1$s t on %2$s where x.id = w.id and x.tab = %1$L::regclass', r.tab, v_on);
  end loop;
  -- an organization that a visitor made and that somebody outside the demo has put on their list stays
  delete from pg_temp.demo_work w using core.organization_partners p join core.organizations o on o.org_uid = p.organization_uid
    where w.first_op = 'I' and w.tab::text like 'core.org%' and w.now_row ->> 'org_uid' = p.partner_uid::text and not exists (select 1 from core.demo_account d where d.organization_id = o.organization_id);
  for r in select distinct tab from pg_temp.demo_work loop
    select string_agg(format('t.%1$I = k.%1$I', a.attname), ' and ') into v_on from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey) where i.indrelid = r.tab and i.indisprimary;
    execute format('delete from %1$s t using pg_temp.demo_work w cross join lateral jsonb_populate_record(null::%1$s, w.row_key) k where w.tab = %1$L::regclass and w.now_row is not null and %2$s', r.tab, v_on);
  end loop;

  -- what others hung on a row that goes: goes with it, or loses the link, as the foreign key says
  insert into pg_temp.demo_gone select 0, w.tab, w.now_row from pg_temp.demo_work w where w.first_op = 'I' and w.now_row is not null;
  loop
    v_more := false;
    for f in
      select c.conrelid::regclass child, c.confrelid::regclass parent, c.confdeltype,
        (select string_agg(format('c.%I = g.%I', a.attname, b.attname), ' and ') from unnest(c.conkey, c.confkey) u (a, b) join pg_attribute a on a.attrelid = c.conrelid and a.attnum = u.a join pg_attribute b on b.attrelid = c.confrelid and b.attnum = u.b) on_keys,
        (select string_agg(format('%I = null', a.attname), ', ') from pg_attribute a where a.attrelid = c.conrelid and a.attnum = any (coalesce(c.confdelsetcols, c.conkey)) and not a.attnotnull) no_link
      from pg_constraint c where c.contype = 'f' and c.confrelid in (select g.tab from pg_temp.demo_gone g where g.level = v_level)
    loop
      if f.confdeltype = 'n' then
        execute format('update %1$s c set %2$s from pg_temp.demo_gone w cross join lateral jsonb_populate_record(null::%3$s, w.gone) g where w.level = %4$s and w.tab = %3$L::regclass and %5$s', f.child, f.no_link, f.parent, v_level, f.on_keys);
      else
        execute format('with d as (delete from %1$s c using pg_temp.demo_gone w cross join lateral jsonb_populate_record(null::%2$s, w.gone) g where w.level = %3$s and w.tab = %2$L::regclass and %4$s returning to_jsonb(c) j) insert into pg_temp.demo_gone select %3$s + 1, %1$L::regclass, j from d', f.child, f.parent, v_level, f.on_keys);
      end if;
    end loop;
    v_level := v_level + 1;
    select exists (select 1 from pg_temp.demo_gone g where g.level = v_level) into v_more;
    exit when not v_more or v_level > 20;
  end loop;

  update pg_temp.demo_work w set final = case
      when w.first_op = 'I' then null
      when w.first_op = 'D' or (w.now_row is null and w.deleted) then w.old_row
      when w.now_row is not null then w.now_row || coalesce((select jsonb_object_agg(c, w.old_row -> c) from unnest(w.changed) c), '{}') end
    where w.id > 0;
  for r in select distinct tab from pg_temp.demo_work where final is not null loop
    -- a column that the row did not have when it was kept gets its default
    v_missing := '{}';
    for f in select a.attname::text col, pg_get_expr(d.adbin, d.adrelid) expr from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
      where a.attrelid = r.tab and not a.attisdropped and a.attgenerated = '' and exists (select 1 from pg_temp.demo_work w where w.tab = r.tab and w.final is not null and not w.final ? a.attname)
    loop
      execute format('select to_jsonb(%s)', f.expr) into v_value;
      v_missing := v_missing || jsonb_build_object(f.col, v_value);
    end loop;
    select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols from pg_attribute a where a.attrelid = r.tab and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
    execute format('insert into %1$s (%2$s) overriding system value select %3$s from pg_temp.demo_work w cross join lateral jsonb_populate_record(null::%1$s, $1 || w.final) k where w.tab = %1$L::regclass and w.final is not null on conflict do nothing',
      r.tab, v_cols, (select string_agg('k.' || x, ', ') from unnest(string_to_array(v_cols, ', ')) x)) using v_missing;
  end loop;

  delete from core.demo_change where id > 0;
  -- what is calculated from these rows
  update public.cache_versions set version = version + 1, changed_at = now() where list_key is not null;
  perform public.fn_rpt_company_counts_refresh(d.organization_id) from core.demo_account d;
  set local session_replication_role = origin;
  return n;
end $$;
revoke all on function core.fn_demo_undo() from public, anon, authenticated;
comment on function core.fn_demo_undo() is 'Puts the demo organizations back as they were before the changes of visitors (core.demo_change) and answers how many changes went';

create function public.fn_demo_reset() returns integer
language plpgsql security definer set search_path to '' set statement_timeout to '110s'
as $$
declare n integer;
begin
  if not public.is_platform_admin() then raise exception 'Only a Portal Admin can reset the demo.' using errcode = '42501'; end if;
  n := core.fn_demo_undo();
  insert into core.demo_reset (by_user, changes) values (auth.uid(), n);
  return n;
end $$;
comment on function public.fn_demo_reset() is 'RESET DEMO in the settings: undoes what demo visitors changed. Portal Super Admin and Portal Admin';

create function public.fn_demo_state() returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
begin
  if not public.is_platform_admin() then raise exception 'Only a Portal Admin can reset the demo.' using errcode = '42501'; end if;
  return (select jsonb_build_object('demos', (select count(*) from core.demo_account where is_open), 'changes', (select count(*) from core.demo_change), 'since', (select min(at) from core.demo_change),
    'reset_at', (select max(at) from core.demo_reset)));
end $$;
comment on function public.fn_demo_state() is 'For the DEMO card of the settings: how many changes of visitors wait for a reset, and the last reset. Portal Super Admin and Portal Admin';
revoke all on function public.fn_demo_reset(), public.fn_demo_state() from public, anon;
grant execute on function public.fn_demo_reset(), public.fn_demo_state() to authenticated;
