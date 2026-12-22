-- Countries list (md.cnt): fill the cells that were still empty. Only empty cells are filled; trade blocs are added to
-- the ones already there. Owner request 23 Dec 2026. The names of leaders are not in this public file.

-- 1. Four capitals that have a UN/LOCODE but were not in the UN/LOCODE list (md.unl). UNECE UN/LOCODE list.
insert into md.unl (tenant_id, row_key, unl_code, unl_name, cnt_code, cnt_name, unl_type, un_function, un_status, un_date,
  road_terminal, postal_centre, airport, seaport, dryport, lat, lon, time_zone, sub_code, sub_name, code_src, active)
select c.tenant_id, v.code, v.code, v.name, c.cnt_code, c.cnt_name, 'Inland place', v.fn, v.st, v.dt,
  true, v.fn like '%5%', false, false, false, v.lat, v.lon, c.time_zone, v.sc, v.sn, 'UN', true
  from (values
    ('BT', 'BTTHI', 'Thimphu', '--3-5---', 'RL', '2023-07', 27.4738, 89.6387, 'BT-15', 'Thimphu'),
    ('LI', 'LIVDZ', 'Vaduz', '--3-----', 'RL', '2002-01', 47.15, 9.5333, 'LI-11', 'Vaduz'),
    ('PW', 'PWMKK', 'Melekeok', '--3-----', 'RL', '2016-01', 7.4833, 134.6333, 'PW-212', 'Melekeok'),
    ('VA', 'VAVAT', 'Vatican City', '--3-5---', 'AI', '2012-07', 41.9, 12.45, null, null)
  ) v(cnt, code, name, fn, st, dt, lat, lon, sc, sn)
  join md.cnt c on c.cnt_code = v.cnt and c.tenant_id = 'a1000000-0000-0000-0000-000000000001'
 where not exists (select 1 from md.unl u where u.tenant_id = c.tenant_id and u.unl_code = v.code);

update md.cnt c set capital_unl = v.code, updated_at = now()
  from (values ('BT', 'BTTHI'), ('LI', 'LIVDZ'), ('PW', 'PWMKK'), ('VA', 'VAVAT')) v(cnt, code)
 where c.cnt_code = v.cnt and c.capital_unl is null
   and exists (select 1 from md.unl u where u.tenant_id = c.tenant_id and u.unl_code = v.code);

