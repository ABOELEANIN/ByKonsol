-- What people type in the new parts of customs, stock and returns, in 12 languages: reasons, conditions, what a permit covers.
-- They go the way of typed texts: docs/adr/0013-typed-texts-in-12-languages.md. The stored texts stay as they are.
set local lock_timeout = '3s';

-- 1. The register of fields that are kept in 12 languages
do $do$
declare
  d text := pg_get_functiondef('public.text_fields()'::regprocedure);
  a text := '(''cst.acid'', ''remark'', ''keep'', ''tenant_id'', null)';
  v_new text; v_tables text[];
begin
  if position(a in d) = 0 then raise exception 'public.text_fields is not the version this migration expects'; end if;
  select string_agg(format('(%L, %L, ''keep'', %L, null)', l.tbl, f.fld, l.scope), E',\n    ' order by l.tbl, f.fld), array_agg(distinct l.tbl)
    into v_new, v_tables
    from (values
      ('cst.acid_exemption', 'tenant_id', 'reason'),
      ('cst.container_early', 'tenant_id', 'reason'),
      ('cst.customs_rule_approval', 'tenant_id', 'ended_why'),
      ('cst.customs_rule_version', 'tenant_id', 'calculation,condition,guarantee,name,retired_why'),
      ('cst.data_check', 'tenant_id', 'why'),
      ('cst.declaration', 'tenant_id', 'manual_reason'),
      ('cst.permit', 'tenant_id', 'covers,ended_why'),
      ('cst.permit_use', 'tenant_id', 'taken_back_why'),
      ('cst.shipment_customs', 'tenant_id', 'rest_reason'),
      ('goods_services.lot_entry', 'organization_uid', 'why'),
      ('ops.release_record', 'tenant_id', 'note'),
      ('ops.shipment_return', 'tenant_id', 'why')) l(tbl, scope, fields), unnest(string_to_array(l.fields, ',')) f(fld)
   where not exists (select 1 from public.text_fields() x where x.tbl = l.tbl and x.fld = f.fld);
  execute replace(d, a, a || E',\n    ' || v_new);
  create temp table new_text_tables on commit drop as select unnest(v_tables) tbl;
end $do$;

-- 2. The triggers of these tables
do $do$
declare r record;
begin
  for r in select f.tbl, coalesce(max(f.scope), '') scope,
                  string_agg(quote_literal(f.fld || ':' || f.mode || ':' || coalesce(f.ar_fld, '')), ', ' order by f.fld) args,
                  string_agg(quote_ident(f.fld) || coalesce(', ' || quote_ident(f.ar_fld), ''), ', ' order by f.fld) cols,
                  string_agg(quote_literal(f.fld), ', ' order by f.fld) flds, string_agg(quote_ident(f.fld), ', ' order by f.fld) back
             from public.text_fields() f where f.tbl in (select t.tbl from new_text_tables t) group by f.tbl loop
    execute format('create or replace trigger trg_80_text_typed after insert or update of %s or delete on %s for each row execute function public.trg_text_typed(%L, %s)',
                   r.cols, r.tbl, r.scope, r.args);
    execute format('create or replace trigger trg_01_text_unchanged before update of %s on %s for each row execute function public.trg_text_unchanged(%s)', r.back, r.tbl, r.flds);
  end loop;
end $do$;

-- 3. What is there already: the job asks for the translations, each text once
do $do$
declare r record; v_pk text;
begin
  for r in select f.* from public.text_fields() f where f.mode = 'keep' and f.tbl in (select t.tbl from new_text_tables t)
            and not exists (select 1 from public.record_texts x where x.tbl = f.tbl and x.fld = f.fld) loop
    select string_agg(format('%L, m.%I', a.attname, a.attname), ', ') into v_pk
      from pg_index x join pg_attribute a on a.attrelid = x.indrelid and a.attnum = any (x.indkey) where x.indrelid = r.tbl::regclass and x.indisprimary;
    execute format('insert into public.record_texts (tbl, pk, fld, mode, base, typed, lang, state, tenant_id)
      select %L, jsonb_build_object(%s), %L, ''keep'', btrim(m.%I), btrim(m.%I), case when public.fn_text_script_lang(btrim(m.%I), ''en'') is null then ''en'' end,
             ''waiting'', %s
        from %s m where public.fn_text_wanted(btrim(m.%I)) on conflict (tbl, pk, fld) do nothing',
      r.tbl, v_pk, r.fld, r.fld, r.fld, r.fld,
      case r.scope when 'tenant_id' then 'm.tenant_id'
                   when 'organization_uid' then '(select l.tenant_id from core.org_tenant_link l where l.org_uid = m.organization_uid limit 1)' else 'null' end,
      r.tbl, r.fld);
  end loop;
end $do$;

select public.fn_app_change_note('Typed texts', 'Reasons and notes that people type in the new parts of customs, permits, customs rules, stock by lot and returns are shown in the language of the reader, in 12 languages. The text stays as it was typed.');
