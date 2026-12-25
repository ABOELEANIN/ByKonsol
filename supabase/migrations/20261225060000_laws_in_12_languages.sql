-- The legal library in 12 languages (owner, 25 Dec 2026): titles of laws, the text of the notes, what would confirm a signal or answer a
-- question, and what a run of the researcher found. They go the way of typed texts: docs/adr/0013-typed-texts-in-12-languages.md.
-- The customs places added to the list of ports come with them. The stored English and the official Arabic title stay as they are.
set local lock_timeout = '3s';

-- 1. An English text that quotes some Arabic words is still English: in a long text the letters are counted
create or replace function public.fn_text_script_lang(p text, p_hint text) returns text
language sql immutable set search_path to 'pg_temp'
as $function$
  select case
    when length(p) > 200 and length(regexp_replace(p, '[^A-Za-z]', '', 'g')) > length(p) / 2 then null
    when p ~ '[\u0600-\u06FF]' then 'ar'
    when p ~ '[\u0900-\u097F]' then 'hi'
    when p ~ '[\uAC00-\uD7AF]' then 'ko'
    when p ~ '[\u3040-\u30FF]' then 'ja'
    when p ~ '[\u4E00-\u9FFF]' then case when p_hint = 'ja' then 'ja' else 'zh' end
    when p ~ '[\u0400-\u04FF]' then 'ru' end
$function$;

-- 2. The register of fields that are kept in 12 languages
do $do$
declare
  d text := pg_get_functiondef('public.text_fields()'::regprocedure);
  a text := '(''cst.acid'', ''remark'', ''keep'', ''tenant_id'', null)';
begin
  if position('aim_legal_notes' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'public.text_fields is not the version this migration expects'; end if;
  execute replace(d, a, a || ',
    (''public.aim_legal_registry'', ''title_en'', ''keep'', null, ''title_ar''),
    (''public.aim_legal_notes'', ''body_md'', ''keep'', null, null),
    (''public.aim_legal_signals'', ''would_confirm'', ''keep'', null, null),
    (''public.aim_questions'', ''would_answer'', ''keep'', null, null),
    (''public.aim_runs'', ''summary'', ''keep'', null, null),
    (''md.unl'', ''place_note'', ''keep'', null, null),
    (''md.unl'', ''competent_authority'', ''keep'', null, null),
    (''md.unl'', ''customs_office_type'', ''keep'', null, null)');
end $do$;

-- 3. The triggers of these tables
do $do$
declare r record;
begin
  for r in select f.tbl, coalesce(max(f.scope), '') scope,
                  string_agg(quote_literal(f.fld || ':' || f.mode || ':' || coalesce(f.ar_fld, '')), ', ' order by f.fld) args,
                  string_agg(quote_ident(f.fld) || coalesce(', ' || quote_ident(f.ar_fld), ''), ', ' order by f.fld) cols,
                  string_agg(quote_literal(f.fld), ', ' order by f.fld) flds, string_agg(quote_ident(f.fld), ', ' order by f.fld) back
             from public.text_fields() f where (f.tbl like 'public.aim\_%' or f.tbl = 'md.unl') group by f.tbl loop
    execute format('create or replace trigger trg_80_text_typed after insert or update of %s or delete on %s for each row execute function public.trg_text_typed(%L, %s)',
                   r.cols, r.tbl, r.scope, r.args);
    execute format('create or replace trigger trg_01_text_unchanged before update of %s on %s for each row execute function public.trg_text_unchanged(%s)', r.back, r.tbl, r.flds);
  end loop;
end $do$;

-- 4. What is there already. A text with a full translation in public.name_translations takes that one; the job asks for the others.
do $do$
declare r record; v_pk text;
begin
  for r in select f.* from public.text_fields() f where f.mode = 'keep' and (f.tbl like 'public.aim\_%' or f.tbl = 'md.unl')
            and not exists (select 1 from public.record_texts x where x.tbl = f.tbl and x.fld = f.fld) loop
    select string_agg(format('%L, m.%I', a.attname, a.attname), ', ') into v_pk
      from pg_index x join pg_attribute a on a.attrelid = x.indrelid and a.attnum = any (x.indkey) where x.indrelid = r.tbl::regclass and x.indisprimary;
    execute format('insert into public.record_texts (tbl, pk, fld, mode, ar_fld, base, typed, lang, state, en, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko)
      select %L, jsonb_build_object(%s), %L, ''keep'', %L, btrim(m.%I), btrim(m.%I), ''en'',
             case when t.en is null then ''waiting'' else ''done'' end, t.en, coalesce(%s, t.ar), t.tr, t.fr, t.es, t.zh_cn, t.de, t.hi, t.pt, t.ja, t.ru, t.ko
        from %s m left join public.name_translations t on lower(t.en) = lower(btrim(m.%I))
             and num_nulls(t.ar, t.tr, t.fr, t.es, t.zh_cn, t.de, t.hi, t.pt, t.ja, t.ru, t.ko) = 0
       where public.fn_text_wanted(btrim(m.%I)) on conflict (tbl, pk, fld) do nothing',
      r.tbl, v_pk, r.fld, r.ar_fld, r.fld, r.fld,
      coalesce('nullif(btrim(m.' || quote_ident(r.ar_fld) || '), '''')', 'null'), r.tbl, r.fld, r.fld);
  end loop;
end $do$;

-- 5. The ways of transport of 41,000 ports are 30 different texts: they go where the words of the screens are
insert into public.name_translations (en, kind, source)
select distinct on (lower(btrim(transport_modes))) btrim(transport_modes), 'ui', 'pending' from md.unl where public.fn_text_wanted(btrim(transport_modes))
on conflict do nothing;
