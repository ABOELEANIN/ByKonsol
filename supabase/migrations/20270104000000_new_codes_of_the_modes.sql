-- New codes of the modes of transport and of their four groups (owner, 1 January 2027; docs/adr/0135).
-- FCL OFCL, LCL OLCL, CNS OCNS, FEX FEXP, FTL IFTL, GRP IGRP, LTL ILTL, DOM DOMT, DEX DEXP. AFR becomes two modes: APAX, by weight on passenger aircraft, and ACAO, with unit load devices on
-- cargo aircraft only. Groups: OFR OFRT, AFR AFRT, IRF IRFT, DRF DRFT. The number of a shipment that has one stays; new numbers name the new code.
-- md.mot also has a mode DRF, which is not the group and stays as it is.
set local lock_timeout = '3s';
set constraints all deferred;
-- the texts below come with their translations, so the job for typed texts is not asked
select set_config('byk.text_job', 'on', true);

create temp table mot_was (was text primary key, now text) on commit drop;
insert into mot_was values ('FCL', 'OFCL'), ('LCL', 'OLCL'), ('CNS', 'OCNS'), ('FEX', 'FEXP'), ('FTL', 'IFTL'), ('GRP', 'IGRP'), ('LTL', 'ILTL'), ('DOM', 'DOMT'), ('DEX', 'DEXP');
-- the nine codes inside a text; the number of a shipment or of an order (LCL-FOU-0034, EZN-FOU-FCL-0076) is no code
create function pg_temp.nine(p text) returns text language plpgsql stable as $$
declare r record;
begin
  for r in select * from mot_was loop p := regexp_replace(p, '(?<![A-Za-z0-9-])' || r.was || '(?![A-Za-z0-9]|-[A-Z]{2,4}-[0-9A-Z]|-[0-9])', r.now, 'g'); end loop;
  return p;
end $$;
-- a list of modes, such as "FCL, AFR": air is two modes now
create function pg_temp.list(p text) returns text language sql stable as $$
  select regexp_replace(regexp_replace(pg_temp.nine(p), '(?<![A-Za-z0-9-])AFR(,\s*)(?=[A-Z])', 'APAX\1ACAO\1', 'g'), '(?<![A-Za-z0-9-])AFR(?![A-Za-z0-9])', case when p ~ ', ' or p !~ ',' then 'APAX, ACAO' else 'APAX,ACAO' end, 'g') $$;
-- the key of a row of md.mot: DOM, DOM-T07, AFR-AKE
create function pg_temp.key(p text) returns text language sql stable as $$
  select case when p in ('AFR', 'AFR-KGM') then replace(p, 'AFR', 'APAX') when p like 'AFR-%' then replace(p, 'AFR-', 'ACAO-')
    else coalesce((select w.now || substr(p, 4) from mot_was w where p = w.was or p like w.was || '-%'), p) end $$;

