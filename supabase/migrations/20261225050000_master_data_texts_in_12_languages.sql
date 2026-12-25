-- The names of the Master Data lists were kept in 12 languages; their explanations, families, notes and conditions showed in English
-- on every screen. They now go the way of typed texts: docs/adr/0013-typed-texts-in-12-languages.md. Names of persons, codes and
-- figures are not here.
set local lock_timeout = '3s';

-- 1. The register of fields that are kept in 12 languages
do $do$
declare
  d text := pg_get_functiondef('public.text_fields()'::regprocedure);
  a text := '(''cst.acid'', ''remark'', ''keep'', ''tenant_id'', null)';
  v_new text;
begin
  if position('md.pym'', ''typical_use' in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'public.text_fields is not the version this migration expects'; end if;
  select string_agg(format('(%L, %L, ''keep'', null, null)', 'md.' || l.tbl, f), E',\n    ' order by l.tbl, f) into v_new
    from (values
      ('acc', 'acc_type'),
      ('bty', 'description,site_group'),
      ('cnt', 'region,continent,subregion,capital,languages,weekend'),
      ('coo', 'regime,agreement,agreement_type,parties,issuing_body,validity,notes'),
      ('cur', 'notes'),
      ('doc', 'issued_by,remark,und_name,und_desc,cxd_name,cxd_group'),
      ('flw', 'direction,scope,note,description,starts_at,ends_at,order_name'),
      ('hsc', 'remark'),
      ('icr', 'note'),
      ('inc', 'mot_scope,risk_transfer,cost_transfer,named_place,rule_group,insurance_duty,changed_in_2020,note'),
      ('irl', 'note'),
      ('lty', 'description'),
      ('mot', 'mode,scope,row_type,equ_class,note'),
      ('pay', 'short_name,note'),
      ('pct', 'description'),
      ('pdt', 'description,area,contact_for'),
      ('prf', 'event,description,phase,issued_by'),
      ('pym', 'typical_use,category,paid_when,seller_risk,buyer_risk'),
      ('rtl', 'note'),
      ('set', 'note'),
      ('src', 'description'),
      ('sty', 'description,site_group'),
      ('svc', 'description,stage,paid_to'),
      ('uom', 'uom_class,use,system,conversion,description')) l(tbl, fields), unnest(string_to_array(l.fields, ',')) f;
  execute replace(d, a, a || E',\n    ' || v_new);
end $do$;

-- 2. The triggers of these lists, with the new fields beside the names
do $do$
declare r record;
begin
  for r in select f.tbl, coalesce(max(f.scope), '') scope,
                  string_agg(quote_literal(f.fld || ':' || f.mode || ':' || coalesce(f.ar_fld, '')), ', ' order by f.fld) args,
                  string_agg(quote_ident(f.fld) || coalesce(', ' || quote_ident(f.ar_fld), ''), ', ' order by f.fld) cols,
                  string_agg(quote_literal(f.fld), ', ' order by f.fld) flds, string_agg(quote_ident(f.fld), ', ' order by f.fld) back
             from public.text_fields() f where f.tbl like 'md.%' group by f.tbl loop
    execute format('create or replace trigger trg_80_text_typed after insert or update of %s or delete on %s for each row execute function public.trg_text_typed(%L, %s)',
                   r.cols, r.tbl, r.scope, r.args);
    execute format('create or replace trigger trg_01_text_unchanged before update of %s on %s for each row execute function public.trg_text_unchanged(%s)', r.back, r.tbl, r.flds);
  end loop;
end $do$;

-- 3. What is there already. A text with a full translation in public.name_translations takes that one; the job asks for the others.
do $do$
declare r record; v_pk text;
begin
  for r in select f.* from public.text_fields() f where f.mode = 'keep' and f.tbl like 'md.%'
            and not exists (select 1 from public.record_texts x where x.tbl = f.tbl and x.fld = f.fld) loop
    select string_agg(format('%L, m.%I', a.attname, a.attname), ', ') into v_pk
      from pg_index x join pg_attribute a on a.attrelid = x.indrelid and a.attnum = any (x.indkey) where x.indrelid = r.tbl::regclass and x.indisprimary;
    execute format('insert into public.record_texts (tbl, pk, fld, mode, base, typed, lang, state, en, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko)
      select %L, jsonb_build_object(%s), %L, ''keep'', btrim(m.%I), btrim(m.%I), ''en'',
             case when t.en is null then ''waiting'' else ''done'' end, t.en, t.ar, t.tr, t.fr, t.es, t.zh_cn, t.de, t.hi, t.pt, t.ja, t.ru, t.ko
        from %s m left join public.name_translations t on lower(t.en) = lower(btrim(m.%I))
             and num_nulls(t.ar, t.tr, t.fr, t.es, t.zh_cn, t.de, t.hi, t.pt, t.ja, t.ru, t.ko) = 0
       where public.fn_text_wanted(btrim(m.%I)) on conflict (tbl, pk, fld) do nothing',
      r.tbl, v_pk, r.fld, r.fld, r.fld, r.tbl, r.fld, r.fld);
  end loop;
end $do$;

-- 4. The words of the long list of ports and places: a few words on many thousand rows, so they go where the words of the screens are
insert into public.name_translations (en, kind, source)
select distinct on (lower(w)) w, 'ui', 'pending'
  from (select distinct unnest(array[btrim(unl_type), btrim(airport_size), btrim(port_size), btrim(harbor_type)]) w from md.unl
        union select btrim(sub_type) from md.sub) x
 where public.fn_text_wanted(w) and length(w) <= 200
on conflict do nothing;
