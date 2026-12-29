-- A value that an uploaded file puts into a lookup column must be in the list of that column. What the person may not see, such as a
-- record of another organization, gets the same answer as a value that does not exist.
set local lock_timeout = '3s';

-- Which of these values are codes of the list of one column, all in one question: a file brings hundreds. It runs with the rights of the
-- owner of the function, as public.fn_column_lookup_own and public.mdx_lookup do, and checks the person as they do. Goods are not
-- answered here: their own row rules decide, in public.fn_column_lookup.
create function public.fn_column_codes(p_column uuid, p_values text[]) returns table (val text, row_key text)
language plpgsql stable security definer set search_path to 'public', 'pg_temp'
as $function$
declare c record; t public.mdx_tables; b text;
begin
  select o.tenant_id, s.code, s.own into c from public.organization_columns o
    join public.fn_column_sources() s on s.code = o.options ->> 'table' and s.code <> 'ITM'
   where o.id = p_column and o.col_type = 'lookup' and not o.archived
     and (o.tenant_id = public.current_tenant_id() or public.is_platform_admin() or o.tenant_id = any (coalesce(public.fn_director_companies(), '{}'::uuid[])));
  if not found then return; end if;
  select * into t from public.mdx_tables m where m.code = c.code and m.tenant_id is null;
  if not found or not coalesce(public.mdx_can_see(t), false) or coalesce(public.mdx_level(t), 'N') = 'N' then return; end if;
  b := public.mdx_branch_sql(t.id);
  if b is null then return; end if;
  -- the two long lists are read by their index
  if c.code = 'UNL' then b := b || ' where unl.row_key = any ($1) or unl.unl_code = any ($1)';
  elsif c.code = 'HSC' then b := b || ' where hsc.row_key = any ($1) or hsc.hsc_code = any ($1)'; end if;
  return query execute format($q$
    select distinct on (v.val) v.val, r.row_key::text from (%s) r
      join lateral (select r.row_key::text as val union select r.data ->> $5) v on v.val = any ($1)
     where case when $2 then r.tenant_id = $3 else $4 in ('F', 'R', 'O') and $6 = 'portal' or $4 = 'RO' and r.tenant_id = public.current_tenant_id() or $4 = 'A' end
       and ($4 <> 'A' or (not $2 and public.current_tenant_id() = any (r.assigned_tenants))
            or (r.tenant_id = public.current_tenant_id() and (select u.department_id from public.users u where u.id = public.fn_me()) = any (r.assigned_departments)))
     order by v.val, (r.row_key = v.val) desc, r.row_key$q$, b)
  using p_values, c.own, c.tenant_id, public.mdx_level(t), t.key_cols[1], t.scope::text;
end $function$;
revoke all on function public.fn_column_codes(uuid, text[]) from public, anon;
grant execute on function public.fn_column_codes(uuid, text[]) to authenticated, service_role;

-- The lookup columns of an organization that the rows fill in, with each different value once: {"X_PORT": {"label": "Port",
-- "codes": {"egaly": "EGALY", "NOPE": null}}}. null: not in the list.
create function public.fn_lookup_codes(p_tenant uuid, p_target text, p_rows jsonb) returns jsonb
language plpgsql stable set search_path to 'public', 'pg_temp'
as $function$
declare c record; v_vals text[]; v_keys text[]; v_found jsonb; res jsonb := '{}';
begin
  for c in select o.id, o.label, o.options ->> 'table' as source, n.name from public.organization_columns o
             -- a workbook of goods may name the column without its X_, as goods_services.attrs_from_mdx reads it
             cross join lateral (select o.col_key as name union select substr(o.col_key, 3) where p_target = 'ITM') n
            where o.tenant_id = p_tenant and o.target = p_target and o.col_type = 'lookup' and not o.archived loop
    v_vals := array(select distinct r.value ->> c.name from jsonb_array_elements(p_rows) r where btrim(coalesce(r.value ->> c.name, '')) <> '');
    continue when v_vals = '{}';
    v_keys := array(select btrim(v) from unnest(v_vals) v union select upper(btrim(v)) from unnest(v_vals) v);
    if c.source = 'ITM' then
      select jsonb_object_agg(k, l.row_key) into v_found from unnest(v_keys) k cross join lateral public.fn_column_lookup(c.id, p_key => k, p_limit => 1) l;
    else
      select jsonb_object_agg(l.val, l.row_key) into v_found from public.fn_column_codes(c.id, v_keys) l;
    end if;
    res := res || jsonb_build_object(c.name, jsonb_build_object('label', c.label, 'codes',
      (select jsonb_object_agg(v, coalesce(v_found ->> btrim(v), v_found ->> upper(btrim(v)))) from unnest(v_vals) v)));
  end loop;
  return res;
end $function$;
revoke all on function public.fn_lookup_codes(uuid, text, jsonb) from public, anon;
grant execute on function public.fn_lookup_codes(uuid, text, jsonb) to authenticated, service_role;

-- One row with the codes as the lists write them. A value that is not in its list is refused, unless the record has it already.
create function public.fn_lookup_fit(p_codes jsonb, p_new jsonb, p_old jsonb) returns jsonb
language plpgsql immutable set search_path to 'public', 'pg_temp'
as $function$
declare k text; c jsonb; v text;
begin
  for k, c in select key, value from jsonb_each(p_codes) loop
    v := p_new ->> k;
    if btrim(coalesce(v, '')) = '' or v = p_old ->> k then continue; end if;
    if c -> 'codes' ->> v is null then
      raise exception 'Column %: % is not in the list of this column. Write a code from the list.', c ->> 'label', v using errcode = '23514';
    end if;
    p_new := p_new || jsonb_build_object(k, c -> 'codes' ->> v);
  end loop;
  return p_new;