-- ---------- what the functions compare ----------
do $do$
declare r record; v text; w record; n int;
begin
  -- air, which is two modes now, and the places that need more than another word
  for r in select * from (values
    ('ops.fn_flow_modes(text)', '''AFR''', '''APAX'', ''ACAO'''),
    ('ops.fn_category_of(text, text, boolean)', '''AFR''', '''APAX'''),
    ('ops.fn_equipment(uuid)', '''AFR''', '''APAX'', ''ACAO'''),
    ('ops.fn_categories()', 'array[''OFR'', ''AFR'', ''IRF'', ''DRF'']', 'array[''OFRT'', ''AFRT'', ''IRFT'', ''DRFT'']'),
    ('ops.fn_mot(text)', '^(ftl|ltl|grp)$', '^i?(ftl|ltl|grp)$'),
    ('ops.fn_apply_form(uuid, jsonb, text, uuid)', 'v := upper(v);
        continue when v not in (''FCL''', 'v := ops.fn_mot_said(upper(v));
        continue when v not in (''FCL'''),
    ('ops.trg_leg_load()', 'declare v_said text := upper(trim(new.mode));
begin
', 'declare v_said text;
begin
  -- an older form or a document may still say FCL
  new.mode := ops.fn_mot_said(new.mode); new.load_type := ops.fn_mot_said(new.load_type); v_said := upper(trim(new.mode));
'),
    ('ops.trg_leg_load()', 'v_said = ''AFR'' then ''AIR''', 'v_said in (''APAX'', ''ACAO'') then ''AIR'''),
    ('ops.trg_leg_load()', 'when ''AIR'' then ''AFR''', 'when ''AIR'' then ''APAX'''),
    ('ops.trg_leg_load()', 'case when v_said in (''DOM'', ''DEX'') then v_said', 'case when v_said in (''DOM'', ''DEX'', ''APAX'', ''ACAO'') then v_said'),
    ('ops.fn_ref_next(uuid, text, text)', '[A-Z][A-Z0-9]{2}-', '[A-Z][A-Z0-9]{2,3}-'),
    ('public.fn_wa_match_shipment(uuid, text)', '[A-Z][A-Z0-9]{2}-([0-9]', '[A-Z][A-Z0-9]{2,3}-([0-9]')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    n := (length(v) - length(replace(v, r.was, ''))) / length(r.was);
    if n <> 1 then raise exception '%: % was found % times', r.fn, r.was, n; end if;
    execute replace(v, r.was, r.now);
  end loop;
  -- the nine codes that only have another name
  for r in select p.oid, p.oid::regprocedure::text as fn from pg_proc p join pg_namespace s on s.oid = p.pronamespace
      where p.prokind = 'f' and s.nspname in ('public', 'ops', 'cst', 'md', 'core', 'goods_services') and p.prosrc ~ '["''{,](FCL|LCL|CNS|FEX|FTL|GRP|LTL|DOM|DEX|AFR)["'',}]' loop
    v := pg_get_functiondef(r.oid);
    for w in select * from mot_was loop v := regexp_replace(v, '(["''{,])' || w.was || '(?=["'',}])', '\1' || w.now, 'g'); end loop;
    if v ~ '["''{,]AFR["'',}]' then raise exception '% still says AFR', r.fn; end if;
    execute v;
  end loop;
end $do$;
-- what a document, an older form or a person may still say
create function ops.fn_mot_said(p_mot text) returns text language sql immutable set search_path to '' as $$
  select coalesce(case upper(trim(p_mot)) when 'FCL' then 'OFCL' when 'LCL' then 'OLCL' when 'CNS' then 'OCNS' when 'AFR' then 'APAX' when 'FEX' then 'FEXP'
    when 'FTL' then 'IFTL' when 'GRP' then 'IGRP' when 'LTL' then 'ILTL' when 'DOM' then 'DOMT' when 'DEX' then 'DEXP' end, p_mot) $$;
comment on function ops.fn_mot_said(text) is 'The code of a mode of transport (md.mot) from what was said: FCL is OFCL; AFR is APAX. Any other text comes back as it was.';
revoke all on function ops.fn_mot_said(text) from public, anon;
grant execute on function ops.fn_mot_said(text) to authenticated, service_role;

-- ---------- Master Data ----------
update md.mtc c set mtc_code = c.mtc_code || 'T', row_key = c.row_key || 'T' where c.mtc_code in ('OFR', 'AFR', 'IRF', 'DRF');
update public.record_texts r set pk = jsonb_set(r.pk, '{row_key}', to_jsonb(r.pk ->> 'row_key' || 'T')) where r.tbl = 'md.mtc' and r.pk ->> 'row_key' in ('OFR', 'AFR', 'IRF', 'DRF');
update public.record_texts r set pk = jsonb_set(r.pk, '{row_key}', to_jsonb(pg_temp.key(r.pk ->> 'row_key'))) where r.tbl = 'md.mot' and pg_temp.key(r.pk ->> 'row_key') <> r.pk ->> 'row_key';
update md.mot m set mot_code = pg_temp.key(m.mot_code), row_key = pg_temp.key(m.row_key), part_of = pg_temp.key(m.part_of),
    parent_mot = case when m.parent_mot = 'AFR' then case when m.mot_code = 'AFR-KGM' then 'APAX' else 'ACAO' end else pg_temp.key(m.parent_mot) end,
    applies_to_mot = case when m.parent_mot = 'AFR' and m.mot_code <> 'AFR-KGM' then replace(m.applies_to_mot, 'AFR', 'ACAO') when m.mot_code = 'AFR-KGM' then 'APAX, ACAO, FEXP, DEXP' else pg_temp.nine(m.applies_to_mot) end
  where pg_temp.key(m.mot_code) <> m.mot_code;
update md.mot m set mot_name_tr = pg_temp.nine(m.mot_name_tr), mot_name_ru = pg_temp.nine(m.mot_name_ru) where pg_temp.nine(concat(m.mot_name_tr, m.mot_name_ru)) <> concat(m.mot_name_tr, m.mot_name_ru);
insert into md.mot select (jsonb_populate_record(null::md.mot, to_jsonb(m) || jsonb_build_object('mot_code', 'ACAO', 'row_key', 'ACAO', 'updated_at', now(), 'mot_name', 'Air Freight, Cargo Aircraft Only',
    'mot_name_ar', 'شحن جوي على طائرات الشحن فقط', 'mot_name_tr', 'Hava kargo, yalnızca kargo uçağı', 'mot_name_fr', 'Fret aérien, avion-cargo uniquement', 'mot_name_es', 'Carga aérea, solo avión de carga',
    'mot_name_zh', '空运，仅限货机', 'mot_name_de', 'Luftfracht, nur Frachtflugzeug', 'mot_name_hi', 'हवाई माल, केवल मालवाहक विमान', 'mot_name_pt', 'Carga aérea, somente avião cargueiro',
    'mot_name_ja', '航空貨物、貨物機のみ', 'mot_name_ru', 'Авиагрузы, только грузовой самолёт', 'mot_name_ko', '항공 화물, 화물기 전용'))).* from md.mot m where m.mot_code = 'APAX';
update md.mot set mot_name = 'Air Freight, Passenger Aircraft', mot_name_ar = 'شحن جوي على طائرات الركاب', mot_name_tr = 'Hava kargo, yolcu uçağı', mot_name_fr = 'Fret aérien, avion passagers', mot_name_es = 'Carga aérea, avión de pasajeros',
    mot_name_zh = '空运，客机', mot_name_de = 'Luftfracht, Passagierflugzeug', mot_name_hi = 'हवाई माल, यात्री विमान', mot_name_pt = 'Carga aérea, avião de passageiros', mot_name_ja = '航空貨物、旅客機',
    mot_name_ru = 'Авиагрузы, пассажирский самолёт', mot_name_ko = '항공 화물, 여객기' where mot_code = 'APAX';
-- a rule of the Incoterms for air is one for each of the two modes
create function pg_temp.rule(p text, p_air text) returns text language sql stable as $$ select regexp_replace(p, '-[A-Z]{3}$', '-' || case when p ~ '-AFR$' then p_air else pg_temp.key(right(p, 3)) end) $$;
update public.record_texts r set pk = jsonb_set(r.pk, '{row_key}', to_jsonb(pg_temp.rule(r.pk ->> 'row_key', 'APAX'))) where r.tbl = 'md.icr' and pg_temp.rule(r.pk ->> 'row_key', 'APAX') <> r.pk ->> 'row_key';
update md.icr c set icr_code = pg_temp.rule(c.icr_code, 'APAX'), row_key = pg_temp.rule(c.row_key, 'APAX'), mot_code = pg_temp.key(c.mot_code) where pg_temp.key(c.mot_code) <> c.mot_code;
insert into md.icr select (jsonb_populate_record(null::md.icr, to_jsonb(c) || jsonb_build_object('icr_code', regexp_replace(c.icr_code, 'APAX$', 'ACAO'), 'row_key', regexp_replace(c.row_key, 'APAX$', 'ACAO'), 'mot_code', 'ACAO', 'updated_at', now()))).* from md.icr c where c.mot_code = 'APAX';
insert into public.record_texts (tbl, pk, fld, mode, ar_fld, tenant_id, base, typed, lang, state, en, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko)
  select r.tbl, jsonb_set(r.pk, '{row_key}', to_jsonb(regexp_replace(r.pk ->> 'row_key', 'APAX$', 'ACAO'))), r.fld, r.mode, r.ar_fld, r.tenant_id, r.base, r.typed, r.lang, r.state, r.en, r.ar, r.tr, r.fr, r.es, r.zh, r.de, r.hi, r.pt, r.ja, r.ru, r.ko
    from public.record_texts r where r.gone_at is null and (r.tbl = 'md.icr' and r.pk ->> 'row_key' like '%-APAX' or r.tbl = 'md.mot' and r.pk ->> 'row_key' = 'APAX');
update md.flw f set allowed_mot = pg_temp.list(f.allowed_mot) where pg_temp.list(f.allowed_mot) <> f.allowed_mot;
update md.doc d set aci_mot = pg_temp.list(d.aci_mot), applies_to_mot = pg_temp.list(d.applies_to_mot) where pg_temp.list(concat_ws('|', d.aci_mot, d.applies_to_mot)) <> concat_ws('|', d.aci_mot, d.applies_to_mot);

-- ---------- what each place of UN/LOCODE offers: one column for each mode ----------
alter table md.unl rename column afr to apax;
alter table md.unl rename column dex to dexp;
alter table md.unl rename column fex to fexp;
alter table md.unl rename column ftl to iftl;
alter table md.unl rename column ltl to iltl;
alter table md.unl rename column cns to ocns;
alter table md.unl rename column fcl to ofcl;
alter table md.unl rename column lcl to olcl;
alter table md.unl add column acao boolean;
comment on column md.unl.apax is 'Air freight on passenger aircraft';
comment on column md.unl.acao is 'Air freight on cargo aircraft only';
update md.unl u set acao = u.apax where u.apax;
do $do$
declare d text := pg_get_functiondef('public.fn_map_port_info(text, text)'::regprocedure); a text := '(''fcl'', u.fcl), (''lcl'', u.lcl), (''afr'', u.afr), (''ftl'', u.ftl)'; v text;
begin
  if position(a in d) = 0 then raise exception 'public.fn_map_port_info was written anew'; end if;
  execute replace(d, a, '(''fcl'', u.ofcl), (''lcl'', u.olcl), (''afr'', u.apax or u.acao), (''ftl'', u.iftl)');
  -- the lists of Master Data show a column by its name; this also builds the view public.mdx_rows again
  update public.mdx_tables t set cols = (select jsonb_agg(c.v order by c.n, c.m) from (
      select case x.v ->> 'n' when 'AFR' then jsonb_set(x.v, '{n}', '"APAX"') else coalesce((select jsonb_set(x.v, '{n}', to_jsonb(w.now)) from mot_was w where w.was = x.v ->> 'n'), x.v) end as v, x.n, 1 as m from jsonb_array_elements(t.cols) with ordinality x (v, n)
      union all select jsonb_set(x.v, '{n}', '"ACAO"'), x.n, 2 from jsonb_array_elements(t.cols) with ordinality x (v, n) where x.v ->> 'n' = 'AFR') c) where t.code = 'UNL';
  -- a database built from the files has no rows in public.mdx_tables, so there the view gets the same here
  v := pg_get_viewdef('public.mdx_rows'::regclass);
  if not exists (select 1 from public.mdx_tables where code = 'UNL') and v ~ '''AFR''' then
    v := replace(v, '''AFR''', '''APAX''');
    v := regexp_replace(v, '''(FCL|LCL|CNS|FEX|FTL|LTL|DEX)'',(\s+CASE\s+WHEN unl\.)', '''#\1'',\2', 'g');
    v := replace(replace(replace(replace(replace(replace(replace(v, '#FCL', 'OFCL'), '#LCL', 'OLCL'), '#CNS', 'OCNS'), '#FEX', 'FEXP'), '#FTL', 'IFTL'), '#LTL', 'ILTL'), '#DEX', 'DEXP');
    v := replace(v, '''OLCL'',', '''ACAO'', case when unl.acao then ''Y'' when not unl.acao then ''N'' end, ''OLCL'',');
    execute 'create or replace view public.mdx_rows as ' || v;
  end if;
end $do$;
update public.ui_table_layouts l set pref = (select replace(x.p, '"AFR":', '"APAX":')::jsonb from (select regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(l.pref::text,
    '"FCL":', '"OFCL":'), '"LCL":', '"OLCL":'), '"CNS":', '"OCNS":'), '"FEX":', '"FEXP":'), '"FTL":', '"IFTL":'), '"LTL":', '"ILTL":'), '"DEX":', '"DEXP":') as p) x) where l.pref::text like '%"SEAPORT"%';

