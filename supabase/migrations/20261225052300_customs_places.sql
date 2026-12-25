-- Ports and customs places for the V6.0 customs programme: 15 more columns on the UN/LOCODE list (md.unl), one row per place, no second table.
-- Fills the Egyptian customs offices, crossings and free zones, adds 12 places the UN does not list (own codes end in 1) and corrects the
-- governorate of 5 Egyptian places. Empty = not confirmed at a source. Sources, read in December 2026, are named row by row in SOURCE_REF.
set local lock_timeout = '3s';

-- 1. Filled from the functions of the place while the columns are added, so that 41,000 rows need no update (and no change log lines).
do $do$
declare g constant text := 'case when seaport or airport or waterway or cross_border or dryport or rail_terminal then true end';
begin
  if exists (select 1 from information_schema.columns where table_schema = 'md' and table_name = 'unl' and column_name = 'loading') then return; end if;
  execute format($q$alter table md.unl
    add column loading boolean generated always as (%1$s) stored,
    add column discharge boolean generated always as (%1$s) stored,
    add column transport_modes text generated always as (nullif(ltrim(
      case when seaport then ', Sea' else '' end || case when airport then ', Air' else '' end ||
      case when waterway then ', Inland waterway' else '' end || case when rail_terminal then ', Rail' else '' end ||
      case when road_terminal or cross_border or dryport then ', Road' else '' end, ', '), '')) stored$q$, g);
  alter table md.unl alter column loading drop expression, alter column discharge drop expression, alter column transport_modes drop expression;
end $do$;

-- 2. The other columns: column after which they stand, name, type, explanation
create temp table new_col (i serial, after text, n text, t text, c text) on commit drop;
insert into new_col (after, n, t, c) values
  ('UNL_NAME', 'NAME_AR', 'text', 'Name in Arabic. Filled for the places of Egypt.'),
  ('TIME_ZONE', 'CUSTOMS_OFFICE', 'yesno', 'Yes = the Egyptian Customs Authority works at the place, confirmed at the source in SOURCE_REF. Empty = not confirmed, never "no".'),
  ('TIME_ZONE', 'CUSTOMS_OFFICE_TYPE', 'text', 'Seaport, Airport, Dry port, Land border, Free Zone, Economic Zone or Inland.'),
  ('TIME_ZONE', 'CUSTOMS_OFFICE_CODE', 'text', 'Official code of the customs office. Empty = no official source was found.'),
  ('TIME_ZONE', 'COMPETENT_AUTHORITY', 'text', 'Authorities that run the place: customs first, then the port, zone or airport authority.'),
  ('TIME_ZONE', 'TRANSPORT_MODES', 'text', 'Ways in which goods reach the place, from the functions of the place (seaport, airport and so on).'),
  ('TIME_ZONE', 'IMPORT_FILING', 'yesno', 'Yes = import declarations are handled there. Empty = not confirmed.'),
  ('TIME_ZONE', 'EXPORT_FILING', 'yesno', 'Yes = export declarations are handled there. Empty = not confirmed.'),
  ('TIME_ZONE', 'LOADING', 'yesno', 'Yes = goods can be loaded on the main transport there. Filled from the functions of the place. Empty = not confirmed.'),
  ('TIME_ZONE', 'DISCHARGE', 'yesno', 'Yes = goods can be unloaded from the main transport there. Filled from the functions of the place. Empty = not confirmed.'),
  ('TIME_ZONE', 'CUSTOMS_REGIMES', 'text', 'Customs regimes confirmed for the place (FNL, DRW, TAD, FZN, EZN, TMP), separated by commas. Others may be possible.'),
  ('TIME_ZONE', 'VALID_FROM', 'date', 'First day on which the place works, as YYYY-MM-DD. Empty = not known.'),
  ('TIME_ZONE', 'VALID_TO', 'date', 'Last day on which the place works, as YYYY-MM-DD. Empty = still open.'),
  ('TIME_ZONE', 'PLACE_NOTE', 'text', 'What to know before using the place.'),
  ('TIME_ZONE', 'SOURCE_REF', 'text', 'Where the customs facts were found.');