end $function$;
revoke all on function public.fn_lookup_fit(jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.fn_lookup_fit(jsonb, jsonb, jsonb) to authenticated, service_role;

-- The three functions that take the rows of a file ask before they save.
do $$
declare
  f regprocedure;
  was text;
  now_ text;
  change text[];
begin
  foreach change slice 1 in array array[
    ['public.fn_items_import(uuid,jsonb)', $a$res jsonb := '[]';$a$, $b$res jsonb := '[]'; v_codes jsonb;$b$],
    ['public.fn_items_import(uuid,jsonb)', $a$  perform goods_services.ensure_item_types(v_co);$a$,
     $b$  perform goods_services.ensure_item_types(v_co);
  v_codes := public.fn_lookup_codes(core.tenant_of(v_co), 'ITM', (select coalesce(jsonb_agg(x -> 'attrs'), '[]') from jsonb_array_elements(p_items) x where jsonb_typeof(x -> 'attrs') = 'object'));$b$],
    ['public.fn_items_import(uuid,jsonb)', $a$      if not found then
        perform public.fn_item_save$a$,
     $b$      if e ? 'attrs' then e := e || jsonb_build_object('attrs', public.fn_lookup_fit(v_codes, e -> 'attrs', cur.attrs)); end if;
      if cur.item_code is null then
        perform public.fn_item_save$b$],
    ['public.fn_locations_import(uuid,jsonb)', $a$res jsonb := '[]';$a$, $b$res jsonb := '[]'; v_codes jsonb;$b$],
    ['public.fn_locations_import(uuid,jsonb)', $a$Send up to 200 rows at a time'; end if;$a$,
     $b$Send up to 200 rows at a time'; end if;
  v_codes := public.fn_lookup_codes(v_t, 'LOC', p_rows);$b$],
    ['public.fn_locations_import(uuid,jsonb)', $a$      perform public.mdx_upsert_row($a$,
     $b$      e := public.fn_lookup_fit(v_codes, e, v_old);
      perform public.mdx_upsert_row($b$],
    -- one port by its code is read alone, as an HS code is: showing a chosen port took half a second
    ['public.mdx_lookup(text,text,text,text,text,integer,text)', $a$  elsif t.code = 'HSC' and q is not null then$a$,
     $b$  elsif t.code = 'UNL' and p_key is not null and coalesce(p_once, '') = '' then b := b || ' where unl.row_key = $6 or unl.unl_code = $6';
  elsif t.code = 'HSC' and q is not null then$b$],
    ['public.mdx_import(jsonb,jsonb,uuid)', $a$v_tenant uuid; n int;$a$, $b$v_tenant uuid; n int; v_codes jsonb; v_wrong record;$b$],
    ['public.mdx_import(jsonb,jsonb,uuid)', $a$  insert into public.mdx_rows ($a$,
     $b$  v_codes := public.fn_lookup_codes(v_tenant, p_def->>'code', (select coalesce(jsonb_agg(r->'d'), '[]') from jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) r));
  if exists (select 1 from jsonb_each(v_codes) c, jsonb_each(c.value->'codes') x where x.value = 'null') then
    -- what a row holds already stays allowed, also when it has left the list since
    select x.*, count(*) over () as all_ into v_wrong from (
      select r.value->>'k' as k, c.value->>'label' as label, r.value->'d'->>c.key as val
        from jsonb_array_elements(p_rows) r cross join jsonb_each(v_codes) c
        left join public.mdx_rows o on o.table_id = v_id and o.tenant_id = v_tenant and o.row_key = r.value->>'k'
       where coalesce(r.value->>'k','') <> '' and btrim(coalesce(r.value->'d'->>c.key, '')) <> '' and c.value->'codes'->>(r.value->'d'->>c.key) is null
         and r.value->'d'->>c.key is distinct from coalesce(o.data->>c.key, o.data->>('X_' || c.key))) x
     order by 1, 2 limit 1;
    if found then
      raise exception 'Row %, column %: % is not in the list of this column. Values that are not in a list: %. Write codes from the lists and import again.', v_wrong.k, v_wrong.label, v_wrong.val, v_wrong.all_ using errcode = '23514';
    end if;
  end if;
  if v_codes <> '{}' then
    p_rows := (select jsonb_agg(r.value || jsonb_build_object('d', r.value->'d' || coalesce((select jsonb_object_agg(c.key, c.value->'codes'->>(r.value->'d'->>c.key))
                 from jsonb_each(v_codes) c where c.value->'codes'->>(r.value->'d'->>c.key) is not null), '{}'))) from jsonb_array_elements(p_rows) r);
  end if;
  insert into public.mdx_rows ($b$]
  ] loop
    f := change[1]::regprocedure;
    was := pg_get_functiondef(f);
    now_ := replace(was, change[2], change[3]);
    if now_ = was then raise exception 'the place to change is not in %', f; end if;
    execute now_;
  end loop;
end $$;

select public.fn_app_change_note('Own columns', 'A value that an uploaded Excel file puts into a column of the type Lookup must be a code from the list of that column. A row of goods and services or of locations and sites with another value is not uploaded, and the window names the row, the column and the value; the other rows go in. The import of Master Data by the Portal Super Admin stops in the same way. A code of another organization gets the same answer as a code that does not exist.');