-- ---------- equipment, tenders, prices, providers ----------
alter table ops.tender_type drop constraint tender_type_freight;
update ops.freight_type f set mot_code = case when f.mot_code <> 'AFR' then pg_temp.key(f.mot_code) when f.basis = 'ULD' then 'ACAO' else 'APAX' end where pg_temp.key(f.mot_code) <> f.mot_code;
update ops.tender_type t set mot_code = case when t.mot_code <> 'AFR' then pg_temp.key(t.mot_code) when t.code like 'UL%' then 'ACAO' else 'APAX' end where pg_temp.key(t.mot_code) <> t.mot_code;
alter table ops.tender_type add constraint tender_type_freight foreign key (mot_code, code) references ops.freight_type (mot_code, code);
update ops.provider_mode p set mot_code = pg_temp.key(p.mot_code) where pg_temp.key(p.mot_code) <> p.mot_code;
insert into ops.provider_mode select (jsonb_populate_record(null::ops.provider_mode, to_jsonb(p) || '{"mot_code": "ACAO"}')).* from ops.provider_mode p where p.mot_code = 'APAX';
update ops.contract_price c set mot_codes = (select array_agg(x.m order by x.m) from (select case when u.m = 'AFR' and c.freight_code like 'UL%' then 'ACAO' else pg_temp.key(u.m) end as m from unnest(c.mot_codes) u (m)
    union select 'ACAO' from unnest(c.mot_codes) u (m) where u.m = 'AFR' and coalesce(c.freight_code, '') !~ 'KGM$') x)
  where c.mot_codes && array['AFR', 'FCL', 'LCL', 'CNS', 'FEX', 'FTL', 'GRP', 'LTL', 'DOM', 'DEX'];