-- 2. Tax number of a business. Sources: tax ID guides of lookuptax.com and taxdo.com, the Indonesian tax office list
-- PENG-7/PJ/2026 (OECD data) and the Thomson Reuters registration masks of December 2025. The numbers are made up.
update md.cnt c set tax_id_format = v.f, updated_at = now()
  from (values
    ('AF', 'TIN: 9 digits, e.g. 123456789'),
    ('AG', 'TIN: 6 or 7 digits, e.g. 1234567'),
    ('AI', 'TIN: 10 digits, companies start with 2, e.g. 2123456789'),
    ('AS', 'EIN: 9 digits, e.g. 12-3456789'),
    ('AX', 'VAT number: FI + 8 digits, e.g. FI12345678'),
    ('BI', 'NIF: mostly 10 digits, starts with 4, e.g. 4001234567'),
    ('BL', 'SIREN: 9 digits, e.g. 123456789'),
    ('BM', 'No tax number is issued'),
    ('BN', 'Company registration number: P, RC or RFC + 8 characters, e.g. RC12345678'),
    ('BQ', 'CRIB number: 9 digits, e.g. 123456789'),
    ('BS', 'TIN: 9 digits, e.g. 123456789'),
    ('BT', 'TPN: length not confirmed'),
    ('BW', 'TIN: companies BW + 11 digits, e.g. BW12345678901'),
    ('BZ', 'TIN: 6 digits, e.g. 123456'),
    ('CC', 'ABN: 11 digits, e.g. 12345678912'),
    ('CF', 'NIF: length not confirmed'),
    ('CG', 'NIU: M or P + 15 or 16 digits, e.g. M123456789012345'),
    ('CK', 'RMD number: 5 digits, e.g. 12345'),
    ('CU', 'NIT: length not published'),
    ('CW', 'CRIB number: 9 digits, e.g. 123456789'),
    ('CX', 'ABN: 11 digits, e.g. 12345678912'),
    ('DJ', 'NIF: length not confirmed'),
    ('DM', 'TIN: 6 digits, some with a check digit, e.g. 123456'),
    ('ER', 'TIN: length not confirmed'),
    ('FJ', 'TIN: 9 digits, or 10 digits starting with 29 since 2019, e.g. 501234567'),
    ('FM', 'TIN: length not confirmed'),
    ('GA', 'NIF: 7 digits + letter, e.g. 1234567A'),
    ('GD', 'TIN: 6 digits for older numbers, e.g. 123456'),
    ('GF', 'SIREN: 9 digits, e.g. 123456789'),
    ('GG', 'Company registration number: 1 to 6 digits, e.g. 12345'),
    ('GI', 'Taxpayer reference number: 5 or 6 digits, e.g. 123456'),
    ('GL', 'CVR number: 8 digits, e.g. 12345678'),
    ('GM', 'TIN: 10 digits, e.g. 1234567890'),
    ('GP', 'SIREN: 9 digits, e.g. 123456789'),
    ('GQ', 'NIF: 5 digits + 2 letters + 2 digits, e.g. 12345AB-12'),
    ('GU', 'EIN: 9 digits, e.g. 12-3456789'),
    ('GW', 'NIF: length not confirmed'),
    ('GY', 'TIN: 9 digits, e.g. 123456789'),
    ('HN', 'RTN: 14 digits, e.g. 12345678901234'),
    ('HT', 'NIF: length not published'),
    ('IM', 'VAT number: GB + 9 digits, starts with GB00, e.g. GB001234567'),
    ('IQ', 'Tax number: length not confirmed'),
    ('IR', 'National ID of companies: 11 digits, e.g. 12345678901'),
    ('JE', 'TIN: 10 digits, e.g. 123-456-7890'),
    ('JM', 'TRN: 9 digits, companies start with 0, e.g. 012345678'),
    ('JO', 'Tax number: length not published'),
    ('KI', 'TIN: length not published'),
    ('KM', 'NIF: length not confirmed'),
    ('KN', 'TIN: digits only, length not published'),
    ('KY', 'No tax number is issued'),
    ('LC', 'TIN: up to 6 digits, e.g. 123456'),
    ('LR', 'TIN: 9 digits, companies start with 5, e.g. 512345678'),
    ('LS', 'TIN: 10 digits, e.g. 123456789-0'),
    ('LY', 'Tax number: length not confirmed'),
    ('MF', 'SIREN: 9 digits, e.g. 123456789'),
    ('MG', 'NIF: 10 digits, e.g. 1234567890'),
    ('MH', 'EIN: 5 digits + 04, e.g. 12345-04'),
    ('ML', 'NIF: 9 digits + letter, e.g. 123456789A'),
    ('MM', 'TIN: 9 digits, e.g. 123456789'),
    ('MN', 'Taxpayer number: 7 digits, e.g. 1234567'),
    ('MO', 'Taxpayer number: 8 digits, companies start with 8, e.g. 81234567'),
    ('MP', 'EIN: 9 digits, e.g. 12-3456789'),
    ('MQ', 'SIREN: 9 digits, e.g. 123456789'),
    ('MS', 'No tax number is issued'),
    ('MV', 'TIN: 7 digits + 3 letters + 3 digits, e.g. 1234567GST501'),
    ('MW', 'TPIN: 8 digits, e.g. 12345678'),
    ('MY', 'TIN: letter + 10 or 11 digits, e.g. C12345678901'),
    ('NA', 'TIN: 8 or 9 digits, e.g. 12345678'),
    ('NC', 'RIDET: 7 digits, e.g. 1234567'),
    ('NE', 'NIF: length not confirmed'),
    ('NF', 'ABN: 11 digits, e.g. 12345678912'),
    ('NG', 'Tax ID: 13 digits, e.g. 1234567890123'),
    ('NI', 'RUC: 14 characters, e.g. J1234567890123'),
    ('NR', 'TIN: 9 digits, e.g. 123-456-789'),
    ('NU', 'TIN: length not confirmed'),
    ('PA', 'RUC: company number + type + year, with 2 check digits, e.g. 123456789-2-2020 DV 12'),
    ('PF', 'TAHITI number: 6 letters and digits, e.g. A12345'),
    ('PG', 'TIN: 9 digits, e.g. 123456789'),
    ('PK', 'NTN: 7 digits, e.g. 1234567'),
    ('PM', 'SIREN: 9 digits, e.g. 123456789'),
    ('PS', 'Tax number: 9 digits, e.g. 123456789'),
    ('PW', 'TIN: length not confirmed'),
    ('RE', 'SIREN: 9 digits, e.g. 123456789'),
    ('RW', 'TIN: 9 digits, e.g. 123456789'),
    ('SB', 'TIN: usually 7 digits, e.g. 1234567'),
    ('SC', 'TIN: 9 digits, e.g. 123456789'),
    ('SD', 'TIN: 12 digits in the official sample, length not published'),
    ('SJ', 'Organisation number: 9 digits, e.g. 123456789'),
    ('SL', 'TIN: 7 digits + 1 digit, e.g. 1234567-8'),
    ('SO', 'TIN: 12 letters and digits'),
    ('SS', 'TIN: length not published'),
    ('ST', 'NIF: 9 digits, e.g. 123456789'),
    ('SX', 'CRIB number: length not published'),
    ('SY', 'Tax number: length not confirmed'),
    ('SZ', 'TIN: 9 digits, starts with 1, e.g. 123456789'),
    ('TC', 'No tax number is issued'),
    ('TD', 'NIF: 7 digits + letter, e.g. 1234567A'),
    ('TG', 'NIF: usually 10 digits, e.g. 1001234567'),
    ('TL', 'TIN: length not confirmed'),
    ('TM', 'TIN: length not confirmed'),
    ('TO', 'TIN: length not published'),
    ('TT', 'BIR number: 10 digits, e.g. 1234567890'),
    ('TV', 'TIN: length not confirmed'),
    ('UM', 'EIN: 9 digits, e.g. 12-3456789'),
    ('VC', 'TIN: digits only, length not published'),
    ('VG', 'No tax number is issued'),
    ('VI', 'EIN: 9 digits, e.g. 12-3456789'),
    ('VU', 'TIN: 6 digits, e.g. 123456'),
    ('WS', 'TIN: digits only, length not published'),
    ('YE', 'Tax number: length not confirmed'),
    ('YT', 'SIREN: 9 digits, e.g. 123456789')
  ) v(cnt, f)
 where c.cnt_code = v.cnt and c.tax_id_format is null;

