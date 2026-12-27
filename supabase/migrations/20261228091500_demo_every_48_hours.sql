-- The demo goes back to its starting point every 48 hours by itself. Until now only what visitors of TRY A DEMO changed was put back;
-- now also what people with a password and portal admins change in a demo organization. Scripts and scheduled jobs have no sign-in:
-- what they write is the starting point. ADR 0046.

alter table core.demo_change add column by_visitor boolean not null default core.fn_demo_visitor();
comment on table core.demo_change is 'What people changed in the demo organizations since the last reset: the row before the change, and which columns. Emptied by core.fn_demo_undo. new_row only for tables without a primary key';

alter table core.demo_reset add column automatic boolean not null default false;
comment on table core.demo_reset is 'When the demo was put back, by whom (nobody when automatic) and how many changes went';

create table core.demo_copy (
  id bigint generated always as identity primary key,
  reset_id bigint not null references core.demo_reset (id) on delete cascade,
  table_name text not null,
  op char(1) not null check (op in ('I', 'U', 'D', 'H')),
  row_key jsonb,
  row jsonb
);
create index demo_copy_reset on core.demo_copy (reset_id);
alter table core.demo_copy enable row level security;
revoke all on core.demo_copy from anon, authenticated;
comment on table core.demo_copy is 'Backup of the last five resets of the demo: every touched row as it was just before the reset. op: I made since the last reset, U changed, D deleted, H hung on a row that went';

-- A request of a signed-in person. A script has no session_id in its claims
create function core.fn_demo_session() returns boolean
language sql stable set search_path to ''
as $$
  select core.fn_demo_visitor() or coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ? 'session_id', false)
$$;
comment on function core.fn_demo_session() is 'True inside a request of a signed-in person, false in scripts and scheduled jobs';
grant execute on function core.fn_demo_session() to anon, authenticated, service_role;

create or replace function core.fn_demo_org_ours(p_uid text) returns boolean
language sql stable security definer set search_path to ''
as $$
  select exists (select 1 from core.demo_account d join core.organizations o on o.organization_id = d.organization_id where o.org_uid::text = p_uid)
    or (exists (select 1 from core.organization_partners p join core.organizations o on o.org_uid = p.organization_uid join core.demo_account d on d.organization_id = o.organization_id where p.partner_uid::text = p_uid)
        or exists (select 1 from core.demo_change c where c.table_name = 'core.organizations' and c.op = 'I' and c.row_key ->> 'org_uid' = p_uid))
      and not exists (select 1 from core.organization_partners p join core.organizations o on o.org_uid = p.organization_uid where p.partner_uid::text = p_uid and not exists (select 1 from core.demo_account d where d.organization_id = o.organization_id))
      and not exists (select 1 from core.demo_change c where c.table_name = 'core.organization_partners' and c.op = 'I' and c.by_visitor and c.row_key ->> 'partner_uid' = p_uid
        and not exists (select 1 from core.demo_change m where m.table_name = 'core.organizations' and m.op = 'I' and m.row_key ->> 'org_uid' = p_uid))
$$;

-- Is this change put back at the next reset? Yes for a visitor, and for everybody who works in a demo organization or as one of its external
-- organizations, also acting; a Portal Customer on the list of a demo organization is not one of them. A portal admin who acts for nobody: only rows that belong to a demo organization.
create function core.fn_demo_kept(p_table text, p_row jsonb, p_ctx jsonb) returns boolean
language plpgsql stable security definer set search_path to ''
as $$
declare
  v_tenant text := p_ctx ->> 'tenant'; v_uid text := p_ctx ->> 'uid';
  v_key text := concat_ws('|', v_uid, v_tenant);
  v_known text := current_setting('byk.demo', true);
  v_works boolean;
begin
  if core.fn_demo_visitor() then return true; end if;
  if v_uid is null or not core.fn_demo_session() or p_table like 'core.demo%' then return false; end if;
  if v_known like v_key || '=%' then
    v_works := right(v_known, 1) = 't';
  else
    v_works := exists (select 1 from core.demo_account d where d.organization_id::text = v_tenant)
      or (core.portal_account(v_tenant::uuid) = 'partner' and core.fn_demo_org_ours((select o.org_uid::text from core.organizations o where o.organization_id::text = v_tenant)));
    v_works := coalesce(v_works, false);
    perform set_config('byk.demo', v_key || '=' || case when v_works then 't' else 'f' end, true);
  end if;
  if v_works then
    -- the own profile and screens of a person who is not of the demo stay
    return not (p_table in ('public.users', 'public.ui_table_layouts', 'public.user_module_settings', 'public.user_departments', 'public.user_mailboxes', 'public.user_whatsapp')
      and coalesce(p_row ->> 'user_id', p_row ->> 'id') = v_uid
      and not exists (select 1 from public.users u join core.demo_account d on d.organization_id = u.tenant_id where u.id::text = v_uid));
  end if;
  if not coalesce((p_ctx ->> 'pa')::boolean, false) then return false; end if;
  return exists (select 1 from core.demo_account d join core.organizations o on o.organization_id = d.organization_id
      where d.organization_id::text in (p_row ->> 'tenant_id', p_row ->> 'organization_id') or o.org_uid::text in (p_row ->> 'org_uid', p_row ->> 'organization_uid'))
    or (p_table in ('core.organizations', 'core.org_identifiers', 'core.org_locations') and core.fn_demo_org_ours(p_row ->> 'org_uid')
      and exists (select 1 from core.organizations o where o.org_uid::text = p_row ->> 'org_uid' and core.portal_account(o.organization_id) = 'partner'));