update ops.party_route p set mot_code = pg_temp.key(p.mot_code) where pg_temp.key(p.mot_code) <> p.mot_code;

-- ---------- shipments ----------
-- by air: one with a unit load device is ACAO, any other APAX
create temp table air on commit drop as select s.id, case when exists (select 1 from ops.fn_equipment(s.id) e where e.code like 'UL%')
    or exists (select 1 from ops.consignment_unit u where u.shipment_id = s.id and u.unit_type = 'ULD')
    or exists (select 1 from ops.load_request q join ops.load_equipment e on e.load_id = q.load_id where q.request_id = s.id and e.code like 'UL%') then 'ACAO' else 'APAX' end as mot
  from public.shipments s where s.mot_code = 'AFR';
alter table ops.leg drop constraint leg_load_type_check;
update ops.leg l set load_type = pg_temp.key(l.load_type) where pg_temp.key(l.load_type) <> l.load_type;
alter table ops.leg add constraint leg_load_type_check check (load_type is null or load_type in ('OFCL', 'OLCL', 'OCNS') and coalesce(mode, '') = 'SEA' or load_type in ('IFTL', 'ILTL', 'IGRP') and coalesce(mode, '') = 'LAND');
alter table public.shipments disable trigger zz_learn;
update public.shipments s set mot_code = coalesce((select a.mot from air a where a.id = s.id), pg_temp.key(s.mot_code)), description = pg_temp.nine(s.description)
  where pg_temp.key(s.mot_code) <> s.mot_code or pg_temp.nine(s.description) <> s.description;
