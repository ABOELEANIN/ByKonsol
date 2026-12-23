-- Currencies (Master Data list CUR, table md.cur): real symbols, smaller units in 12 languages, countries, central bank, fixed rates, flag, notes.
-- Public reference data only. Sources: ISO 4217 (decimals), Unicode CLDR 49 and Wikipedia (symbols, smaller units, central banks, fixed rates),
-- checked December 2026; each fixed rate also agrees with the daily rates in md.cur within 1%.
-- Changed values: SYMBOL where it only repeated the code, DECIMALS (was 3 everywhere, now ISO 4217), and faulty names.
-- Signs that most fonts do not have yet (new dirham, riyal, rial omani, rufiyaa and som signs) are left out on purpose: they show as an empty box.
set local lock_timeout = '3s';

-- 1. Columns
alter table md.cur
  add column if not exists symbol_local text,
  add column if not exists flag text,
  add column if not exists minor_unit text,
  add column if not exists minor_unit_ar text,
  add column if not exists minor_unit_tr text,
  add column if not exists minor_unit_fr text,
  add column if not exists minor_unit_es text,
  add column if not exists minor_unit_zh text,
  add column if not exists minor_unit_de text,
  add column if not exists minor_unit_hi text,
  add column if not exists minor_unit_pt text,
  add column if not exists minor_unit_ja text,
  add column if not exists minor_unit_ru text,
  add column if not exists minor_unit_ko text,
  add column if not exists minor_per_unit numeric,
  add column if not exists main_country text,
  add column if not exists countries text,
  add column if not exists central_bank text,
  add column if not exists pegged_to text,
  add column if not exists peg_rate numeric,
  add column if not exists notes text;
comment on column md.cur.symbol_local is 'Symbol in the script or habit of the country itself, when that is another one than SYMBOL.';
comment on column md.cur.flag is 'Square flag of the main country, 32 x 32 pixels: public/flags/32. Empty for a currency of several countries without a common flag.';
comment on column md.cur.minor_unit is 'Name of the smaller unit, for amounts in words (dollars and cents). Empty when the currency has none in use.';
comment on column md.cur.minor_unit_ar is 'Name of the smaller unit in Arabic.';
comment on column md.cur.minor_unit_tr is 'Name of the smaller unit in Turkish.';
comment on column md.cur.minor_unit_fr is 'Name of the smaller unit in French.';
comment on column md.cur.minor_unit_es is 'Name of the smaller unit in Spanish.';
comment on column md.cur.minor_unit_zh is 'Name of the smaller unit in Chinese (simplified).';
comment on column md.cur.minor_unit_de is 'Name of the smaller unit in German.';
comment on column md.cur.minor_unit_hi is 'Name of the smaller unit in Hindi.';
comment on column md.cur.minor_unit_pt is 'Name of the smaller unit in Portuguese.';
comment on column md.cur.minor_unit_ja is 'Name of the smaller unit in Japanese.';
comment on column md.cur.minor_unit_ru is 'Name of the smaller unit in Russian.';
comment on column md.cur.minor_unit_ko is 'Name of the smaller unit in Korean.';
comment on column md.cur.minor_per_unit is 'How many of the smaller unit make 1 unit: 100, 1000 or 5.';
comment on column md.cur.main_country is 'Country that issues the currency (md.cnt.cnt_code). Empty for a currency of several countries.';
comment on column md.cur.countries is 'ISO codes of all countries and territories that use the currency. Kept by trigger zz_cur_countries on md.cnt (CUR_CODE of the country): do not type here.';
comment on column md.cur.central_bank is 'Central bank or authority that issues the currency.';
comment on column md.cur.pegged_to is 'Currency (md.cur.cur_code) to which the rate is fixed, or kept in a narrow band. Empty = not fixed, or fixed to a basket (see NOTES).';
comment on column md.cur.peg_rate is 'Units of this currency for 1 unit of PEGGED_TO. The rate for bookings stays RATE_TO_EGP.';
comment on column md.cur.notes is 'What to know before using the currency.';
comment on column md.cur.symbol is 'Symbol for documents. Dollars and pounds carry their country (A$, CA$, FK£), other signs may be shared: the ISO code is always the safe name.';
comment on column md.cur.decimals is 'Decimals of an amount in this currency, ISO 4217: 2 for most, 3 for Gulf and North African dinars and the Omani rial, 0 for the yen and others.';

-- 2. Show them in the list. The trigger on public.mdx_tables builds the view public.mdx_rows again.
update public.mdx_tables t
   set cols = (select jsonb_agg(x.c order by x.o, x.k, x.i) from (
                 select c, o, 0 k, 0::bigint i from jsonb_array_elements(t.cols) with ordinality e(c, o)
                 union all
                 select n.c, e.o, 1, n.i from (values
                   ('CUR_CODE', '[{"n": "CUR_NUM", "t": "text"}]'::jsonb),
                   ('SYMBOL', '[{"n": "SYMBOL_LOCAL", "t": "text"}, {"n": "FLAG", "t": "image"}]'::jsonb),
                   ('DECIMALS', '[{"n": "MINOR_UNIT", "t": "text"}, {"n": "MINOR_UNIT_AR", "t": "text"}, {"n": "MINOR_UNIT_TR", "t": "text"}, {"n": "MINOR_UNIT_FR", "t": "text"}, {"n": "MINOR_UNIT_ES", "t": "text"}, {"n": "MINOR_UNIT_ZH", "t": "text"}, {"n": "MINOR_UNIT_DE", "t": "text"}, {"n": "MINOR_UNIT_HI", "t": "text"}, {"n": "MINOR_UNIT_PT", "t": "text"}, {"n": "MINOR_UNIT_JA", "t": "text"}, {"n": "MINOR_UNIT_RU", "t": "text"}, {"n": "MINOR_UNIT_KO", "t": "text"}, {"n": "MINOR_PER_UNIT", "t": "number"}, {"n": "MAIN_COUNTRY", "t": "text", "ref": "CNT"}, {"n": "COUNTRIES", "t": "text"}, {"n": "CENTRAL_BANK", "t": "text"}, {"n": "PEGGED_TO", "t": "text", "ref": "CUR"}, {"n": "PEG_RATE", "t": "number"}, {"n": "NOTES", "t": "text"}]'::jsonb)) a(after, add)
                   join jsonb_array_elements(t.cols) with ordinality e(c, o) on e.c ->> 'n' = a.after
                   cross join lateral jsonb_array_elements(a.add) with ordinality n(c, i)) x),
       updated_at = now()
 where t.code = 'CUR' and not t.cols @> '[{"n": "MINOR_UNIT"}]';