do $do$
declare r record; v text := pg_get_viewdef('public.mdx_rows'::regclass); v_old text;
begin
  for r in select * from new_col order by i loop
    execute format('alter table md.unl add column if not exists %I %s', lower(r.n), case r.t when 'yesno' then 'boolean' else 'text' end);
    execute format('comment on column md.unl.%I is %L', lower(r.n), r.c);
  end loop;
  -- A database built from the files has no rows in public.mdx_tables, so there the view gets the same columns here.
  if exists (select 1 from public.mdx_tables where code = 'UNL') then return; end if;
  for r in select after, string_agg(format(case t when 'yesno' then ', %L, case when %s then ''Y'' when not %s then ''N'' end' else ', %L, %s' end,
                    n, 'unl.' || lower(n), 'unl.' || lower(n)), '' order by i) a from new_col group by after loop
    -- An own jsonb_build_object for the new columns, because one call takes at most 100 arguments.
    v_old := format('%L, %s', r.after, 'unl.' || lower(r.after));
    if position(v_old || ', ' in v) = 0 then raise exception 'public.mdx_rows: % was not found', v_old; end if;
    v := replace(v, v_old || ', ', v_old || ') || jsonb_build_object(' || substr(r.a, 3) || ') || jsonb_build_object(');
  end loop;
  execute 'create or replace view public.mdx_rows as ' || v;
end $do$;

update public.mdx_tables t
   set cols = (select jsonb_agg(x.c order by x.o, x.i) from (
                 select e.c, e.o, 0 i from jsonb_array_elements(t.cols) with ordinality e(c, o)
                 union all
                 select jsonb_build_object('n', n.n, 't', n.t), e.o, n.i
                   from new_col n join jsonb_array_elements(t.cols) with ordinality e(c, o) on e.c ->> 'n' = n.after) x),
       updated_at = now()
 where code = 'UNL' and not t.cols @> '[{"n":"CUSTOMS_OFFICE"}]';

-- 3. New places
insert into md.unl (tenant_id, row_key, unl_code, unl_name, name_ar, cnt_code, cnt_name, sub_code, sub_name, lat, lon, unl_type, customs_office, customs_office_type,
                    competent_authority, import_filing, export_filing, customs_regimes, valid_from, place_note, source_ref, dryport, transport_modes,
                    seaport, airport, waterway, cross_border, multimodal, time_zone, code_src, active, extra)