alter table public.shipments enable trigger zz_learn;
alter table public.quotations disable trigger zz_learn;
update public.quotations q set mode_of_transport = case when q.mode_of_transport = 'AFR' and q.freight_code like 'UL%' then 'ACAO' else pg_temp.key(q.mode_of_transport) end where pg_temp.key(q.mode_of_transport) <> q.mode_of_transport;
alter table public.quotations enable trigger zz_learn;

-- ---------- texts of records ----------
update public.purchase_orders o set notes = pg_temp.nine(o.notes) where pg_temp.nine(o.notes) <> o.notes;
update public.sales_orders o set notes = pg_temp.nine(o.notes) where pg_temp.nine(o.notes) <> o.notes;
update cst.declaration d set remark = pg_temp.nine(d.remark) where pg_temp.nine(d.remark) <> d.remark;
update ops.contract c set note = pg_temp.nine(c.note), contract_no = regexp_replace(c.contract_no, '^STD-FCL-', 'STD-OFCL-') where c.contract_no like 'STD-FCL-%' or pg_temp.nine(c.note) <> c.note;
update public.record_texts r set base = pg_temp.nine(r.base), typed = pg_temp.nine(r.typed), en = pg_temp.nine(r.en), ar = pg_temp.nine(r.ar), tr = pg_temp.nine(r.tr), fr = pg_temp.nine(r.fr), es = pg_temp.nine(r.es), zh = pg_temp.nine(r.zh),
    de = pg_temp.nine(r.de), hi = pg_temp.nine(r.hi), pt = pg_temp.nine(r.pt), ja = pg_temp.nine(r.ja), ru = pg_temp.nine(r.ru), ko = pg_temp.nine(r.ko)
  where r.tbl in ('public.shipments', 'public.purchase_orders', 'public.sales_orders', 'cst.declaration', 'ops.contract') and r.base ~ '(?<![A-Za-z0-9-])(FCL|LCL|CNS|FTL|GRP|LTL)(?![A-Za-z0-9-])';