-- A database built from the files has no rows in public.mdx_tables, so there the view gets the same columns here (two groups: a call takes 100 arguments).
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass);
  v_old text := ', ''SYMBOL'', cur.symbol, ''DECIMALS'', cur.decimals, ';
begin
  if exists (select 1 from public.mdx_tables where code = 'CUR') then return; end if;
  if position(v_old in v) = 0 then raise exception 'public.mdx_rows: the currency columns were not found'; end if;
  execute 'create or replace view public.mdx_rows as ' || replace(v, v_old,
    $v$, 'CUR_NUM', cur.cur_num) || jsonb_build_object('SYMBOL', cur.symbol, 'SYMBOL_LOCAL', cur.symbol_local, 'FLAG', cur.flag, 'DECIMALS', cur.decimals, 'MINOR_UNIT', cur.minor_unit, 'MINOR_UNIT_AR', cur.minor_unit_ar, 'MINOR_UNIT_TR', cur.minor_unit_tr, 'MINOR_UNIT_FR', cur.minor_unit_fr, 'MINOR_UNIT_ES', cur.minor_unit_es, 'MINOR_UNIT_ZH', cur.minor_unit_zh, 'MINOR_UNIT_DE', cur.minor_unit_de, 'MINOR_UNIT_HI', cur.minor_unit_hi, 'MINOR_UNIT_PT', cur.minor_unit_pt, 'MINOR_UNIT_JA', cur.minor_unit_ja, 'MINOR_UNIT_RU', cur.minor_unit_ru, 'MINOR_UNIT_KO', cur.minor_unit_ko, 'MINOR_PER_UNIT', cur.minor_per_unit, 'MAIN_COUNTRY', cur.main_country, 'COUNTRIES', cur.countries, 'CENTRAL_BANK', cur.central_bank, 'PEGGED_TO', cur.pegged_to, 'PEG_RATE', cur.peg_rate, 'NOTES', cur.notes, $v$);
end $do$;

-- 3. COUNTRIES follows the CUR_CODE of the countries by itself.
create or replace function md.trg_cur_countries() returns trigger
language plpgsql security definer set search_path to 'md', 'public', 'pg_temp'
as $function$
begin
  update md.cur c set countries = x.list, updated_at = now()
    from (select k.tenant_id, k.row_key,
                 (select string_agg(distinct n.cnt_code, ', ' order by n.cnt_code) from md.cnt n where n.cur_code = k.cur_code and n.tenant_id = k.tenant_id) list
            from md.cur k) x
   where x.tenant_id = c.tenant_id and x.row_key = c.row_key and c.countries is distinct from x.list;
  return null;
end $function$;
comment on function md.trg_cur_countries() is 'Keeps md.cur.countries equal to the countries (md.cnt) that have the currency.';
revoke all on function md.trg_cur_countries() from public, anon, authenticated;
drop trigger if exists zz_cur_countries on md.cnt;
create trigger zz_cur_countries after insert or delete or update of cur_code, cnt_code on md.cnt
  for each statement execute function md.trg_cur_countries();