select o.organization_id, v.k, v.k, v.name, v.name_ar, 'EG', 'Egypt', v.sub_code, v.sub_name, v.lat, v.lon, v.unl_type, true, v.office, v.authority, v.imp, v.exp, v.regimes,
       v.valid_from, v.note, v.src, v.dryport, 'Road', false, false, false, false, false, 'Africa/Cairo', 'LOCAL', true,
       case when v.lat is not null then '{"coord_src": "approx-city-25dec"}'::jsonb end
  from (values
    ('EGAF1', 'Alexandria Public Free Zone (Amreya)', 'المنطقة الحرة العامة بالإسكندرية (العامرية)', 'EG-ALX', 'Al Iskandarīyah', null::float8, null::float8, 'Free zone', 'Free Zone', 'Egyptian Customs Authority; General Authority for Investment and Free Zones', true::boolean, null::boolean, 'FZN'::text, null::text, 'At the start of the Alexandria to Cairo desert road, about 25 km from the centre of Alexandria.'::text, 'GAFI Free Zones Guide; Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)', false),
    ('EGNF1', 'Nasr City Public Free Zone', 'المنطقة الحرة العامة بمدينة نصر', 'EG-C', 'Al Qāhirah', 30.05, 31.36667, 'Free zone', 'Free Zone', 'Egyptian Customs Authority; General Authority for Investment and Free Zones', true, null, 'FZN', null, 'Position is approximate: the city or district.', 'GAFI Free Zones Guide; Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)', false),
    ('EGPF1', 'Port Said Public Free Zone', 'المنطقة الحرة العامة ببورسعيد', 'EG-PTS', 'Būr Sa''īd', 31.25, 32.28333, 'Free zone', 'Free Zone', 'Egyptian Customs Authority; General Authority for Investment and Free Zones', null, null, 'FZN', null, 'Position is approximate: the city or district.', 'GAFI Free Zones Guide', false),
    ('EGSF1', 'Suez Public Free Zone', 'المنطقة الحرة العامة بالسويس', 'EG-SUZ', 'As Suways', 29.96667, 32.51667, 'Free zone', 'Free Zone', 'Egyptian Customs Authority; General Authority for Investment and Free Zones', true, null, 'FZN', null, 'Three sites: Port Tawfik, Adabiya and Ataqa. Position is approximate: the city or district.', 'GAFI Free Zones Guide; Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)', false),
    ('EGIF1', 'Ismailia Public Free Zone', 'المنطقة الحرة العامة بالإسماعيلية', 'EG-IS', 'Al Ismā ''īlīyah', 30.60438, 32.27708, 'Free zone', 'Free Zone', 'Egyptian Customs Authority; General Authority for Investment and Free Zones', true, null, 'FZN', null, 'Position is approximate: the city or district.', 'GAFI Free Zones Guide; Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)', false),
    ('EGDF1', 'Damietta Public Free Zone', 'المنطقة الحرة العامة بدمياط', 'EG-DT', 'Dumyāţ', 31.46694, 31.76806, 'Free zone', 'Free Zone', 'Egyptian Customs Authority; General Authority for Investment and Free Zones', true, true, 'FZN', null, 'Shares a gate with Damietta port. All customs clearance is done inside the zone. Position is approximate: the port.', 'GAFI Free Zones Guide', false),
    ('EGSH1', 'Shebin El Kom Public Free Zone', 'المنطقة الحرة العامة بشبين الكوم', 'EG-MNF', 'Al Minūfīyah', 30.55, 31, 'Free zone', 'Free Zone', 'Egyptian Customs Authority; General Authority for Investment and Free Zones', null, null, 'FZN', null, 'Position is approximate: the city or district.', 'GAFI Free Zones Guide', false),
    ('EGQF1', 'Qeft Public Free Zone', 'المنطقة الحرة العامة بقفط', 'EG-KN', 'Qinā', null, null, 'Free zone', 'Free Zone', 'Egyptian Customs Authority; General Authority for Investment and Free Zones', null, null, 'FZN', null, 'In the industrial zone of Qeft.', 'GAFI Free Zones Guide', false),
    ('EGMF1', 'Media Public Free Zone', 'المنطقة الحرة العامة الإعلامية', 'EG-GZ', 'Al Jīzah', 29.98333, 30.96667, 'Free zone', 'Free Zone', 'Egyptian Customs Authority; General Authority for Investment and Free Zones', null, null, 'FZN', null, 'In 6th of October City, for media companies. Position is approximate: the city or district.', 'GAFI Free Zones Guide', false),
    ('EGAM1', 'Amreya Dry Port', 'ميناء العامرية الجاف', 'EG-ALX', 'Al Iskandarīyah', null, null, 'Dry port / ICD', 'Dry port', 'Egyptian Customs Authority; General Authority for Land and Dry Ports', null, null, null, '2026-10-14', 'Announced with a link to Nafeza. The first dry port of Alexandria.', 'Ahram Online, 14 October 2026; Enterprise, 5 October 2026', true),
    ('EGMG1', 'Margham Customs Depot', 'مستودع مرغم الجمركي', 'EG-ALX', 'Al Iskandarīyah', null, null, 'Inland customs place', 'Inland', 'Egyptian Customs Authority', true, null, null, null, 'Public customs depot at km 22 of the desert road, west of Alexandria.', 'Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024); Al Borsa, 22 November 2017', false),
    ('EGSZ1', 'Suez Canal Economic Zone Customs', 'جمارك المنطقة الاقتصادية لقناة السويس', null, null, null, null, 'Economic zone', 'Economic Zone', 'Egyptian Customs Authority; Suez Canal Economic Zone Authority', true, null, 'EZN', null, 'Customs department and customs complex of the zone. The ports of the zone have their own rows.', 'SCZONE trade portal; SCZONE customs rules, decision 76 of 2020', false)) v(k, name, name_ar, sub_code, sub_name, lat, lon, unl_type, office, authority, imp, exp, regimes, valid_from, note, src, dryport)
  join core.organizations o on o.organization_id = 'a1000000-0000-0000-0000-000000000001'
on conflict do nothing;