update public.name_translations t set en = pg_temp.nine(t.en), ar = pg_temp.nine(t.ar), tr = pg_temp.nine(t.tr), fr = pg_temp.nine(t.fr), es = pg_temp.nine(t.es), zh_cn = pg_temp.nine(t.zh_cn),
    de = pg_temp.nine(t.de), hi = pg_temp.nine(t.hi), pt = pg_temp.nine(t.pt), ja = pg_temp.nine(t.ja), ru = pg_temp.nine(t.ru), ko = pg_temp.nine(t.ko)
  where concat_ws('|', t.en, t.ar, t.tr, t.fr, t.es, t.zh_cn, t.de, t.hi, t.pt, t.ja, t.ru, t.ko) ~ '(?<![A-Za-z0-9-])(FCL|LCL|CNS|FTL|GRP|LTL)(?![A-Za-z0-9-])';
update public.system_tools t set fields = replace(t.fields::text, '"LCL"', '"OLCL"')::jsonb where t.fields::text like '%"LCL"%';
-- what a visitor of the demo changed and a reset puts back
create function pg_temp.demo(p jsonb) returns jsonb language plpgsql stable as $$
declare v text := replace(p::text, '"AFR"', '"APAX"'); r record;
begin
  for r in select * from mot_was loop v := replace(v, '"' || r.was || '"', '"' || r.now || '"'); end loop;
  return v::jsonb;
end $$;
update core.demo_change c set old_row = pg_temp.demo(c.old_row), new_row = pg_temp.demo(c.new_row)
  where c.table_name in ('public.shipments', 'public.quotations', 'ops.leg', 'ops.party_route', 'ops.tender_type', 'ops.provider_mode', 'ops.contract_price') and concat(c.old_row, c.new_row) ~ '"(AFR|FCL|LCL|CNS|FEX|FTL|GRP|LTL|DOM|DEX)"';

-- ---------- the documentation in the app ----------
create function pg_temp.doc(p text) returns text language sql stable as $$
  select regexp_replace(regexp_replace(regexp_replace(pg_temp.list(regexp_replace(x.p, '(ULDs?[^.<]{0,40})\mAFR\M', '\1ACAO', 'g')), '(-(FIN|FOU)-)FCL(?=-)', '\1OFCL', 'g'), '(-(LIN|LOU)-)DOM(?=-)', '\1DOMT', 'g'), '\m(OFR|IRF|DRF)\M', '\1T', 'g')
  from (select regexp_replace(p, '(\mOFR\M.{0,80}?)\mAFR\M', '\1AFRT', 'g') as p) x $$;
create temp table mot_doc on commit drop as select s.id, s.heading, s.body from public.app_doc_sections s where pg_temp.doc(s.heading || s.body) <> s.heading || s.body;
update public.app_doc_sections s set heading = pg_temp.doc(s.heading), body = pg_temp.doc(s.body) from mot_doc d where d.id = s.id;
update public.app_doc_section_i18n i set heading = pg_temp.doc(i.heading), body = pg_temp.doc(i.body), src_md5 = case when i.src_md5 = md5(d.heading || d.body) then md5(s.heading || s.body) else i.src_md5 end
  from mot_doc d join public.app_doc_sections s on s.id = d.id where i.section_id = d.id;

select set_config('byk.text_job', '', true);
select public.fn_app_change_note('Shipments', 'The modes of transport have new codes on every page: OFCL, OLCL and OCNS by sea, FEXP by express, IFTL, IGRP and ILTL by road abroad, DOMT and DEXP on the mainland. Air freight is two modes: APAX on passenger aircraft, by weight, and ACAO on cargo aircraft only, with unit load devices. The four groups are OFRT, AFRT, IRFT and DRFT. Shipments that have a number keep it.');