-- 3. More trade blocs. Membership only; the duty preference is in item.origin_group_country.
update md.cnt c set trade_blocs = concat_ws(', ', nullif(c.trade_blocs, ''), (
         select string_agg(b, ', ' order by o) from regexp_split_to_table(v.blocs, ', ') with ordinality x(b, o)
          where not (b = any (regexp_split_to_array(coalesce(c.trade_blocs, ''), ', '))))), updated_at = now()
  from (values
    ('AD', 'EU-CU'),
    ('AF', 'SAFTA'),
    ('AG', 'CARICOM'),
    ('AL', 'CEFTA'),
    ('AM', 'CISFTA'),
    ('AR', 'ALADI'),
    ('AU', 'CPTPP, RCEP, PACER PLUS'),
    ('AX', 'EU'),
    ('BA', 'CEFTA'),
    ('BB', 'CARICOM'),
    ('BD', 'SAFTA, APTA'),
    ('BN', 'CPTPP, RCEP'),
    ('BO', 'CAN, ALADI'),
    ('BR', 'ALADI'),
    ('BS', 'CARICOM'),
    ('BT', 'SAFTA'),
    ('BY', 'CISFTA'),
    ('BZ', 'CARICOM'),
    ('CA', 'CPTPP'),
    ('CK', 'PACER PLUS'),
    ('CL', 'CPTPP, ALADI'),
    ('CN', 'RCEP, APTA'),
    ('CO', 'CAN, ALADI'),
    ('CR', 'CACM, CAFTA-DR'),
    ('CU', 'ALADI'),
    ('DM', 'CARICOM'),
    ('DO', 'CAFTA-DR'),
    ('EC', 'CAN, ALADI'),
    ('GB', 'CPTPP'),
    ('GD', 'CARICOM'),
    ('GF', 'EU'),
    ('GP', 'EU'),
    ('GT', 'CACM, CAFTA-DR'),
    ('GY', 'CARICOM'),
    ('HN', 'CACM, CAFTA-DR'),
    ('HT', 'CARICOM'),
    ('ID', 'RCEP'),
    ('IN', 'SAFTA, APTA'),
    ('JM', 'CARICOM'),
    ('JP', 'CPTPP, RCEP'),
    ('KG', 'CISFTA'),
    ('KH', 'RCEP'),
    ('KI', 'PACER PLUS'),
    ('KN', 'CARICOM'),
    ('KR', 'RCEP, APTA'),
    ('KZ', 'CISFTA'),
    ('LA', 'RCEP, APTA'),
    ('LC', 'CARICOM'),
    ('LK', 'SAFTA, APTA'),
    ('MC', 'EU-CU'),
    ('MD', 'CEFTA'),
    ('ME', 'CEFTA'),
    ('MF', 'EU'),
    ('MK', 'CEFTA'),
    ('MM', 'RCEP'),
    ('MN', 'APTA'),
    ('MQ', 'EU'),
    ('MS', 'CARICOM'),
    ('MV', 'SAFTA'),
    ('MX', 'CPTPP, ALADI'),
    ('MY', 'CPTPP, RCEP'),
    ('NI', 'CACM, CAFTA-DR'),
    ('NP', 'SAFTA'),
    ('NU', 'PACER PLUS'),
    ('NZ', 'CPTPP, RCEP, PACER PLUS'),
    ('PA', 'CACM, ALADI'),
    ('PE', 'CPTPP, CAN, ALADI'),
    ('PH', 'RCEP'),
    ('PK', 'SAFTA'),
    ('PR', 'USMCA'),
    ('PY', 'ALADI'),
    ('RE', 'EU'),
    ('RS', 'CEFTA'),
    ('RU', 'CISFTA'),
    ('SB', 'PACER PLUS'),
    ('SG', 'CPTPP, RCEP'),
    ('SM', 'EU-CU'),
    ('SR', 'CARICOM'),
    ('SV', 'CACM, CAFTA-DR'),
    ('TH', 'RCEP'),
    ('TJ', 'CISFTA'),
    ('TO', 'PACER PLUS'),
    ('TR', 'EU-CU'),
    ('TT', 'CARICOM'),
    ('TV', 'PACER PLUS'),
    ('US', 'CAFTA-DR'),
    ('UY', 'ALADI'),
    ('UZ', 'CISFTA'),
    ('VC', 'CARICOM'),
    ('VE', 'ALADI'),
    ('VN', 'CPTPP, RCEP'),
    ('VU', 'PACER PLUS'),
    ('WS', 'PACER PLUS'),
    ('XK', 'CEFTA'),
    ('YT', 'EU')
  ) v(cnt, blocs)
 where c.cnt_code = v.cnt
   and exists (select 1 from regexp_split_to_table(v.blocs, ', ') b
                where not (b = any (regexp_split_to_array(coalesce(c.trade_blocs, ''), ', '))));