-- 4. Arabic names of the places of Egypt
with v(k, name_ar) as (values
  ('EG6HB', 'النوبارية'),
  ('EGAAC', 'مطار العريش الدولي'),
  ('EGABE', 'البحر الأحمر'),
  ('EGABS', 'مطار أبو سمبل'),
  ('EGADA', 'ميناء الأدبية'),
  ('EGAGN', 'أبو غصون'),
  ('EGAGZ', 'الجيزة'),
  ('EGAHM', 'الهرم'),
  ('EGAIS', 'العين السخنة'),
  ('EGAKI', 'ميناء أبو قير'),
  ('EGALA', 'ألماظة'),
  ('EGALM', 'المنصورة'),
  ('EGALY', 'ميناء الإسكندرية'),
  ('EGAMA', 'المنوفية'),
  ('EGAQU', 'القصير'),
  ('EGARQ', 'ميناء أرقين البري'),
  ('EGARY', 'العامرية'),
  ('EGAST', 'أسيوط'),
  ('EGASW', 'مطار أسوان الدولي'),
  ('EGATZ', 'مطار أسيوط الدولي'),
  ('EGAUE', 'أبو رديس'),
  ('EGAWE', 'الوادي الجديد'),
  ('EGAWJ', 'منفذ العوجة البري'),
  ('EGAZA', 'أبو زنيمة'),
  ('EGBAH', 'بهتيم'),
  ('EGBBS', 'بلبيس'),
  ('EGBDR', 'بدر'),
  ('EGBEH', 'البحيرة'),
  ('EGBEN', 'بني سويف'),
  ('EGBGB', 'ميناء عتاقة الجاف'),
  ('EGBNH', 'بنها'),
  ('EGBRO', 'العبور'),
  ('EGCA7', 'القاهرة الجديدة'),
  ('EGCAI', 'مطار القاهرة الدولي'),
  ('EGCCE', 'مطار العاصمة الدولي'),
  ('EGDAK', 'مطار الداخلة'),
  ('EGDAM', 'ميناء دمياط'),
  ('EGDBB', 'مطار العلمين الدولي'),
  ('EGDMN', 'دمنهور'),
  ('EGEDA', 'الدخيلة'),
  ('EGEDK', 'ميناء الدخيلة'),
  ('EGEES', 'مطار برنيس الدولي'),
  ('EGEGH', 'مطار الجورة'),
  ('EGELK', 'القنطرة شرق'),
  ('EGELT', 'مطار الطور'),
  ('EGEMY', 'مطار المنيا'),
  ('EGEOB', 'العبور'),
  ('EGFAD', 'فايد'),
  ('EGFAN', 'فنارة'),
  ('EGGAL', 'مارينا الجلالة'),
  ('EGGLB', 'بورت غالب'),
  ('EGGSQ', 'مطار شرق العوينات الدولي'),
  ('EGGUA', 'الجونة'),
  ('EGHAL', 'حلايب'),
  ('EGHAM', 'الحمراوين'),
  ('EGHBE', 'مطار برج العرب الدولي'),
  ('EGHEL', 'مصر الجديدة'),
  ('EGHHD', 'سمنود'),
  ('EGHMB', 'مطار سوهاج الدولي'),
  ('EGHRG', 'الغردقة'),
  ('EGIKU', 'إدكو'),
  ('EGISM', 'الإسماعيلية'),
  ('EGIYB', 'إيتاي البارود'),
  ('EGIYM', 'الفيوم'),
  ('EGKAS', 'منفذ كرم أبو سالم'),
  ('EGKEH', 'كفر الشيخ'),
  ('EGKEN', 'قنا'),
  ('EGKEZ', 'كفر الزيات'),
  ('EGLXR', 'مطار الأقصر الدولي'),
  ('EGMAH', 'مرسى الحمراء'),
  ('EGMAL', 'ملوي'),
  ('EGMEA', 'بورتو مارينا العلمين'),
  ('EGMIN', 'المنيا'),
  ('EGMMU', 'مرسى مطروح'),
  ('EGMSR', 'المنصورة'),
  ('EGMUH', 'مطار مرسى مطروح الدولي'),
  ('EGNUB', 'النوبارية'),
  ('EGNUW', 'ميناء نويبع'),
  ('EGODP', 'ميناء السادس من أكتوبر الجاف'),
  ('EGPIB', 'بور إبراهيم'),
  ('EGPRA', 'رشيد'),
  ('EGPSD', 'بورسعيد'),
  ('EGPSE', 'ميناء شرق بورسعيد'),
  ('EGPSW', 'ميناء غرب بورسعيد'),
  ('EGPTK', 'ميناء بورتوفيق'),
  ('EGQAH', 'مدينة نصر'),
  ('EGQEK', 'المحلة الكبرى'),
  ('EGQEM', 'المنزلة'),
  ('EGQFM', 'ميت غمر'),
  ('EGQGX', 'جرجا'),
  ('EGQHW', 'حلوان'),
  ('EGQSN', 'قويسنا'),
  ('EGQST', 'ميناء قسطل البري'),
  ('EGQUB', 'قليوب'),
  ('EGQUH', 'شبين الكوم'),
  ('EGQZZ', 'الزقازيق'),
  ('EGRAB', 'رأس بدران'),
  ('EGRAG', 'رأس غارب'),
  ('EGRDL', 'مطار البردويل الدولي'),
  ('EGRFH', 'ميناء رفح البري'),
  ('EGRMF', 'مطار مرسى علم الدولي'),
  ('EGRSH', 'رأس شقير'),
  ('EGRSU', 'رأس سدر'),
  ('EGSAD', 'مدينة السادات'),
  ('EGSAL', 'ميناء السلوم البري'),
  ('EGSBA', 'سيدي براني'),
  ('EGSBY', 'مارينا سوما باي'),
  ('EGSCN', 'قناة السويس'),
  ('EGSEW', 'مطار سيوة'),
  ('EGSGA', 'ميناء سفاجا'),
  ('EGSHG', 'سوهاج'),
  ('EGSIN', 'جنوب سيناء'),
  ('EGSKR', 'صقر قريش'),
  ('EGSKT', 'سيدي كرير'),
  ('EGSKV', 'مطار سانت كاترين الدولي'),
  ('EGSOC', 'السادس من أكتوبر'),
  ('EGSOK', 'ميناء العين السخنة'),
  ('EGSPX', 'مطار سفنكس الدولي'),
  ('EGSQK', 'مطار سيدي براني'),
  ('EGSSH', 'شرم الشيخ'),
  ('EGSSI', 'شمال سيناء'),
  ('EGSUZ', 'السويس'),
  ('EGTAN', 'طنطا'),
  ('EGTBB', 'ميناء طابا البري'),
  ('EGTCP', 'مطار طابا الدولي'),
  ('EGTOR', 'الطور'),
  ('EGTRC', 'العاشر من رمضان'),
  ('EGUVL', 'مطار الخارجة'),
  ('EGWAF', 'وادي فيران'),
  ('EGXOO', 'السادس من أكتوبر'),
  ('EGYYU', 'الفيوم'),
  ('EGZTB', 'خليج الزيت'))
