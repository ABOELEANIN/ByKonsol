-- Owner's choice, 23 Dec 2026: the columns that still said "company" say "organization", like the tables and the texts.
-- Names only: no row is added or removed. Everything that mentions a column by name goes with it in one transaction:
-- tables, views, functions, trigger arguments and the Master Data queries.
set local lock_timeout = '8s';
set local check_function_bodies = off;

-- whole names only: names such as fn_companies, p_company and client_company_id stay as they are
create function pg_temp.renamed(p text) returns text language sql immutable as $f$
  select regexp_replace(regexp_replace(regexp_replace(p,
    '\m(company_uid|company_id|company_ids|company_name|company_name_local|match_company|companies_learning|party_company_id|item_company_uid'
    || '|owner_company_uid|counterparty_company_id|created_by_company_id|stakeholder_company_id|consignee_company_id)\M', '<<\1>>', 'g'),
    '<<(\w*)companies(\w*)>>', '\1organizations\2', 'g'), '<<(\w*)company(\w*)>>', '\1organization\2', 'g')
$f$;

do $rename$
declare
  ours constant text := '^(pg_|information_schema$|auth$|storage$|realtime$|vault$|extensions$|graphql|cron$|net$|supabase_)';
  r record;
  g record;
  def text;
  sig text;
begin
  -- 1. columns of tables, then of views (a view keeps its own column names when its table changes)
  for r in
    select c.oid::regclass as rel, c.relkind, a.attname as old,
           replace(replace(a.attname, 'companies', 'organizations'), 'company', 'organization') as new
      from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace n on n.oid = c.relnamespace
     where c.relkind in ('r', 'p', 'v') and a.attnum > 0 and not a.attisdropped and a.attinhcount = 0
       and a.attname ~ 'compan(y|ies)' and n.nspname !~ ours
     order by c.relkind in ('v'), c.oid, a.attnum
  loop
    execute format('alter %s %s rename column %I to %I', case r.relkind when 'v' then 'view' else 'table' end, r.rel, r.old, r.new);
  end loop;

  -- 2. functions
  for r in
    select p.oid, p.oid::regprocedure::text as sig, pg_get_functiondef(p.oid) as def, p.proacl, p.proowner,
           pg_temp.renamed(p.proargnames::text) <> p.proargnames::text as named, obj_description(p.oid, 'pg_proc') as note
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where p.prokind in ('f', 'p') and n.nspname !~ ours
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
       and (pg_temp.renamed(pg_get_functiondef(p.oid)) <> pg_get_functiondef(p.oid) or p.proname in ('fn_cache_items', 'fn_cache_prewarm', 'fn_learn_platform_build'))
  loop
    def := pg_temp.renamed(r.def);
    -- three columns had the bare word as their name
    if r.sig in ('fn_cache_items(text)', 'fn_cache_prewarm()') then
      def := regexp_replace(def, '\mcompany\M', 'organization', 'g');
    elsif r.sig = 'fn_learn_platform_build()' then
      def := regexp_replace(def, '\mcompanies\M', 'organizations', 'g');
    end if;
    if r.named then
      -- the name of an answer column cannot be replaced in place: made again with the same rights
      execute 'drop function ' || r.sig;
      execute def;
      sig := r.sig;
      execute format('alter function %s owner to %I', sig, pg_get_userbyid(r.proowner));
      if r.proacl is not null then
        execute format('revoke all on function %s from public, anon, authenticated, service_role', sig);
        for g in select a.grantee, a.is_grantable from aclexplode(r.proacl) a where a.privilege_type = 'EXECUTE' loop
          execute format('grant execute on function %s to %s%s', sig,
            case when g.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(g.grantee)) end,
            case when g.is_grantable then ' with grant option' else '' end);
        end loop;
      end if;
      if r.note is not null then execute format('comment on function %s is %L', sig, r.note); end if;
    else
      execute def;
    end if;
  end loop;

  -- 3. triggers that are given a column by name
  for r in
    select t.oid, t.tgname, t.tgrelid::regclass as rel, t.tgenabled, pg_get_triggerdef(t.oid) as def
      from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
     where not t.tgisinternal and n.nspname !~ ours and pg_temp.renamed(pg_get_triggerdef(t.oid)) <> pg_get_triggerdef(t.oid)
       and t.tgparentid = 0
  loop
    def := pg_temp.renamed(r.def);
    execute format('drop trigger %I on %s', r.tgname, r.rel);
    execute def;
    if r.tgenabled <> 'O' then
      execute format('alter table %s %s trigger %I', r.rel,
        case r.tgenabled when 'D' then 'disable' when 'A' then 'enable always' else 'enable replica' end, r.tgname);
    end if;
  end loop;

  -- 4. names kept as text: the Master Data lists (their trigger makes the view mdx_rows again) and notes waiting to be learned from.
  --    The chart of accounts had the word as the code of a field too.
  update public.mdx_tables
     set core_sql = pg_temp.renamed(core_sql),
         cols = case when code = 'ACC' then replace(cols::text, '"COMPANY"', '"ORGANIZATION"')::jsonb else cols end
   where pg_temp.renamed(core_sql) <> core_sql or code = 'ACC';
  update public.aim_learn_queue set payload = pg_temp.renamed(payload::text)::jsonb
   where pg_temp.renamed(payload::text) <> payload::text;

  -- 5. answers kept in browsers and in the database carry the old names: every one of them is asked for again
  update public.cache_versions set version = version + 1, changed_at = now();
end
$rename$;

drop function pg_temp.renamed(text);

notify pgrst, 'reload schema';