-- 4. Trade agreement with Egypt, worked out from the blocs. Small territories next to the EU or the UK that
-- were not confirmed stay empty.
update md.cnt c set trade_agreement = case
         when c.trade_blocs ~ '(^|, )EU(,|$)' then 'EU–Egypt Association Agreement'
         when c.trade_blocs ~ 'EFTA(,|$)' and c.cnt_code in ('IS', 'LI', 'NO', 'CH') then 'EFTA–Egypt FTA'
         when c.cnt_code in ('AR', 'BR', 'PY', 'UY') then 'MERCOSUR–Egypt FTA'
         when c.cnt_code = 'GB' then 'UK–Egypt Association Agreement'
         when c.cnt_code = 'TR' then 'Türkiye–Egypt FTA'
         when c.cnt_code = 'US' then 'QIZ (exports from Egypt only)'
         when c.cnt_code = 'TN' then 'GAFTA / AGADIR / COMESA'
         when c.cnt_code in ('JO', 'MA') then 'GAFTA / AGADIR'
         when c.trade_blocs ~ 'GAFTA' and c.trade_blocs ~ 'COMESA' then 'GAFTA / COMESA'
         when c.trade_blocs ~ 'GAFTA' then 'GAFTA'
         when c.trade_blocs ~ 'COMESA' then 'COMESA'
         when c.trade_blocs ~ 'AFCFTA' then 'AfCFTA'
         else 'None' end, updated_at = now()
 where c.trade_agreement is null and c.iso3 is not null and c.cnt_code not in ('AQ', 'BV', 'HM', 'EG', 'AD', 'MC', 'SM', 'GG', 'JE', 'IM', 'GI');

-- 5. WTO: these territories are covered by the membership of the EU, the Netherlands, Denmark, the United Kingdom or the
-- United States. The other territories stay empty.
update md.cnt set wto_member = true, updated_at = now()
 where wto_member is null
   and cnt_code in ('AX', 'GP', 'GF', 'MQ', 'RE', 'YT', 'MF', 'AW', 'CW', 'SX', 'BQ', 'GL', 'FO', 'GG', 'JE', 'IM', 'PR');

-- 6. Regions of the UN (M49) for places without inhabitants.
update md.cnt c set subregion = v.s, updated_at = now()
  from (values ('AQ', 'Antarctica'), ('BV', 'South America'), ('GS', 'South America'), ('TF', 'Eastern Africa'),
    ('HM', 'Australia and New Zealand')) v(cnt, s)
 where c.cnt_code = v.cnt and c.subregion is null;
update md.cnt set time_zone = 'Pacific/Midway, Pacific/Wake', utc_offset = '-11:00, +12:00', updated_at = now()
 where cnt_code = 'UM' and time_zone is null;

-- 7. Queue the new texts for translation, as the first countries migration does.
select public.fn_ui_queue(array(
  select distinct x from md.cnt c, unnest(array[c.subregion, c.tax_id_format, c.trade_agreement]) x where x is not null))
 where exists (select 1 from public.mdx_tables where code = 'CNT');
select public.fn_app_change_note('Master Data', 'The Countries list has fewer empty cells: tax ID format for almost all countries, UN/LOCODE of four more capitals (added to the UN/LOCODE list), more trade blocs, the trade agreement with Egypt for almost every country, WTO membership of territories that are covered by another member. The presidents and prime ministers are updated by hand; column LEADERS_CHECKED shows the date.')
 where exists (select 1 from public.mdx_tables where code = 'CNT');