update md.unl u set name_ar = v.name_ar, updated_at = now() from v where u.unl_code = v.k and u.tenant_id = 'a1000000-0000-0000-0000-000000000001' and u.name_ar is null;

-- 5. Customs offices that the list already had
with v(k, office, authority, imp, exp, regimes, valid_from, note, src) as (values
  ('EGALY', 'Seaport', 'Egyptian Customs Authority; Alexandria Port Authority', true::boolean, true::boolean, null::text, null::text, null::text, 'Ministry of Finance, decision 295 of 2026; Egyptian Customs Authority, places with a Nafeza logistics centre (October 2022); Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGEDK', 'Seaport', 'Egyptian Customs Authority; Alexandria Port Authority', true, true, null, null, null, 'Ministry of Finance, decision 295 of 2026; Egyptian Customs Authority, places with a Nafeza logistics centre (October 2022); Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGAKI', 'Seaport', 'Egyptian Customs Authority; Alexandria Port Authority', true, null, null, null, null, 'Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGDAM', 'Seaport', 'Egyptian Customs Authority; Damietta Port Authority', true, true, null, null, null, 'Ministry of Finance, decision 295 of 2026; Egyptian Customs Authority, places with a Nafeza logistics centre (October 2022); Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGPSD', 'Seaport', 'Egyptian Customs Authority; Suez Canal Economic Zone Authority', true, true, null, null, 'Port Said customs as a whole. The two ports have their own rows: EGPSW (west) and EGPSE (east).', 'Ministry of Finance, customs appointments of 26 May 2022; Egyptian Customs Authority, places with a Nafeza logistics centre (October 2022)'),
  ('EGPSW', 'Seaport', 'Egyptian Customs Authority; Suez Canal Economic Zone Authority', true, true, null, null, null, 'Egyptian Customs Authority, places with a Nafeza logistics centre (October 2022); Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGPSE', 'Seaport', 'Egyptian Customs Authority; Suez Canal Economic Zone Authority', true, true, null, null, null, 'Egyptian Customs Authority, places with a Nafeza logistics centre (October 2022); Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGSOK', 'Seaport', 'Egyptian Customs Authority; Suez Canal Economic Zone Authority', true, true, 'TAD', null, 'The UN also lists this port as EGAIS. Use EGSOK.', 'Ministry of Finance, customs appointments of 26 May 2022; Egyptian Customs Authority, places with a Nafeza logistics centre (October 2022); Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024); Egyptian Customs Authority, decisions 160 and 161 of 2024 (temporary admission units)'),
  ('EGADA', 'Seaport', 'Egyptian Customs Authority; Suez Canal Economic Zone Authority', true, null, null, null, null, 'Ministry of Finance, decision 230 of 2021; Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGPTK', 'Seaport', 'Egyptian Customs Authority; Red Sea Ports Authority', true, true, null, null, null, 'Egyptian Customs Authority, places with a Nafeza logistics centre (October 2022); Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGSUZ', 'Seaport', 'Egyptian Customs Authority; Red Sea Ports Authority', null, null, null, null, 'Suez customs. Goods are handled at Port Tawfik (EGPTK), Adabiya (EGADA) and Ain Sokhna (EGSOK).', 'Ministry of Finance, decision 230 of 2021; Ministry of Finance, customs appointments of 26 May 2022'),
  ('EGSGA', 'Seaport', 'Egyptian Customs Authority; Red Sea Ports Authority', true, null, null, null, null, 'Ministry of Finance, decision 230 of 2021; Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGNUW', 'Seaport', 'Egyptian Customs Authority; Red Sea Ports Authority', true, null, null, null, null, 'Ministry of Finance, customs appointments of 26 May 2022; Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGHRG', 'Seaport', 'Egyptian Customs Authority; Red Sea Ports Authority; Ministry of Civil Aviation', null, null, null, null, null, 'Ministry of Finance, customs appointments of 26 May 2022'),
  ('EGRAG', 'Seaport', 'Egyptian Customs Authority', null, null, null, null, 'Belongs to Hurghada customs.', 'Red Sea and Southern Region customs, appointments of September 2023'),
  ('EGCAI', 'Airport', 'Egyptian Customs Authority; Ministry of Civil Aviation', true, true, 'TAD', null, null, 'Egyptian Customs Authority, places with a Nafeza logistics centre (October 2022); Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024); Egyptian Customs Authority, decisions 160 and 161 of 2024 (temporary admission units)'),
  ('EGHBE', 'Airport', 'Egyptian Customs Authority; Ministry of Civil Aviation', true, null, null, null, 'Borg El Arab airport.', 'Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGLXR', 'Airport', 'Egyptian Customs Authority; Ministry of Civil Aviation', null, null, null, null, null, 'Ministry of Finance, customs appointments of 26 May 2022'),
  ('EGASW', 'Airport', 'Egyptian Customs Authority; Ministry of Civil Aviation', null, null, null, null, 'Aswan customs.', 'Ministry of Finance, customs appointments of 26 May 2022'),
  ('EGSSH', 'Airport', 'Egyptian Customs Authority; Ministry of Civil Aviation', null, null, null, null, 'Passenger customs confirmed, cargo not confirmed.', 'Egyptian Customs Authority, news on Sharm El Sheikh airport customs'),
  ('EGHMB', 'Airport', 'Egyptian Customs Authority; Ministry of Civil Aviation', null, null, null, null, 'Passenger customs confirmed, cargo not confirmed.', 'Egyptian Customs Authority, news on Sohag airport customs'),
  ('EGODP', 'Dry port', 'Egyptian Customs Authority; General Authority for Land and Dry Ports', true, null, null, '2023-06-15', null, 'Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024); Ministry of Transport, opening of 15 June 2023'),
  ('EGBDR', 'Dry port', 'Egyptian Customs Authority', true, null, null, null, null, 'Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024)'),
  ('EGBRO', 'Inland', 'Egyptian Customs Authority', true, null, 'TAD', null, null, 'Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024); Egyptian Customs Authority, decisions 160 and 161 of 2024 (temporary admission units)'),
  ('EGTRC', 'Inland', 'Egyptian Customs Authority', true, null, 'TAD', null, 'The new dry port of the city is being built and is expected in 2027.', 'Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024); Egyptian Customs Authority, decisions 160 and 161 of 2024 (temporary admission units)'),
  ('EGSOC', 'Inland', 'Egyptian Customs Authority', true, null, 'TAD', null, 'The dry port has its own row: EGODP.', 'Egyptian Drug Authority, customs release points, EDREX:NP.PPMA.002 (2024); Egyptian Customs Authority, decisions 160 and 161 of 2024 (temporary admission units)'),
  ('EGSAL', 'Land border', 'Egyptian Customs Authority; General Authority for Land and Dry Ports', null, null, null, null, null, 'Egyptian Customs Authority, news on Salloum customs (February 2026)'))