-- 4. Values. New columns: empty cells only.
with v(code, symbol, symbol_local, minor_unit, main_country, central_bank, pegged_to, peg_rate, notes) as (values
  ('AED', 'Dh', 'د.إ', 'Fils', 'AE', 'Central Bank of the United Arab Emirates', 'USD', 3.6725::numeric, null::text),
  ('AFN', '؋', null, 'Pul', 'AF', 'Da Afghanistan Bank', null, null, null),
  ('ALL', 'L', 'Lekë', 'Qindarka', 'AL', 'Bank of Albania', null, null, null),
  ('AMD', '֏', 'դր.', 'Luma', 'AM', 'Central Bank of Armenia', null, null, null),
  ('AOA', 'Kz', null, 'Cêntimo', 'AO', 'National Bank of Angola', null, null, null),
  ('ARS', 'AR$', '$', 'Centavo', 'AR', 'Central Bank of Argentina', null, null, null),
  ('AUD', 'A$', '$', 'Cent', 'AU', 'Reserve Bank of Australia', null, null, null),
  ('AWG', 'Afl.', 'ƒ', 'Cent', 'AW', 'Central Bank of Aruba', 'USD', 1.79, null),
  ('AZN', '₼', null, 'Qepik', 'AZ', 'Central Bank of Azerbaijan', 'USD', 1.7, 'Held at this rate in practice since 2017, not a formal peg.'),
  ('BAM', 'KM', 'КМ', 'Fening', 'BA', 'Central Bank of Bosnia and Herzegovina', 'EUR', 1.95583, null),
  ('BBD', 'Bds$', '$', 'Cent', 'BB', 'Central Bank of Barbados', 'USD', 2, null),
  ('BDT', '৳', null, 'Poisha', 'BD', 'Bangladesh Bank', null, null, null),
  ('BHD', 'BD', 'د.ب', 'Fils', 'BH', 'Central Bank of Bahrain', 'USD', 0.376, null),
  ('BIF', 'FBu', null, null, 'BI', 'Bank of the Republic of Burundi', null, null, null),
  ('BMD', 'BD$', '$', 'Cent', 'BM', 'Bermuda Monetary Authority', 'USD', 1, null),
  ('BND', 'B$', '$', 'Sen', 'BN', 'Brunei Darussalam Central Bank', 'SGD', 1, null),
  ('BOB', 'Bs', null, 'Centavo', 'BO', 'Central Bank of Bolivia', null, null, null),
  ('BRL', 'R$', null, 'Centavo', 'BR', 'Central Bank of Brazil', null, null, null),
  ('BSD', 'BS$', '$', 'Cent', 'BS', 'Central Bank of The Bahamas', 'USD', 1, null),
  ('BTN', 'Nu.', null, 'Chhertum', 'BT', 'Royal Monetary Authority of Bhutan', 'INR', 1, null),
  ('BWP', 'P', null, 'Thebe', 'BW', 'Bank of Botswana', null, null, 'Follows a basket of the rand and the IMF special drawing right.'),
  ('BYN', 'Br', 'р.', 'Kopeck', 'BY', 'National Bank of the Republic of Belarus', null, null, null),
  ('BZD', 'BZ$', '$', 'Cent', 'BZ', 'Central Bank of Belize', 'USD', 2, null),
  ('CAD', 'CA$', '$', 'Cent', 'CA', 'Bank of Canada', null, null, null),
  ('CDF', 'FC', null, 'Centime', 'CD', 'Central Bank of the Congo', null, null, null),
  ('CHF', 'Fr.', null, 'Rappen', 'CH', 'Swiss National Bank', null, null, 'Also used in Liechtenstein. Cash amounts are rounded to 0.05.'),
  ('CLP', 'CL$', '$', null, 'CL', 'Central Bank of Chile', null, null, null),
  ('CNY', '¥', '元', 'Fen', 'CN', 'People''s Bank of China', null, null, 'Also called renminbi (RMB). The offshore market rate is quoted as CNH, which is not an ISO code.'),
  ('COP', 'CO$', '$', 'Centavo', 'CO', 'Bank of the Republic', null, null, null),
  ('CRC', '₡', null, 'Céntimo', 'CR', 'Central Bank of Costa Rica', null, null, null),
  ('CUP', 'CU$', '$', 'Centavo', 'CU', 'Central Bank of Cuba', 'USD', 24, 'Official rate for companies; other official rates and the street rate are far from it.'),
  ('CVE', 'Esc', null, 'Centavo', 'CV', 'Bank of Cape Verde', 'EUR', 110.265, null),
  ('CZK', 'Kč', null, 'Haler', 'CZ', 'Czech National Bank', null, null, null),
  ('DJF', 'Fdj', null, null, 'DJ', 'Central Bank of Djibouti', 'USD', 177.721, null),
  ('DKK', 'kr.', null, 'Øre', 'DK', 'Danmarks Nationalbank', 'EUR', 7.46038, 'Kept within 2.25% of this rate (ERM II).'),
  ('DOP', 'RD$', '$', 'Centavo', 'DO', 'Central Bank of the Dominican Republic', null, null, null),
  ('DZD', 'DA', 'د.ج', 'Centime', 'DZ', 'Bank of Algeria', null, null, null),
  ('EGP', 'E£', 'ج.م', 'Piastre', 'EG', 'Central Bank of Egypt', null, null, 'Also written LE. 1 pound = 100 piastres.'),
  ('ERN', 'Nfk', 'ናቕፋ', 'Cent', 'ER', 'Bank of Eritrea', 'USD', 15, null),
  ('ETB', 'Br', 'ብር', 'Santim', 'ET', 'National Bank of Ethiopia', null, null, null),
  ('EUR', '€', null, 'Cent', null, 'European Central Bank', null, null, 'Shared by 21 countries of the European Union; Bulgaria joined on 1 January 2026.'),
  ('FJD', 'FJ$', '$', 'Cent', 'FJ', 'Reserve Bank of Fiji', null, null, 'Pegged to a basket of currencies.'),
  ('FKP', 'FK£', '£', 'Penny', 'FK', 'Government of the Falkland Islands', 'GBP', 1, null),
  ('GBP', '£', null, 'Penny', 'GB', 'Bank of England', null, null, null),
  ('GEL', '₾', null, 'Tetri', 'GE', 'National Bank of Georgia', null, null, null),
  ('GHS', 'GH₵', '₵', 'Pesewa', 'GH', 'Bank of Ghana', null, null, null),
  ('GIP', 'GI£', '£', 'Penny', 'GI', 'Government of Gibraltar', 'GBP', 1, null),
  ('GMD', 'D', null, 'Butut', 'GM', 'Central Bank of The Gambia', null, null, null),
  ('GNF', 'FG', null, null, 'GN', 'Central Bank of the Republic of Guinea', null, null, null),
  ('GTQ', 'Q', null, 'Centavo', 'GT', 'Bank of Guatemala', null, null, null),
  ('GYD', 'G$', '$', 'Cent', 'GY', 'Bank of Guyana', null, null, null),
  ('HKD', 'HK$', '$', 'Cent', 'HK', 'Hong Kong Monetary Authority', 'USD', 7.8, 'Kept between 7.75 and 7.85 per US dollar.'),
  ('HNL', 'L', null, 'Centavo', 'HN', 'Central Bank of Honduras', null, null, null),
  ('HTG', 'G', null, 'Centime', 'HT', 'Bank of the Republic of Haiti', null, null, null),
  ('HUF', 'Ft', null, 'Fillér', 'HU', 'Hungarian National Bank', null, null, 'Fillér are no longer used; invoices are usually in whole forint.'),
  ('IDR', 'Rp', null, 'Sen', 'ID', 'Bank Indonesia', null, null, null),
  ('ILS', '₪', null, 'Agora', 'IL', 'Bank of Israel', null, null, null),
  ('INR', '₹', null, 'Paisa', 'IN', 'Reserve Bank of India', null, null, null),
  ('IQD', 'ID', 'د.ع', 'Fils', 'IQ', 'Central Bank of Iraq', 'USD', null, 'The official rate differs from the market rate.'),
  ('IRR', 'Rl', 'ریال', 'Dinar', 'IR', 'Central Bank of the Islamic Republic of Iran', null, null, 'Prices are often said in toman: 1 toman = 10 rials. Official and market rates differ.'),
  ('ISK', 'kr', null, null, 'IS', 'Central Bank of Iceland', null, null, null),
  ('JMD', 'J$', '$', 'Cent', 'JM', 'Bank of Jamaica', null, null, null),
  ('JOD', 'JD', 'د.أ', 'Fils', 'JO', 'Central Bank of Jordan', 'USD', 0.709, null),
  ('JPY', '¥', '円', null, 'JP', 'Bank of Japan', null, null, null),
  ('KES', 'KSh', null, 'Cent', 'KE', 'Central Bank of Kenya', null, null, null),
  ('KGS', 'som', 'сом', 'Tyiyn', 'KG', 'National Bank of the Kyrgyz Republic', null, null, null),
  ('KHR', '៛', null, 'Sen', 'KH', 'National Bank of Cambodia', null, null, null),
  ('KMF', 'CF', null, null, 'KM', 'Central Bank of the Comoros', 'EUR', 491.96775, null),
  ('KPW', '₩', null, 'Chon', 'KP', 'Central Bank of the Democratic People''s Republic of Korea', null, null, null),
  ('KRW', '₩', '원', null, 'KR', 'Bank of Korea', null, null, null),
  ('KWD', 'KD', 'د.ك', 'Fils', 'KW', 'Central Bank of Kuwait', null, null, 'Pegged to a basket of currencies that is not published.'),
  ('KYD', 'CI$', '$', 'Cent', 'KY', 'Cayman Islands Monetary Authority', 'USD', 0.833333, null),
  ('KZT', '₸', null, 'Tiyn', 'KZ', 'National Bank of Kazakhstan', null, null, null),
  ('LAK', '₭', null, 'Att', 'LA', 'Bank of the Lao P.D.R.', null, null, null),
  ('LBP', 'LL', 'ل.ل', 'Piastre', 'LB', 'Banque du Liban', null, null, null),
  ('LKR', 'Rs', 'රු', 'Cent', 'LK', 'Central Bank of Sri Lanka', null, null, null),
  ('LRD', 'L$', '$', 'Cent', 'LR', 'Central Bank of Liberia', null, null, null),
  ('LSL', 'L', null, 'Sente', 'LS', 'Central Bank of Lesotho', 'ZAR', 1, 'Plural: maloti (M).'),
  ('LYD', 'LD', 'د.ل', 'Dirham', 'LY', 'Central Bank of Libya', null, null, 'Pegged to the IMF special drawing right.'),
  ('MAD', 'DH', 'د.م.', 'Centime', 'MA', 'Bank Al-Maghrib', null, null, 'Kept in a band around a basket of euro and US dollar.'),
  ('MDL', 'L', null, 'Ban', 'MD', 'National Bank of Moldova', null, null, null),
  ('MGA', 'Ar', null, 'Iraimbilanja', 'MG', 'Central Bank of Madagascar', null, null, '1 ariary = 5 iraimbilanja.'),
  ('MKD', 'den', 'ден', 'Deni', 'MK', 'National Bank of the Republic of North Macedonia', null, null, null),
  ('MMK', 'K', null, 'Pya', 'MM', 'Central Bank of Myanmar', null, null, null),
  ('MNT', '₮', null, 'Möngö', 'MN', 'Bank of Mongolia', null, null, null),
  ('MOP', 'MOP$', '$', 'Avo', 'MO', 'Monetary Authority of Macao', 'HKD', 1.03, null),
  ('MRU', 'UM', 'أ.م', 'Khoums', 'MR', 'Central Bank of Mauritania', null, null, '1 ouguiya = 5 khoums.'),
  ('MUR', 'Rs', null, 'Cent', 'MU', 'Bank of Mauritius', null, null, null),
  ('MVR', 'Rf', null, 'Laari', 'MV', 'Maldives Monetary Authority', null, null, null),
  ('MWK', 'K', null, 'Tambala', 'MW', 'Reserve Bank of Malawi', null, null, null),
  ('MXN', 'MX$', '$', 'Centavo', 'MX', 'Bank of Mexico', null, null, null),
  ('MYR', 'RM', null, 'Sen', 'MY', 'Bank Negara Malaysia', null, null, null),
  ('MZN', 'MT', null, 'Centavo', 'MZ', 'Bank of Mozambique', null, null, null),
  ('NAD', 'N$', '$', 'Cent', 'NA', 'Bank of Namibia', 'ZAR', 1, null),
  ('NGN', '₦', null, 'Kobo', 'NG', 'Central Bank of Nigeria', null, null, null),
  ('NIO', 'C$', null, 'Centavo', 'NI', 'Central Bank of Nicaragua', null, null, null),
  ('NOK', 'kr', null, 'Øre', 'NO', 'Norges Bank', null, null, null),
  ('NPR', 'Rs', 'रू', 'Paisa', 'NP', 'Nepal Rastra Bank', 'INR', 1.6, null),
  ('NZD', 'NZ$', '$', 'Cent', 'NZ', 'Reserve Bank of New Zealand', null, null, null),
  ('OMR', 'RO', 'ر.ع.', 'Baisa', 'OM', 'Central Bank of Oman', 'USD', 0.3845, null),
  ('PAB', 'B/.', null, 'Centésimo', 'PA', 'National Bank of Panama', 'USD', 1, 'Only coins; US dollar notes are used in Panama.'),
  ('PEN', 'S/', null, 'Céntimo', 'PE', 'Central Reserve Bank of Peru', null, null, null),
  ('PGK', 'K', null, 'Toea', 'PG', 'Bank of Papua New Guinea', null, null, null),
  ('PHP', '₱', null, 'Sentimo', 'PH', 'Bangko Sentral ng Pilipinas', null, null, null),
  ('PKR', 'Rs', 'روپے', 'Paisa', 'PK', 'State Bank of Pakistan', null, null, null),
  ('PLN', 'zł', null, 'Grosz', 'PL', 'National Bank of Poland', null, null, null),
  ('PYG', '₲', null, null, 'PY', 'Central Bank of Paraguay', null, null, null),
  ('QAR', 'QR', 'ر.ق', 'Dirham', 'QA', 'Qatar Central Bank', 'USD', 3.64, null),
  ('RON', 'lei', null, 'Ban', 'RO', 'National Bank of Romania', null, null, null),
  ('RSD', 'din.', 'дин.', 'Para', 'RS', 'National Bank of Serbia', null, null, null),
  ('RUB', '₽', null, 'Kopeck', 'RU', 'Central Bank of the Russian Federation', null, null, null),
  ('RWF', 'FRw', null, null, 'RW', 'National Bank of Rwanda', null, null, null),
  ('SAR', 'SR', 'ر.س', 'Halala', 'SA', 'Saudi Central Bank', 'USD', 3.75, null),
  ('SBD', 'SI$', '$', 'Cent', 'SB', 'Central Bank of Solomon Islands', null, null, null),
  ('SCR', 'SR', null, 'Cent', 'SC', 'Central Bank of Seychelles', null, null, null),
  ('SDG', 'LS', 'ج.س', 'Piastre', 'SD', 'Central Bank of Sudan', null, null, null),
  ('SEK', 'kr', null, 'Öre', 'SE', 'Sveriges Riksbank', null, null, null),
  ('SGD', 'S$', '$', 'Cent', 'SG', 'Monetary Authority of Singapore', null, null, null),
  ('SHP', 'SH£', '£', 'Penny', 'SH', 'Government of Saint Helena', 'GBP', 1, null),
  ('SLE', 'Le', null, 'Cent', 'SL', 'Bank of Sierra Leone', null, null, 'Replaced SLL in 2022: 1 new leone = 1,000 old leones.'),
  ('SOS', 'Sh.So.', 'S', 'Cent', 'SO', 'Central Bank of Somalia', null, null, null),
  ('SRD', 'Sr$', '$', 'Cent', 'SR', 'Central Bank of Suriname', null, null, null),
  ('SSP', 'SS£', '£', 'Piastre', 'SS', 'Bank of South Sudan', null, null, null),
  ('STN', 'Db', null, 'Cêntimo', 'ST', 'Central Bank of São Tomé and Príncipe', 'EUR', 24.5, null),
  ('SVC', '₡', null, 'Centavo', 'SV', 'Central Reserve Bank of El Salvador', 'USD', 8.75, 'No longer in circulation: El Salvador has used the US dollar since 2001.'),
  ('SYP', 'LS', 'ل.س', 'Piastre', 'SY', 'Central Bank of Syria', null, null, 'New pound since 1 January 2026: 1 new pound = 100 old pounds, same code SYP. Check which pound a price or a rate means.'),
  ('SZL', 'E', null, 'Cent', 'SZ', 'Central Bank of Eswatini', 'ZAR', 1, 'Plural: emalangeni (E).'),
  ('THB', '฿', null, 'Satang', 'TH', 'Bank of Thailand', null, null, null),
  ('TJS', 'SM', 'сом.', 'Diram', 'TJ', 'National Bank of Tajikistan', null, null, null),
  ('TMT', 'm', null, 'Tenge', 'TM', 'Central Bank of Turkmenistan', 'USD', 3.5, null),
  ('TND', 'DT', 'د.ت', 'Millime', 'TN', 'Central Bank of Tunisia', null, null, null),
  ('TOP', 'T$', null, 'Seniti', 'TO', 'National Reserve Bank of Tonga', null, null, null),
  ('TRY', '₺', null, 'Kuruş', 'TR', 'Central Bank of the Republic of Türkiye', null, null, null),
  ('TTD', 'TT$', '$', 'Cent', 'TT', 'Central Bank of Trinidad and Tobago', null, null, null),
  ('TWD', 'NT$', '元', 'Cent', 'TW', 'Central Bank of the Republic of China (Taiwan)', null, null, null),
  ('TZS', 'TSh', null, 'Cent', 'TZ', 'Bank of Tanzania', null, null, null),
  ('UAH', '₴', 'грн', 'Kopiyka', 'UA', 'National Bank of Ukraine', null, null, null),
  ('UGX', 'USh', null, null, 'UG', 'Bank of Uganda', null, null, null),
  ('USD', '$', null, 'Cent', 'US', 'Federal Reserve System', null, null, null),
  ('UYU', '$U', '$', 'Centésimo', 'UY', 'Central Bank of Uruguay', null, null, null),
  ('UZS', 'soʻm', 'сўм', 'Tiyin', 'UZ', 'Central Bank of the Republic of Uzbekistan', null, null, null),
  ('VED', 'Bs.D', null, 'Céntimo', 'VE', 'Central Bank of Venezuela', null, null, 'Same money as VES. Invoices and banks normally use VES.'),
  ('VES', 'Bs.', null, 'Céntimo', 'VE', 'Central Bank of Venezuela', null, null, null),
  ('VND', '₫', null, null, 'VN', 'State Bank of Vietnam', null, null, null),
  ('VUV', 'VT', null, null, 'VU', 'Reserve Bank of Vanuatu', null, null, null),
  ('WST', 'WS$', '$', 'Sene', 'WS', 'Central Bank of Samoa', null, null, 'Pegged to a basket of currencies.'),
  ('XAF', 'FCFA', null, null, null, 'Bank of Central African States', 'EUR', 655.957, 'Shared by 6 countries of Central Africa. Same value as XOF, but not accepted in its place.'),
  ('XCD', 'EC$', '$', 'Cent', null, 'Eastern Caribbean Central Bank', 'USD', 2.7, 'Shared by 8 members of the Eastern Caribbean Currency Union.'),
  ('XCG', 'Cg.', null, 'Cent', 'CW', 'Central Bank of Curaçao and Sint Maarten', 'USD', 1.79, 'Replaced the Netherlands Antillean guilder (ANG) on 31 March 2025, one to one.'),
  ('XOF', 'F CFA', null, null, null, 'Central Bank of West African States', 'EUR', 655.957, 'Shared by 8 countries of West Africa. Same value as XAF, but not accepted in its place.'),
  ('XPF', 'CFPF', 'F', null, null, 'Institut d''émission d''outre-mer', 'EUR', 119.331742, 'Used in French Polynesia, New Caledonia and Wallis and Futuna.'),
  ('YER', 'YRl', 'ر.ي', 'Fils', 'YE', 'Central Bank of Yemen', null, null, 'The rate differs between Aden and Sana''a.'),
  ('ZAR', 'R', null, 'Cent', 'ZA', 'South African Reserve Bank', null, null, null),
  ('ZMW', 'K', null, 'Ngwee', 'ZM', 'Bank of Zambia', null, null, null),
  ('ZWG', 'ZiG', null, null, 'ZW', 'Reserve Bank of Zimbabwe', null, null, 'Started in April 2024 in place of the Zimbabwe dollar (ZWL).')
), m(minor_unit, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko) as (values
  ('Agora', 'أغورة', 'Agora', 'Agora', 'Agora', '阿高洛', 'Agora', 'अगोरा', 'Agora', 'アゴラ', 'Агора', '아고라'),
  ('Att', 'آت', 'Att', 'Att', 'Att', '阿特', 'Att', 'अट्ट', 'Att', 'アット', 'Ат', '아트'),
  ('Avo', 'أفو', 'Avo', 'Avo', 'Avo', '仙', 'Avo', 'अवो', 'Avo', 'アボ', 'Аво', '아부'),
  ('Baisa', 'بيسة', 'Baisa', 'Baisa', 'Baisa', '派沙', 'Baisa', 'बैसा', 'Baisa', 'バイサ', 'Байса', '바이사'),
  ('Ban', 'بان', 'Ban', 'Ban', 'Ban', '巴尼', 'Ban', 'बान', 'Ban', 'バン', 'Бан', '반'),
  ('Butut', 'بوتوت', 'Butut', 'Butut', 'Butut', '布图特', 'Butut', 'बुतुत', 'Butut', 'ブトゥツ', 'Бутут', '부투트'),
  ('Cent', 'سنت', 'Sent', 'Cent', 'Centavo', '分', 'Cent', 'सेंट', 'Cêntimo', 'セント', 'Цент', '센트'),
  ('Centavo', 'سنتافو', 'Centavo', 'Centavo', 'Centavo', '分', 'Centavo', 'सेंटावो', 'Centavo', 'センタボ', 'Сентаво', '센타보'),
  ('Centésimo', 'سنتيسيمو', 'Centésimo', 'Centésimo', 'Centésimo', '分', 'Centésimo', 'सेंटेसिमो', 'Centésimo', 'センテシモ', 'Сентесимо', '센테시모'),
  ('Centime', 'سنتيم', 'Santim', 'Centime', 'Céntimo', '分', 'Centime', 'सांतीम', 'Cêntimo', 'サンチーム', 'Сантим', '상팀'),
  ('Céntimo', 'سنتيمو', 'Céntimo', 'Céntimo', 'Céntimo', '分', 'Céntimo', 'सेंटिमो', 'Cêntimo', 'センティモ', 'Сентимо', '센티모'),
  ('Cêntimo', 'سنتيمو', 'Cêntimo', 'Cêntimo', 'Céntimo', '分', 'Cêntimo', 'सेंटिमो', 'Cêntimo', 'センティモ', 'Сентимо', '센티무'),
  ('Chhertum', 'شرتوم', 'Chhertum', 'Chhertum', 'Chhertum', '切特鲁姆', 'Chhertum', 'छेरतुम', 'Chhertum', 'チェルタム', 'Четрум', '체트룸'),
  ('Chon', 'تشون', 'Chon', 'Chon', 'Chon', '钱', 'Chon', 'चोन', 'Chon', 'チョン', 'Чон', '전'),
  ('Deni', 'ديني', 'Deni', 'Deni', 'Deni', '代尼', 'Deni', 'देनी', 'Deni', 'デニ', 'Дени', '데니'),
  ('Dinar', 'دينار', 'Dinar', 'Dinar', 'Dinar', '第纳尔', 'Dinar', 'दीनार', 'Dinar', 'ディナール', 'Динар', '디나르'),
  ('Diram', 'ديرام', 'Diram', 'Diram', 'Diram', '迪拉姆', 'Diram', 'दिराम', 'Diram', 'ディラム', 'Дирам', '디람'),
  ('Dirham', 'درهم', 'Dirhem', 'Dirham', 'Dírham', '迪拉姆', 'Dirham', 'दिरहम', 'Dirham', 'ディルハム', 'Дирхам', '디르함'),
  ('Fen', 'فن', 'Fen', 'Fen', 'Fen', '分', 'Fen', 'फ़ेन', 'Fen', '分', 'Фэнь', '펀'),
  ('Fening', 'فينينغ', 'Fening', 'Fening', 'Fening', '芬尼', 'Fening', 'फ़ेनिंग', 'Fening', 'フェニング', 'Фенинг', '페닝'),
  ('Fillér', 'فيلر', 'Fillér', 'Fillér', 'Fillér', '菲勒', 'Fillér', 'फ़िलर', 'Fillér', 'フィレール', 'Филлер', '필레르'),
  ('Fils', 'فلس', 'Fils', 'Fils', 'Fils', '费尔', 'Fils', 'फ़िल्स', 'Fils', 'フィルス', 'Филс', '필스'),
  ('Grosz', 'غروش', 'Grosz', 'Grosz', 'Grosz', '格罗希', 'Grosz', 'ग्रोश', 'Grosz', 'グロシュ', 'Грош', '그로시'),
  ('Haler', 'هالر', 'Haler', 'Haler', 'Haler', '哈莱士', 'Heller', 'हेलर', 'Haler', 'ハレーシュ', 'Геллер', '할레르'),
  ('Halala', 'هللة', 'Halala', 'Halala', 'Halala', '哈拉拉', 'Halala', 'हलाला', 'Halala', 'ハララ', 'Халала', '할랄라'),
  ('Iraimbilanja', 'إرايمبيلانجا', 'Iraimbilanja', 'Iraimbilanja', 'Iraimbilanja', '伊莱姆比兰贾', 'Iraimbilanja', 'इराइमबिलान्जा', 'Iraimbilanja', 'イライムビランジャ', 'Ираймбиланья', '이라임빌란자'),
  ('Khoums', 'خمس', 'Khoums', 'Khoums', 'Khoums', '胡姆斯', 'Khoums', 'खूम्स', 'Khoums', 'クム', 'Хумс', '쿰'),
  ('Kobo', 'كوبو', 'Kobo', 'Kobo', 'Kobo', '考包', 'Kobo', 'कोबो', 'Kobo', 'コボ', 'Кобо', '코보'),
  ('Kopeck', 'كوبيك', 'Kopek', 'Kopeck', 'Kopek', '戈比', 'Kopeke', 'कोपेक', 'Copeque', 'コペイカ', 'Копейка', '코페이카'),
  ('Kopiyka', 'كوبيكا', 'Kopiyka', 'Kopiyka', 'Kopiyka', '戈比', 'Kopijka', 'कोपियका', 'Kopiyka', 'コピーイカ', 'Копейка', '코피이카'),
  ('Kuruş', 'قرش', 'Kuruş', 'Kuruş', 'Kuruş', '库鲁什', 'Kuruş', 'कुरुश', 'Kuruş', 'クルシュ', 'Куруш', '쿠루쉬'),
  ('Laari', 'لاري', 'Laari', 'Laari', 'Laari', '拉里', 'Laari', 'लारी', 'Laari', 'ラーリ', 'Лари', '라리'),
  ('Luma', 'لوما', 'Luma', 'Luma', 'Luma', '卢马', 'Luma', 'लुमा', 'Luma', 'ルマ', 'Лума', '루마'),
  ('Millime', 'مليم', 'Milim', 'Millime', 'Milésimo', '米利姆', 'Millime', 'मिलीम', 'Milésimo', 'ミリーム', 'Миллим', '밀림'),
  ('Möngö', 'مونغو', 'Möngö', 'Möngö', 'Möngö', '蒙戈', 'Möngö', 'मोंगो', 'Möngö', 'モンゴ', 'Мунгу', '뭉'),
  ('Ngwee', 'نغوي', 'Ngwee', 'Ngwee', 'Ngwee', '恩韦', 'Ngwee', 'न्ग्वी', 'Ngwee', 'ングウェー', 'Нгве', '응웨'),
  ('Øre', 'أوره', 'Øre', 'Øre', 'Øre', '欧尔', 'Øre', 'ओरे', 'Øre', 'オーレ', 'Эре', '외레'),
  ('Öre', 'أوره', 'Öre', 'Öre', 'Öre', '欧尔', 'Öre', 'ओरे', 'Öre', 'オーレ', 'Эре', '외레'),
  ('Paisa', 'بيسة', 'Paisa', 'Paisa', 'Paisa', '派萨', 'Paisa', 'पैसा', 'Paisa', 'パイサ', 'Пайса', '파이사'),
  ('Para', 'بارة', 'Para', 'Para', 'Para', '帕拉', 'Para', 'पारा', 'Para', 'パラ', 'Пара', '파라'),
  ('Penny', 'بنس', 'Peni', 'Penny', 'Penique', '便士', 'Penny', 'पेनी', 'Pêni', 'ペニー', 'Пенни', '페니'),
  ('Pesewa', 'بيسيوا', 'Pesewa', 'Pesewa', 'Pesewa', '比塞瓦', 'Pesewa', 'पेसेवा', 'Pesewa', 'ペセワ', 'Песева', '페세와'),
  ('Piastre', 'قرش', 'Kuruş', 'Piastre', 'Piastra', '皮阿斯特', 'Piaster', 'पियास्त्र', 'Piastra', 'ピアストル', 'Пиастр', '피아스터'),
  ('Poisha', 'بويشا', 'Poisha', 'Poisha', 'Poisha', '波依沙', 'Poisha', 'पोइशा', 'Poisha', 'ポイシャ', 'Пойша', '포이샤'),
  ('Pul', 'بول', 'Pul', 'Pul', 'Pul', '普尔', 'Pul', 'पुल', 'Pul', 'プル', 'Пул', '풀'),
  ('Pya', 'بيا', 'Pya', 'Pya', 'Pya', '分', 'Pya', 'प्या', 'Pya', 'ピャー', 'Пья', '퍄'),
  ('Qepik', 'قبيك', 'Kepik', 'Qepik', 'Qepik', '戈比克', 'Qəpik', 'क़ेपिक', 'Qepik', 'ギャピク', 'Гяпик', '게피크'),
  ('Qindarka', 'قنداركة', 'Qindarka', 'Qindarka', 'Qindarka', '昆塔', 'Qindarka', 'किंदार्का', 'Qindarka', 'チンダルカ', 'Киндарка', '친다르카'),
  ('Rappen', 'رابن', 'Rappen', 'Centime', 'Céntimo', '生丁', 'Rappen', 'रापेन', 'Cêntimo', 'ラッペン', 'Раппен', '라펜'),
  ('Santim', 'سنتيم', 'Santim', 'Santim', 'Santim', '分', 'Santim', 'सैंटिम', 'Santim', 'サンティム', 'Сантим', '산팀'),
  ('Satang', 'ساتانغ', 'Satang', 'Satang', 'Satang', '萨当', 'Satang', 'सतांग', 'Satang', 'サタン', 'Сатанг', '사땅'),
  ('Sen', 'سن', 'Sen', 'Sen', 'Sen', '仙', 'Sen', 'सेन', 'Sen', 'セン', 'Сен', '센'),
  ('Sene', 'سيني', 'Sene', 'Sene', 'Sene', '塞内', 'Sene', 'सेने', 'Sene', 'セネ', 'Сене', '세네'),
  ('Seniti', 'سينيتي', 'Seniti', 'Seniti', 'Seniti', '塞尼提', 'Seniti', 'सेनिटी', 'Seniti', 'セニティ', 'Сенити', '세니티'),
  ('Sente', 'سينتي', 'Sente', 'Sente', 'Sente', '分', 'Sente', 'सेंटे', 'Sente', 'センテ', 'Сенте', '센테'),
  ('Sentimo', 'سنتيمو', 'Sentimo', 'Sentimo', 'Centavo', '分', 'Sentimo', 'सेंटिमो', 'Centavo', 'センティモ', 'Сентимо', '센티모'),
  ('Tambala', 'تامبالا', 'Tambala', 'Tambala', 'Tambala', '坦巴拉', 'Tambala', 'तांबाला', 'Tambala', 'タンバラ', 'Тамбала', '탐발라'),
  ('Tenge', 'تينغي', 'Tenge', 'Tenge', 'Tenge', '腾格', 'Tenge', 'तेंगे', 'Tenge', 'テンゲ', 'Теньге', '텡게'),
  ('Tetri', 'تتري', 'Tetri', 'Tetri', 'Tetri', '特特里', 'Tetri', 'तेत्री', 'Tetri', 'テトリ', 'Тетри', '테트리'),
  ('Thebe', 'ثيبي', 'Thebe', 'Thebe', 'Thebe', '泰贝', 'Thebe', 'थेबे', 'Thebe', 'テベ', 'Тхебе', '테베'),
  ('Tiyin', 'تيين', 'Tiyin', 'Tiyin', 'Tiyin', '提因', 'Tiyin', 'तियिन', 'Tiyin', 'ティイン', 'Тийин', '티인'),
  ('Tiyn', 'تيين', 'Tiyn', 'Tiyn', 'Tiyn', '腾', 'Tiyn', 'तियन', 'Tiyn', 'ティイン', 'Тиын', '티인'),
  ('Toea', 'تويا', 'Toea', 'Toea', 'Toea', '托亚', 'Toea', 'तोइया', 'Toea', 'トエア', 'Тоэа', '토에아'),
  ('Tyiyn', 'تيين', 'Tıyın', 'Tyiyn', 'Tyiyn', '提因', 'Tyiyn', 'तियिन', 'Tyiyn', 'ティイン', 'Тыйын', '티인')
)
update md.cur c
   set symbol = case when c.symbol is null or btrim(c.symbol) in ('', c.cur_code) then v.symbol else c.symbol end,
       decimals = case when v.code in ('BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF') then 0
                       when v.code in ('BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND') then 3 else 2 end,
       symbol_local = coalesce(c.symbol_local, v.symbol_local),
       flag = coalesce(c.flag, '/flags/32/' || lower(case v.code when 'EUR' then 'eu' else v.main_country end) || '.png'),
       minor_unit = coalesce(c.minor_unit, v.minor_unit),
       minor_unit_ar = coalesce(c.minor_unit_ar, m.ar),
       minor_unit_tr = coalesce(c.minor_unit_tr, m.tr),
       minor_unit_fr = coalesce(c.minor_unit_fr, m.fr),
       minor_unit_es = coalesce(c.minor_unit_es, m.es),
       minor_unit_zh = coalesce(c.minor_unit_zh, m.zh),
       minor_unit_de = coalesce(c.minor_unit_de, m.de),
       minor_unit_hi = coalesce(c.minor_unit_hi, m.hi),
       minor_unit_pt = coalesce(c.minor_unit_pt, m.pt),
       minor_unit_ja = coalesce(c.minor_unit_ja, m.ja),
       minor_unit_ru = coalesce(c.minor_unit_ru, m.ru),
       minor_unit_ko = coalesce(c.minor_unit_ko, m.ko),
       minor_per_unit = coalesce(c.minor_per_unit, case when v.minor_unit is null then null when v.code in ('MGA', 'MRU') then 5
                                                         when v.code in ('BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND') then 1000 else 100 end),
       main_country = coalesce(c.main_country, v.main_country),
       countries = (select string_agg(distinct n.cnt_code, ', ' order by n.cnt_code) from md.cnt n where n.cur_code = c.cur_code and n.tenant_id = c.tenant_id),
       central_bank = coalesce(c.central_bank, v.central_bank),
       pegged_to = coalesce(c.pegged_to, v.pegged_to),
       peg_rate = coalesce(c.peg_rate, v.peg_rate),
       notes = coalesce(c.notes, v.notes),
       updated_at = now()
  from v left join m on m.minor_unit = v.minor_unit
 where c.cur_code = v.code and c.tenant_id = 'a1000000-0000-0000-0000-000000000001';

