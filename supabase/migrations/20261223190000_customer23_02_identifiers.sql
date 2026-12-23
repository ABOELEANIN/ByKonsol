-- Owner's choice, 23 Dec 2026: "client" is "customer" in names and stored words too, after the texts (customer23_01).
-- Names only: no row is added or removed. Everything that says the word goes with it in one transaction: columns,
-- the partner category CLIENT, function names, arguments and answers, views, access rules and document codes.
-- The app keeps the technical word where it is somebody else's: OAuth client id and secret, WhatsApp and WeCom keys, database clients.
set local lock_timeout = '8s';
set local check_function_bodies = off;

create function pg_temp.renamed(p text) returns text language sql immutable as $f$
  select replace(replace(replace(replace(replace(
    regexp_replace(p, 'never (called )?a client\M', 'never \1a <<c>>', 'g'),
    'when ''CLIENT'' then ''CUS'' when ''CUSTOMER'' then ''CUS''', 'when ''CUSTOMER'' then ''CUS'''),
    'CLIENT', 'CUSTOMER'), 'client', 'customer'), 'Client', 'Customer'), '<<c>>', 'client')
$f$;

do $rename$
declare
  ours constant text := '^(pg_|information_schema$|auth$|storage$|realtime$|vault$|extensions$|graphql|cron$|net$|supabase_|retired)';
  theirs constant text := '(google|microsoft|whatsapp|wecom|oauth)';
  r record;
  g record;
  def text;
  sig text;
begin
  -- 1. columns, their index and link
  alter table public.act_as_manager_sessions rename column client_id to customer_id;
  alter table public.act_as_manager_sessions rename constraint act_as_manager_sessions_client_id_fkey to act_as_manager_sessions_customer_id_fkey;
  alter index public.ix_act_as_manager_sessions_client_id rename to ix_act_as_manager_sessions_customer_id;
  alter table public.app_doc_sections rename column to_clients to to_customers;

  -- 2. the partner category
  alter type public.stakeholder_category rename value 'CLIENT' to 'CUSTOMER';

  -- 3. function names (access rules follow by themselves), then everything inside the functions
  for r in
    select p.oid::regprocedure::text as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname !~ ours and p.proname ~ 'client' and p.proname !~ theirs
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    execute format('alter function %s rename to %I', r.sig, pg_temp.renamed(r.proname));
  end loop;
  for r in
    select p.oid, p.oid::regprocedure::text as sig, pg_get_functiondef(p.oid) as def, p.proacl, p.proowner,
           pg_temp.renamed(p.proargnames::text) <> p.proargnames::text as named, obj_description(p.oid, 'pg_proc') as note
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where p.prokind in ('f', 'p') and n.nspname !~ ours and p.proname !~ theirs
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
       and pg_get_functiondef(p.oid) !~ '(inet_client|client_min|client_addr|client_secret|oauth_client)'
       and pg_temp.renamed(pg_get_functiondef(p.oid)) <> pg_get_functiondef(p.oid)
  loop
    def := pg_temp.renamed(r.def);
    if r.named then
      -- the name of an argument or answer column cannot be replaced in place: made again with the same rights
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
      if r.note is not null then execute format('comment on function %s is %L', sig, pg_temp.renamed(r.note)); end if;
    else
      execute def;
    end if;
  end loop;

  -- 4. views: made again in place, with the options they had
  for r in
    select c.oid::regclass as rel, pg_get_viewdef(c.oid) as def, c.reloptions
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'v' and n.nspname !~ ours and pg_temp.renamed(pg_get_viewdef(c.oid)) <> pg_get_viewdef(c.oid)
  loop
    execute format('create or replace view %s %s as %s', r.rel,
      coalesce('with (' || array_to_string(r.reloptions, ', ') || ')', ''), pg_temp.renamed(r.def));
  end loop;

  -- 5. access rules that compare with the word
  for r in
    select p.polname, p.polrelid::regclass as rel, pg_get_expr(p.polqual, p.polrelid) as q, pg_get_expr(p.polwithcheck, p.polrelid) as w
      from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
     where n.nspname !~ ours and coalesce(pg_get_expr(p.polqual, p.polrelid), '') || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ~ 'client'
  loop
    execute format('alter policy %I on %s%s%s', r.polname, r.rel,
      ' using (' || pg_temp.renamed(r.q) || ')', ' with check (' || pg_temp.renamed(r.w) || ')');
  end loop;

  -- 6. the codes of the two customer manuals
  update public.app_docs set code = pg_temp.renamed(code) where code in ('clients_general', 'clients_detailed');

  -- 7. answers kept in browsers and in the database carry the old words: every one of them is asked for again
  update public.cache_versions set version = version + 1, changed_at = now();

  -- 8. nothing may be left
  select string_agg(x, ', ') into def from (
    select p.oid::regprocedure::text as x from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where p.prokind in ('f', 'p') and n.nspname !~ ours and p.proname !~ theirs
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
       and pg_get_functiondef(p.oid) ~ '(''clients?''|''CLIENT''|\mp_client\M|\mclient_(id|name|company)|fn_act\w*_client)'
       and pg_get_functiondef(p.oid) !~ '(client_secret|oauth_client)'
    union all
    select c.oid::regclass::text from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where c.relkind = 'v' and n.nspname !~ ours and pg_get_viewdef(c.oid) ~* '''client'''
  ) s;
  if def is not null then raise exception 'still says client: %', def; end if;
end
$rename$;

drop function pg_temp.renamed(text);

notify pgrst, 'reload schema';