update md.unl u set customs_office = true, customs_office_type = v.office, competent_authority = v.authority, import_filing = v.imp, export_filing = v.exp,
       customs_regimes = v.regimes, valid_from = v.valid_from, place_note = v.note, source_ref = v.src, updated_at = now()
  from v where u.unl_code = v.k and u.tenant_id = 'a1000000-0000-0000-0000-000000000001' and u.source_ref is null;

-- 6. Border crossings where the sources name no customs office
with v(k, authority, valid_from, note, src) as (values
  ('EGQST', 'General Authority for Land and Dry Ports', '2014-08-27'::text, 'Trucks to Sudan were stopped in October 2026 until further notice. Check before planning.'::text, 'Daily News Egypt, 27 August 2014; Ahram Online, 16 October 2026'),
  ('EGARQ', 'General Authority for Land and Dry Ports', null, null, 'Egyptian Presidency, Arqin land port project'),
  ('EGTBB', 'General Authority for Land and Dry Ports', null, 'Passengers and vehicles.', 'WFP Logistics Cluster, Egypt'),
  ('EGAWJ', 'General Authority for Land and Dry Ports', null, 'Goods only.', 'WFP Logistics Cluster, Egypt'),
  ('EGRFH', 'General Authority for Land and Dry Ports', null, 'Passengers only. Goods go through Kerem Abu Salem.', 'WFP Logistics Cluster, Egypt'))