end $$;
revoke all on function core.fn_demo_kept(text, jsonb, jsonb) from public, anon, authenticated;
comment on function core.fn_demo_kept(text, jsonb, jsonb) is 'Whether a change is kept in core.demo_change, to be put back at the next reset of the demo';

create or replace function core.fn_demo_keep(p_table oid, p_op text, o jsonb, n jsonb) returns void
language plpgsql security definer set search_path to ''
as $$
declare
  v_table text := (select s.nspname || '.' || c.relname from pg_catalog.pg_class c join pg_catalog.pg_namespace s on s.oid = c.relnamespace where c.oid = p_table);
  pk text[] := (select array_agg(a.attname::text order by a.attnum) from pg_catalog.pg_index i join pg_catalog.pg_attribute a on a.attrelid = i.indrelid and a.attnum = any (i.indkey) where i.indrelid = p_table and i.indisprimary);
  k_old jsonb := coalesce((select jsonb_object_agg(c, o -> c) from unnest(pk) c where o is not null), '{}');
  k_new jsonb := coalesce((select jsonb_object_agg(c, n -> c) from unnest(pk) c where n is not null), '{}');
begin
  -- one visitor cannot fill the database; people with a password may upload a long list
  if (select max(id) - min(id) from core.demo_change) > (case when core.fn_demo_visitor() then 40000 else 200000 end) or pg_column_size(coalesce(n, o)) > 500000 then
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
  if o is distinct from n and core.fn_demo_kept(tg_table_schema || '.' || tg_table_name, coalesce(n, o), ctx) then perform core.fn_demo_keep(tg_relid, left(tg_op, 1), o, n); end if;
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

create or replace function core.trg_demo_keep() returns trigger
language plpgsql security definer set search_path to ''
as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  if o is distinct from n and core.fn_demo_kept(tg_table_schema || '.' || tg_table_name, coalesce(n, o), public.fn_ctx()) then
    perform core.fn_demo_keep(tg_relid, left(tg_op, 1), o, n);
  end if;
  return null;
end $$;
-- The lines of who acts for whom stay with visitors: an admin at work is not put out by a reset
do $$
declare t text;
begin
  for t in select g.tgrelid::regclass::text from pg_catalog.pg_trigger g where g.tgname = 'zz_demo_keep' and g.tgrelid not in ('public.act_as_sessions'::regclass, 'public.act_as_internal_sessions'::regclass) loop
    execute format('drop trigger zz_demo_keep on %s', t);
    execute format('create trigger zz_demo_keep after insert or update or delete on %s for each row when (core.fn_demo_session()) execute function core.trg_demo_keep()', t);
  end loop;
  foreach t in array '{public.memberships,public.role_grants,public.grant_scopes}'::text[] loop
    execute format('create trigger zz_demo_keep after insert or update or delete on %s for each row when (core.fn_demo_session()) execute function core.trg_demo_keep()', t);
  end loop;
end $$;

-- Texts of people with a password are translated as everywhere
create or replace function core.trg_demo_text_waits() returns trigger
language plpgsql security definer set search_path to ''
as $$
begin
  if core.fn_demo_visitor() or exists (select 1 from core.demo_change d where d.table_name = new.tbl and d.row_key = new.pk and d.by_visitor) then return null; end if;
  return new;
end $$;