-- 5. Names. Two English spellings; their translations stay, so the new spelling is known before the name changes.
insert into public.name_translations (en, kind, source, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
select n.new, 'name', 'master data', c.cur_name_ar, c.cur_name_tr, c.cur_name_fr, c.cur_name_es, c.cur_name_zh, c.cur_name_de, c.cur_name_hi, c.cur_name_pt, c.cur_name_ja, c.cur_name_ru, c.cur_name_ko
  from (values ('GYD', 'Guyanaese Dollar', 'Guyanese Dollar'), ('KGS', 'Kyrgystani Som', 'Kyrgyzstani Som')) n(code, old, new)
  join md.cur c on c.cur_code = n.code and c.cur_name = n.old and c.tenant_id = 'a1000000-0000-0000-0000-000000000001'
on conflict do nothing;
update md.cur c set cur_name = n.new, updated_at = now()
  from (values ('GYD', 'Guyanaese Dollar', 'Guyanese Dollar'), ('KGS', 'Kyrgystani Som', 'Kyrgyzstani Som')) n(code, old, new)
 where c.cur_code = n.code and c.cur_name = n.old;
-- Arabic: one name had Cyrillic letters in it, one another spelling of peso than the rest. Turkish: endings.
update md.cur c set cur_name_ar = n.new, updated_at = now()
  from (values ('GTQ', 'كتزال غواتيمالي'), ('DOP', 'البيزو الدومينيكاني')) n(code, new)
 where c.cur_code = n.code and c.cur_name_ar is distinct from n.new;
update md.cur c set cur_name_tr = n.new, updated_at = now()
  from (values ('AOA', 'Angola kvanzası', 'Angola Kvanzası'), ('ARS', 'Arjantin Peso', 'Arjantin Pesosu'), ('CUP', 'Küba Peso', 'Küba Pesosu'),
               ('MXN', 'Meksika Pezosu', 'Meksika Pesosu'), ('PHP', 'Filipin Pezosu', 'Filipin Pesosu'), ('PYG', 'Paraguay Guarani', 'Paraguay Guaranisi'),
               ('LSL', 'Lesotho Loti', 'Lesotho Lotisi'), ('VUV', 'Vanuatu Vatu', 'Vanuatu Vatusu'), ('WST', 'Samoa Tala''sı', 'Samoa Talası'),
               ('TJS', 'Tacikistan somonisi', 'Tacikistan Somonisi')) n(code, old, new)
 where c.cur_code = n.code and c.cur_name_tr = n.old;
update md.cur c set cur_name_zh = '西非CFA法郎', updated_at = now() where c.cur_code = 'XOF' and c.cur_name_zh = '西非法郎';
update md.cur c set cur_name_zh = '中非CFA法郎', updated_at = now() where c.cur_code = 'XAF' and c.cur_name_zh = '中非 CFA 法郎';
-- A capital at the start, as in the other names.
update md.cur c
   set cur_name_fr = upper(left(cur_name_fr, 1)) || substr(cur_name_fr, 2), cur_name_es = upper(left(cur_name_es, 1)) || substr(cur_name_es, 2),
       cur_name_pt = upper(left(cur_name_pt, 1)) || substr(cur_name_pt, 2), cur_name_ru = upper(left(cur_name_ru, 1)) || substr(cur_name_ru, 2),
       updated_at = now()
 where left(cur_name_fr, 1) <> upper(left(cur_name_fr, 1)) or left(cur_name_es, 1) <> upper(left(cur_name_es, 1))
    or left(cur_name_pt, 1) <> upper(left(cur_name_pt, 1)) or left(cur_name_ru, 1) <> upper(left(cur_name_ru, 1));

-- 6. The new texts in the other 11 languages (translation queue), and the note for the in-app documentation.
select public.fn_ui_queue(array(
  select distinct x from md.cur c, unnest(array[c.central_bank, c.notes]) x where x is not null
  union
  select n ->> 'n' from public.mdx_tables t, jsonb_array_elements(t.cols) n where t.code = 'CUR'))
 where exists (select 1 from public.mdx_tables where code = 'CUR');
select public.fn_app_change_note('Master Data', 'The Currency list now has the real symbol of every currency (also in the local script), the ISO number, the decimals of ISO 4217, the smaller unit (cent, piastre, fils) in 12 languages and how many make one unit, a flag, the main country and all countries that use it, the central bank, the currency and rate it is fixed to, and notes. Everybody who can open Master Data sees them.')
 where exists (select 1 from public.mdx_tables where code = 'CUR');