update md.unl u set competent_authority = v.authority, valid_from = v.valid_from, place_note = v.note, source_ref = v.src, updated_at = now()
  from v where u.unl_code = v.k and u.tenant_id = 'a1000000-0000-0000-0000-000000000001' and u.source_ref is null;

-- 7. Yacht marinas and a crossing for passengers only take no cargo, a customs office for a whole city is no place to load.
update md.unl set loading = null, discharge = null, updated_at = now()
 where tenant_id = 'a1000000-0000-0000-0000-000000000001' and unl_code in ('EGDOM', 'EGGAL', 'EGGLB', 'EGGUA', 'EGMEA', 'EGSBY', 'EGRFH', 'EGSUZ') and loading;

-- 8. Governorate corrected: the UN list has East and West Port Said under Suez, Port Ibrahim under Port Said, El Tor under North Sinai, Sohag under Matrouh.
with v(k, code, name) as (values
  ('EGPSE', 'EG-PTS', 'Būr Sa''īd'), ('EGPSW', 'EG-PTS', 'Būr Sa''īd'), ('EGPIB', 'EG-SUZ', 'As Suways'), ('EGTOR', 'EG-JS', 'Janūb Sīnā'''), ('EGSHG', 'EG-SHG', 'Sūhāj'))
update md.unl u set sub_code = v.code, sub_name = v.name, updated_at = now()
  from v where u.unl_code = v.k and u.tenant_id = 'a1000000-0000-0000-0000-000000000001' and u.sub_code is distinct from v.code;

-- 9. The new texts in the other 11 languages (translation queue), and the note for the in-app documentation.
do $do$
begin
  if not exists (select 1 from public.mdx_tables where code = 'UNL') then return; end if;
  perform public.fn_ui_queue(array(select n from new_col union select customs_office_type from md.unl union select transport_modes from md.unl
    union select place_note from md.unl union select unl_type from md.unl where cnt_code = 'EG' union select competent_authority from md.unl where cnt_code = 'EG'));
end $do$;
select public.fn_app_change_note('Master Data', 'The UN/LOCODE list (UNL) now also serves as the list of ports and customs places. It shows the Arabic name, whether customs works there, the kind of customs office, the authorities, the transport modes, whether import and export declarations are handled there, loading and discharge, confirmed customs regimes, dates, a note and the source. Filled for the customs offices of Egypt, with 12 new places: nine public free zones, Amreya dry port, Margham customs depot and the customs of the Suez Canal Economic Zone. An empty value means not confirmed. For customs users, at /master-data.')
 where exists (select 1 from public.mdx_tables where code = 'UNL');
