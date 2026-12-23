-- Items become Goods & Services (owner, 23 Dec 2026).
-- Schema item -> goods_services; the item tables, public.item_xref and public.cache_items_blob get names to match.
-- Nothing is deleted. Views, policies, keys, indexes and triggers follow by themselves; the texts of the functions,
-- public.mdx_tables.core_sql and the cron jobs do not, so they are rewritten here from what is in the database now.
-- Column names (item_code ...), function names (fn_items_page ...) and session settings (item.cascade ...) stay.
set local lock_timeout = '5s';
set local check_function_bodies = off;

do $mig$
declare
  r record;
  m record;
  v_msg text;
  v_def text;
  v_new text;
  v_n int := 0;
  -- old table name -> new table name, inside the schema
  v_tables constant jsonb := '{
    "item": "goods_services",
    "item_category": "goods_services_category",
    "item_customer": "goods_services_customer",
    "item_file": "goods_services_file",
    "item_i18n_job": "goods_services_i18n_job",
    "item_manfacture": "goods_services_manufacture",
    "item_names": "goods_services_names",
    "item_pack": "goods_services_pack",
    "item_service": "goods_services_service",
    "item_site": "goods_services_site",
    "item_status_history": "goods_services_status_history",
    "item_substitute": "goods_services_substitute",
    "item_supplier": "goods_services_supplier",
    "item_trade": "goods_services_trade",
    "item_type": "goods_services_type",
    "item_uom_conversion": "goods_services_uom_conversion"}';
  v_objects text;
begin
  -- every table, view, type and function of the schema, longest name first: the only words after "item." that are rewritten
  select string_agg(name, '|' order by length(name) desc, name) into v_objects
  from (select relname::text as name from pg_class where relnamespace = 'item'::regnamespace and relkind in ('r', 'v', 'S')
        union select typname::text from pg_type where typnamespace = 'item'::regnamespace and typtype in ('c', 'e', 'd')
        union select proname::text from pg_proc where pronamespace = 'item'::regnamespace) o;

  for r in select key as old, value as new from jsonb_each_text(v_tables) loop
    execute format('alter table item.%I rename to %I', r.old, r.new);
  end loop;
  alter table public.item_xref rename to goods_services_xref;
  alter table public.cache_items_blob rename to cache_goods_services_blob;
  alter schema item rename to goods_services;

  create function pg_temp.gs_text(p text, p_objects text, p_tables jsonb) returns text language plpgsql as $f$
  declare t record;
  begin
    p := regexp_replace(p, '\mitem\.(' || p_objects || ')\M', 'goods_services.\1', 'g');
    p := regexp_replace(p, '\mitem\.%I', 'goods_services.%I', 'g');
    for t in select key as old, value as new from jsonb_each_text(p_tables) loop
      p := regexp_replace(p, '\mgoods_services\.' || t.old || '\M', 'goods_services.' || t.new, 'g');
    end loop;
    p := regexp_replace(p, '\mitem_xref\M', 'goods_services_xref', 'g');
    return regexp_replace(p, '\mcache_items_blob\M', 'cache_goods_services_blob', 'g');
  end $f$;

  for r in
    select p.oid, p.oid::regprocedure::text as sig, p.proname
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname not in ('pg_catalog', 'information_schema') and p.prokind in ('f', 'p') and p.prosqlbody is null
      and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
      and (p.prosrc ~ '\m([Ii]tems?|item_xref|cache_items_blob)\M' or array_to_string(p.proconfig, ' ') ~ '\mitem\M')
  loop
    v_def := pg_get_functiondef(r.oid);
    v_new := pg_temp.gs_text(v_def, v_objects, v_tables);
    -- the schema in the function's own search path
    v_new := regexp_replace(v_new, '(\n SET search_path TO [^\n]*)''item''', '\1''goods_services''');
    -- the places that name the schema as a word
    if r.proname in ('apply_company_policies', 'fn_data_quality_measure', 'fn_schema_fingerprint_take') then
      v_new := regexp_replace(v_new, '(nspname in \([^)]*)''item''', '\1''goods_services''', 'g');
      v_new := replace(v_new, 'nspname = ''item''', 'nspname = ''goods_services''');
      v_new := replace(v_new, '''item''::regnamespace', '''goods_services''::regnamespace');
      v_new := replace(v_new, 'in schema item ', 'in schema goods_services ');
    end if;
    -- the messages people see
    for m in select distinct x[1] as t from regexp_matches(v_new, '(exception ''[^'']*\m[Ii]tems?\M[^'']*'')', 'g') x loop
      v_msg := replace(m.t, 'Order % item %', 'Order % line %');
      v_msg := replace(v_msg, 'that item number', 'that line number');
      v_msg := replace(v_msg, 'item number', 'line number');
      v_msg := regexp_replace(v_msg, '\man item\M', 'a goods/service', 'g');
      v_msg := regexp_replace(v_msg, '\mitems\M', 'goods & services', 'g');
      v_msg := regexp_replace(v_msg, '\mitem\M', 'goods/service', 'g');
      v_msg := regexp_replace(v_msg, '\mItem\M', 'Goods/service', 'g');
      v_new := replace(v_new, m.t, v_msg);
    end loop;
    if v_new <> v_def then
      execute v_new;
      v_n := v_n + 1;
    end if;
  end loop;
  raise notice 'functions rewritten: %', v_n;

  update public.mdx_tables set core_sql = pg_temp.gs_text(core_sql, v_objects, v_tables)
   where core_sql ~ '\mitem\.';

  if to_regclass('cron.job') is not null then
    for r in execute $q$select jobname, schedule, command from cron.job where command ~ '\m(item\.|item_xref|cache_items_blob)'$q$ loop
      perform cron.schedule(r.jobname, r.schedule, pg_temp.gs_text(r.command, v_objects, v_tables)); -- same name: replaces the job
    end loop;
  end if;

  for r in
    select c.oid::regclass::text as rel, d.objsubid, a.attname, c.relkind, d.description
    from pg_description d join pg_class c on c.oid = d.objoid and d.classoid = 'pg_class'::regclass
    left join pg_attribute a on a.attrelid = c.oid and a.attnum = d.objsubid and d.objsubid > 0
    where c.relkind in ('r', 'v') and d.description ~ '\m(item\.|item_xref|cache_items_blob)'
  loop
    if r.objsubid = 0 then
      execute format('comment on %s %s is %L', case r.relkind when 'v' then 'view' else 'table' end, r.rel,
                     pg_temp.gs_text(r.description, v_objects, v_tables));
    else
      execute format('comment on column %s.%I is %L', r.rel, r.attname, pg_temp.gs_text(r.description, v_objects, v_tables));
    end if;
  end loop;

  update public.mdx_tables set title = 'GOODS & SERVICES' where code = 'ITM' and title = 'ITEMS';
  update public.mdx_tables set title = 'GOODS & SERVICES CLASSIFICATION RULES' where code = 'IRL' and title = 'ITEM CLASSIFICATION RULES';

  drop function pg_temp.gs_text(text, text, jsonb);

  -- Nothing may still point at the old names.
  select string_agg(p.oid::regprocedure::text, ', ') into v_def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname not in ('pg_catalog', 'information_schema')
    and (p.prosrc ~ ('\mitem\.(' || v_objects || ')\M') or p.prosrc ~ '\m(item_xref|cache_items_blob)\M'
         or array_to_string(p.proconfig, ' ') ~ '\mitem\M' or p.prosrc ~ '''item''::regnamespace|in schema item\M');
  if v_def is not null then raise exception 'Old item names left in: %', v_def; end if;
end
$mig$;

notify pgrst, 'reload schema';
