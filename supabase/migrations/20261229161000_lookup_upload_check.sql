-- A value that an uploaded file puts into a lookup column must be in the list of that column. What the person may not see, such as a
-- record of another organization, gets the same answer as a value that does not exist.
set local lock_timeout = '3s';

-- The lookup columns of an organization that the rows fill in, with each different value once: {"X_PORT": {"label": "Port",
-- "codes": {"egaly": "EGALY", "NOPE": null}}}. null: not in the list. It asks public.fn_column_lookup, so the same rules hold as on the screen.
create function public.fn_lookup_codes(p_tenant uuid, p_target text, p_rows jsonb) returns jsonb
language sql stable set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(jsonb_object_agg(x.name, jsonb_build_object('label', x.label, 'codes', x.codes)), '{}') from (
    select v.name, v.label, jsonb_object_agg(v.val, coalesce(
             (select l.row_key from public.fn_column_lookup(v.id, p_key => btrim(v.val), p_limit => 1) l),
             (select l.row_key from public.fn_column_lookup(v.id, p_key => upper(btrim(v.val)), p_limit => 1) l where upper(btrim(v.val)) <> btrim(v.val)))) as codes
      from (select distinct c.id, c.label, n.name, r.value ->> n.name as val
              from public.organization_columns c
              -- a workbook of goods may name the column without its X_, as goods_services.attrs_from_mdx reads it
              cross join lateral (select c.col_key as name union select substr(c.col_key, 3) where p_target = 'ITM') n
              cross join lateral jsonb_array_elements(p_rows) r
             where c.tenant_id = p_tenant and c.target = p_target and c.col_type = 'lookup' and not c.archived
               and btrim(coalesce(r.value ->> n.name, '')) <> '') v
     group by v.name, v.label) x
$function$;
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
