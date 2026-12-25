-- Names and sentences that the app itself keeps in lists (legal topics and changes, history of a workflow, tools, permissions,
-- module descriptions, connections to other services) showed in English on every screen. They now go the way of typed texts:
-- docs/adr/0013-typed-texts-in-12-languages.md. The long legal texts (articles, notes, titles of laws) are not here.
set local lock_timeout = '3s';

-- 1. The register of fields that are kept in 12 languages
do $do$
declare
  d text := pg_get_functiondef('public.text_fields()'::regprocedure);
  a text := '(''cst.acid'', ''remark'', ''keep'', ''tenant_id'', null)';
begin
  if position('workflow_changes' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'public.text_fields is not the version this migration expects'; end if;
  execute replace(d, a, a || ',
    (''public.workflow_changes'', ''summary'', ''keep'', null, null),
    (''public.permissions'', ''name'', ''keep'', null, null),
    (''public.portal_roles'', ''name'', ''keep'', null, null),
    (''public.portal_roles'', ''description'', ''keep'', null, null),
    (''public.unit_types'', ''name'', ''keep'', null, null),
    (''public.modules'', ''name'', ''keep'', null, null),
    (''public.modules'', ''description'', ''keep'', null, null),
    (''public.system_tools'', ''name'', ''keep'', null, null),
    (''public.system_tools'', ''description'', ''keep'', null, null),
    (''public.mdx_tables'', ''title'', ''keep'', ''tenant_id'', null),
    (''public.app_docs'', ''title'', ''keep'', null, null),
    (''public.app_docs'', ''group_title'', ''keep'', null, null),
    (''public.map_places'', ''name'', ''keep'', null, null),
    (''public.aim_legal_topics'', ''title'', ''keep'', null, null),
    (''public.aim_legal_changes'', ''summary'', ''keep'', null, null),
    (''public.aim_legal_deadlines'', ''what'', ''keep'', null, null),
    (''public.aim_legal_updates'', ''title'', ''keep'', null, null),
    (''public.aim_legal_updates'', ''summary'', ''keep'', null, null),
    (''public.aim_legal_signals'', ''claim'', ''keep'', null, null),
    (''public.aim_questions'', ''question'', ''keep'', null, null),
    (''public.aim_legal_glossary'', ''definition'', ''keep'', null, null),
    (''goods_services.origin_scheme'', ''name_en'', ''keep'', null, ''name_ar''),
    (''intel.api_endpoints'', ''endpoint_name'', ''keep'', null, null),
    (''intel.api_endpoints'', ''description'', ''keep'', null, null),
    (''intel.api_providers'', ''description'', ''keep'', null, null),
    (''intel.api_providers'', ''status_note'', ''keep'', null, null)');
end $do$;

-- 2. Their triggers, for what is written from now on
do $do$
declare r record;
begin
  for r in select f.tbl, coalesce(max(f.scope), '') scope,
                  string_agg(quote_literal(f.fld || ':' || f.mode || ':' || coalesce(f.ar_fld, '')), ', ' order by f.fld) args,
                  string_agg(quote_ident(f.fld) || coalesce(', ' || quote_ident(f.ar_fld), ''), ', ' order by f.fld) cols,
                  string_agg(quote_literal(f.fld), ', ' order by f.fld) flds, string_agg(quote_ident(f.fld), ', ' order by f.fld) back
             from public.text_fields() f
            where not exists (select 1 from pg_trigger g where g.tgrelid = f.tbl::regclass and g.tgname = 'trg_80_text_typed') group by f.tbl loop
    execute format('create or replace trigger trg_80_text_typed after insert or update of %s or delete on %s for each row execute function public.trg_text_typed(%L, %s)',
                   r.cols, r.tbl, r.scope, r.args);
    execute format('create or replace trigger trg_01_text_unchanged before update of %s on %s for each row execute function public.trg_text_unchanged(%s)', r.back, r.tbl, r.flds);
  end loop;
end $do$;

-- 3. What is there already. A text with a full translation in public.name_translations takes that one; the job asks for the others.
do $do$
declare r record; v_pk text;
begin
  for r in select f.* from public.text_fields() f where f.mode = 'keep' and coalesce(f.scope, 'tenant_id') = 'tenant_id'
            and not exists (select 1 from public.record_texts x where x.tbl = f.tbl and x.fld = f.fld) loop
    select string_agg(format('%L, m.%I', a.attname, a.attname), ', ') into v_pk
      from pg_index x join pg_attribute a on a.attrelid = x.indrelid and a.attnum = any (x.indkey) where x.indrelid = r.tbl::regclass and x.indisprimary;
    execute format('insert into public.record_texts (tbl, pk, fld, mode, ar_fld, tenant_id, base, typed, lang, state, en, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko)
      select %L, jsonb_build_object(%s), %L, ''keep'', %L, %s, btrim(m.%I), btrim(m.%I), coalesce(public.fn_text_script_lang(m.%I, ''en''), ''en''),
             case when t.en is null then ''waiting'' else ''done'' end, t.en, coalesce(%s, t.ar), t.tr, t.fr, t.es, t.zh_cn, t.de, t.hi, t.pt, t.ja, t.ru, t.ko
        from %s m left join public.name_translations t on lower(t.en) = lower(btrim(m.%I))
             and num_nulls(t.ar, t.tr, t.fr, t.es, t.zh_cn, t.de, t.hi, t.pt, t.ja, t.ru, t.ko) = 0
       where public.fn_text_wanted(btrim(m.%I)) on conflict (tbl, pk, fld) do nothing',
      r.tbl, v_pk, r.fld, r.ar_fld, coalesce('m.' || quote_ident(r.scope), 'null'), r.fld, r.fld, r.fld,
      coalesce('nullif(btrim(m.' || quote_ident(r.ar_fld) || '), '''')', 'null'), r.tbl, r.fld, r.fld);
  end loop;
end $do$;

-- 4. The answers on WhatsApp are written in the language of the person
create or replace function public.fn_wa_user_by_phone(p_phone text) returns jsonb
language sql stable security definer set search_path to 'public'
as $function$
  select jsonb_build_object('user_id', u.id, 'name', u.full_name, 'organization_id', u.tenant_id, 'company', co.legal_name_en, 'language', u.language)
  from public.user_whatsapp w join public.users u on u.id = w.user_id left join core.organizations co on co.organization_id = u.tenant_id
  where w.phone = public.fn_wa_norm(p_phone) and u.is_active and u.removed_at is null
$function$;