drop function core.fn_demo_undo();
create function core.fn_demo_undo(p_reset bigint) returns integer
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

  insert into core.demo_copy (reset_id, table_name, op, row_key, row) select p_reset, c.table_name, c.op, c.row_key, c.new_row from core.demo_change c
    where to_regclass(c.table_name) is not null and not exists (select 1 from pg_index i where i.indrelid = to_regclass(c.table_name) and i.indisprimary);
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
  -- a copy of every touched row as it is now
  insert into core.demo_copy (reset_id, table_name, op, row_key, row) select p_reset, w.tab::text, w.first_op, w.row_key, w.now_row from pg_temp.demo_work w;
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

  insert into core.demo_copy (reset_id, table_name, op, row) select p_reset, g.tab::text, 'H', g.gone from pg_temp.demo_gone g where g.level > 0;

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
  perform public.fn_refresh_effective_access(m.id) from core.demo_account d join public.memberships m on m.tenant_id = d.organization_id;
  set local session_replication_role = origin;
  return n;
end $$;
revoke all on function core.fn_demo_undo(bigint) from public, anon, authenticated;
comment on function core.fn_demo_undo(bigint) is 'Puts the demo organizations back to their starting point: undoes core.demo_change, after a copy in core.demo_copy. Answers how many changes went';

create function core.fn_demo_put_back(p_by uuid, p_automatic boolean) returns integer
language plpgsql security definer set search_path to ''
as $$
declare n integer; v_id bigint;
begin
  insert into core.demo_reset (by_user, changes, automatic) values (p_by, 0, p_automatic) returning id into v_id;
  n := core.fn_demo_undo(v_id);
  update core.demo_reset set changes = n where id = v_id;
  delete from core.demo_copy c where c.reset_id not in (select x.reset_id from core.demo_copy x group by x.reset_id order by x.reset_id desc limit 5);
  return n;
end $$;
comment on function core.fn_demo_put_back(uuid, boolean) is 'One reset of the demo: the line in core.demo_reset, the copy, the way back';

-- Every second day at 03:00 UTC, counted from 29 December 2026
create function core.fn_demo_next(p_now timestamptz default now()) returns timestamptz
language sql stable set search_path to ''
as $$
  select min(s.at) from (select ((p_now at time zone 'UTC')::date + d + time '03:00') at time zone 'UTC' as at from generate_series(0, 2) d) s
  where ((s.at at time zone 'UTC')::date - date '2026-12-29') % 2 = 0 and s.at > p_now
$$;
comment on function core.fn_demo_next(timestamptz) is 'When the demo is put back by itself the next time';

create function core.fn_demo_reset_job(p_now timestamptz default now()) returns integer
language plpgsql security definer set search_path to ''
as $$
begin
  if ((p_now at time zone 'UTC')::date - date '2026-12-29') % 2 <> 0 or (p_now at time zone 'UTC')::date < date '2026-12-29'
    or exists (select 1 from core.demo_reset r where r.automatic and r.at > p_now - interval '12 hours') then return null; end if;
  return core.fn_demo_put_back(null, true);
end $$;
comment on function core.fn_demo_reset_job(timestamptz) is 'The scheduled reset of the demo, every 48 hours. Tried again half an hour later when it failed; null when it is not due';
revoke all on function core.fn_demo_put_back(uuid, boolean), core.fn_demo_next(timestamptz), core.fn_demo_reset_job(timestamptz) from public, anon, authenticated;
select cron.schedule('demo-reset', '0,30 3 * * *', $$set statement_timeout = '10min'; select core.fn_demo_reset_job()$$);

create or replace function public.fn_demo_reset() returns integer
language plpgsql security definer set search_path to '' set statement_timeout to '110s'
as $$
begin
  if not public.is_platform_admin() then raise exception 'Only a Portal Admin can reset the demo.' using errcode = '42501'; end if;
  return core.fn_demo_put_back(auth.uid(), false);
end $$;
comment on function public.fn_demo_reset() is 'RESET DEMO in the settings: puts the demo organizations back to their starting point now. Portal Super Admin and Portal Admin';

create or replace function public.fn_demo_state() returns jsonb
language plpgsql stable security definer set search_path to ''
as $$
begin
  if not public.is_platform_admin() then raise exception 'Only a Portal Admin can reset the demo.' using errcode = '42501'; end if;
  return (select jsonb_build_object('demos', (select count(*) from core.demo_account where is_open), 'changes', (select count(*) from core.demo_change), 'since', (select min(at) from core.demo_change),
    'reset_at', (select max(at) from core.demo_reset), 'next_at', core.fn_demo_next()));
end $$;
comment on function public.fn_demo_state() is 'For the DEMO card of the settings: how many changes wait, the last reset and the next one. Portal Super Admin and Portal Admin';

select public.fn_app_change_note('Demo', 'The demo organizations go back to their starting point every 48 hours by themselves, at 03:00 UTC. Everything people made or changed there since the last reset goes, also what portal admins and people with a password did: requests, plans, tenders, quotes, approvals, orders. A copy of the last five resets is kept. The DEMO card in the settings shows the next reset; RESET DEMO still does it at once.');
