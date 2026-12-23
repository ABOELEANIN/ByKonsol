-- "Client" -> "Portal Customer" in what people read: messages, the assistant's instructions, the name of the role and the
-- descriptions of tables and columns. Only texts change: no rights, no checks, no names of tables, columns or functions.
-- Stops with an error when a message is not found, so nothing is skipped silently.
do $$
declare
  f record;
  m record;
  d text;
  seen int;
begin
  create temp table _msg on commit drop as
  select * from (values
      ('public.fn_act_as_external_start', 'Choose a Portal Client', 'Choose a Portal Customer'),
      ('public.fn_act_as_external_start', 'is not in that client''''s data', 'is not in that Portal Customer''''s data'),
      ('public.fn_act_as_manager_start', 'can act as a client''''s Logistics Manager', 'can act as a Portal Customer''''s Logistics Manager'),
      ('public.fn_act_as_manager_start', 'Choose a Portal Client', 'Choose a Portal Customer'),
      ('public.fn_act_as_start_for', 'Choose a Portal Client', 'Choose a Portal Customer'),
      ('public.fn_act_as_start_for', 'is not in that client''''s data', 'is not in that Portal Customer''''s data'),
      ('public.fn_app_doc_watch_send', 'not a client of the portal', 'not a customer of the portal (such a customer is called a Portal Customer, never a client)'),
      ('public.fn_app_tables', 'Portal clients', 'Portal customers'),
      ('public.fn_company_create', 'Choose client or external organization', 'Choose Portal Customer or external organization'),
      ('public.fn_director_make', 'belong to a Portal Client organization', 'belong to a Portal Customer organization'),
      ('public.fn_director_set_companies', 'Choose Portal Client organizations only', 'Choose Portal Customer organizations only'),
      ('public.fn_make_portal_company', 'Choose client or external organization', 'Choose Portal Customer or external organization'),
      ('public.fn_make_portal_company', 'is already a portal client', 'is already a portal customer'),
      ('public.fn_shipment_add_party', 'Only Portal Clients can share a shipment', 'Only Portal Customers can share a shipment'),
      ('public.fn_upgrade_request', 'is already a portal client', 'is already a portal customer'),
      ('public.trg_invites_admin_roles_super_only', 'belongs to a Portal Client organization', 'belongs to a Portal Customer organization')
  ) v(fn, old, new);
  for m in select distinct fn, old from _msg loop
    select count(*) into seen from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname || '.' || p.proname = m.fn and position(m.old in p.prosrc) > 0;
    if seen = 0 then raise exception 'message not found in %: %', m.fn, m.old; end if;
  end loop;
  for f in
    select p.oid, n.nspname || '.' || p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname || '.' || p.proname in (select fn from _msg)
  loop
    d := pg_get_functiondef(f.oid);
    for m in select old, new from _msg where fn = f.fn order by length(old) desc loop
      d := replace(d, m.old, m.new);
    end loop;
    if d <> pg_get_functiondef(f.oid) then execute d; end if;
  end loop;
end $$;

-- The role of an organization that runs on the portal
update core.org_role_type set label_en = 'Portal customer' where code = 'PCL' and label_en = 'Portal client';

-- Descriptions of tables, views and columns
do $$
declare
  c record;
begin
  for c in
    select n.nspname, k.relname, k.relkind, a.attname, s.description,
      regexp_replace(regexp_replace(regexp_replace(regexp_replace(s.description,
        '\mPortal client', 'Portal customer', 'g'), '\mportal client', 'portal customer', 'g'),
        '\mClient', 'Portal customer', 'g'), '\mclient', 'portal customer', 'g') as new
    from pg_description s
    join pg_class k on k.oid = s.objoid and s.classoid = 'pg_class'::regclass
    join pg_namespace n on n.oid = k.relnamespace
    left join pg_attribute a on a.attrelid = k.oid and a.attnum = s.objsubid and s.objsubid > 0
    where n.nspname in ('public', 'core', 'md', 'goods_services', 'cst', 'audit', 'ops', 'intel')
      and k.relkind in ('r', 'v', 'm', 'p') and s.description ~* '\mclients?\M' and s.description !~* 'oauth|client (id|secret)'
  loop
    if c.attname is not null then
      execute format('comment on column %I.%I.%I is %L', c.nspname, c.relname, c.attname, c.new);
    else
      execute format('comment on %s %I.%I is %L',
        case c.relkind when 'v' then 'view' when 'm' then 'materialized view' else 'table' end, c.nspname, c.relname, c.new);
    end if;
  end loop;
end $$;

-- Names in reference lists
update public.portal_roles set name = replace(replace(name, 'Portal Client', 'Portal Customer'), 'Client', 'Portal Customer')
where name ~ '\mClient\M';
update public.modules set description = replace(description, 'clients', 'customers') where description ~ '\mclients\M';
update md.pct set pct_name = replace(pct_name, 'client', 'customer') where pct_name ~ '\mclient\M';
update md.pty set pty_name = 'Customer' where pty_name = 'Client / customer';
