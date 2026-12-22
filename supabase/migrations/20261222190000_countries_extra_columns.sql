-- Countries (Master Data list CNT, table md.cnt): 13 extra columns, and the empty ISO3, REGION and CUR_CODE values filled.
-- Values that somebody already entered are not changed. Public reference data only.
-- Sources: ISO 3166-1 and UN M49 (datasets/country-codes, mledoze/countries), Unicode CLDR 49 (currencies in use, weekends),
-- IANA time zones, and the member lists of the WTO and of each trade bloc, checked December 2026.
set local lock_timeout = '3s';

-- 1. Columns
alter table md.cnt
  add column if not exists iso_num text,
  add column if not exists official_name text,
  add column if not exists continent text,
  add column if not exists subregion text,
  add column if not exists capital text,
  add column if not exists languages text,
  add column if not exists calling_code text,
  add column if not exists time_zone text,
  add column if not exists utc_offset text,
  add column if not exists weekend text,
  add column if not exists landlocked boolean,
  add column if not exists trade_blocs text,
  add column if not exists wto_member boolean;
comment on column md.cnt.iso_num is 'ISO 3166-1 numeric code, three digits (customs declarations, EDI). Text, to keep the leading zeros.';
comment on column md.cnt.official_name is 'Official English name, for contracts and certificates.';
comment on column md.cnt.continent is 'Continent.';
comment on column md.cnt.subregion is 'UN M49 subregion, for example Northern Africa. Empty for Antarctica and its islands.';
comment on column md.cnt.capital is 'Capital, or main town of a territory.';
comment on column md.cnt.languages is 'Main official or working languages.';
comment on column md.cnt.calling_code is 'International phone prefix, for example +20.';
comment on column md.cnt.time_zone is 'IANA time zone of the capital.';
comment on column md.cnt.utc_offset is 'Time difference from UTC at the capital; "standard / summer" when the clock changes. As of 2026.';
comment on column md.cnt.weekend is 'Weekly days off for most offices, for planning pick-ups and customs. Some regions differ.';
comment on column md.cnt.landlocked is 'Y = no sea coast, so sea freight needs a port in another country.';
comment on column md.cnt.trade_blocs is 'Trade blocs the country is a member of, separated by commas. Membership only: whether goods get a lower duty is decided by the origin rules (item.origin_group_country).';
comment on column md.cnt.wto_member is 'Y = WTO member, N = not a member, empty = a territory without its own membership.';

-- 2. Show them in the list, before ACTIVE. The trigger on public.mdx_tables builds the view public.mdx_rows again.
update public.mdx_tables t
   set cols = (select jsonb_agg(x.c order by x.k, x.o) from (
                 select c, case when c ->> 'n' = 'ACTIVE' then 3 else 1 end k, o from jsonb_array_elements(t.cols) with ordinality e(c, o)
                 union all
                 select c, 2, o from jsonb_array_elements('[{"n": "ISO_NUM", "t": "text"}, {"n": "OFFICIAL_NAME", "t": "text"}, {"n": "CONTINENT", "t": "text"}, {"n": "SUBREGION", "t": "text"}, {"n": "CAPITAL", "t": "text"}, {"n": "LANGUAGES", "t": "text"}, {"n": "CALLING_CODE", "t": "text"}, {"n": "TIME_ZONE", "t": "text"}, {"n": "UTC_OFFSET", "t": "text"}, {"n": "WEEKEND", "t": "text"}, {"n": "LANDLOCKED", "t": "yesno"}, {"n": "TRADE_BLOCS", "t": "text"}, {"n": "WTO_MEMBER", "t": "yesno"}]'::jsonb)
                   with ordinality n(c, o)) x),
       updated_at = now()
 where t.code = 'CNT' and not t.cols @> '[{"n": "ISO_NUM"}]';

-- A database built from the files has no rows in public.mdx_tables, so there the view gets the same columns here.
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); v_old text := '''TRADE_AGREEMENT'', cnt.trade_agreement, '; v_new text;
begin
  if exists (select 1 from public.mdx_tables where code = 'CNT') then return; end if;
  v_new := v_old || $v$'ISO_NUM', cnt.iso_num, 'OFFICIAL_NAME', cnt.official_name, 'CONTINENT', cnt.continent, 'SUBREGION', cnt.subregion, 'CAPITAL', cnt.capital, 'LANGUAGES', cnt.languages, 'CALLING_CODE', cnt.calling_code, 'TIME_ZONE', cnt.time_zone, 'UTC_OFFSET', cnt.utc_offset, 'WEEKEND', cnt.weekend, 'LANDLOCKED', case when cnt.landlocked then 'Y' when not cnt.landlocked then 'N' end, 'TRADE_BLOCS', cnt.trade_blocs, 'WTO_MEMBER', case when cnt.wto_member then 'Y' when not cnt.wto_member then 'N' end, $v$;
  if position(v_old in v) = 0 then raise exception 'public.mdx_rows: the country columns were not found'; end if;
  execute 'create or replace view public.mdx_rows as ' || replace(v, v_old, v_new);
end $do$;

-- 3. Values. Empty cells only: an existing value stays.
with v(code, iso3, cur, iso_num, official_name, continent, subregion, capital, languages, calling_code, time_zone, utc_offset, weekend, landlocked, trade_blocs, wto_member) as (values
  ('AD', 'AND', 'EUR', '020', 'Principality of Andorra', 'Europe', 'Southern Europe', 'Andorra la Vella', 'Catalan', '+376', 'Europe/Andorra', '+01:00 / +02:00', 'Sat, Sun', true, null, false),
  ('AE', 'ARE', 'AED', '784', 'United Arab Emirates', 'Asia', 'Western Asia', 'Abu Dhabi', 'Arabic', '+971', 'Asia/Dubai', '+04:00', 'Sat, Sun', false, 'GCC, GAFTA', true),
  ('AF', 'AFG', 'AFN', '004', 'Islamic Republic of Afghanistan', 'Asia', 'Southern Asia', 'Kabul', 'Dari, Pashto, Turkmen', '+93', 'Asia/Kabul', '+04:30', 'Fri, Sat', true, null, true),
  ('AG', 'ATG', 'XCD', '028', 'Antigua and Barbuda', 'North America', 'Caribbean', 'Saint John''s', 'English', '+1 268', 'America/Antigua', '-04:00', 'Sat, Sun', false, null, true),
  ('AI', 'AIA', 'XCD', '660', 'Anguilla', 'North America', 'Caribbean', 'The Valley', 'English', '+1 264', 'America/Anguilla', '-04:00', 'Sat, Sun', false, null, null),
  ('AL', 'ALB', 'ALL', '008', 'Republic of Albania', 'Europe', 'Southern Europe', 'Tirana', 'Albanian', '+355', 'Europe/Tirane', '+01:00 / +02:00', 'Sat, Sun', false, null, true),
  ('AM', 'ARM', 'AMD', '051', 'Republic of Armenia', 'Asia', 'Western Asia', 'Yerevan', 'Armenian', '+374', 'Asia/Yerevan', '+04:00', 'Sat, Sun', true, 'EAEU', true),
  ('AO', 'AGO', 'AOA', '024', 'Republic of Angola', 'Africa', 'Middle Africa', 'Luanda', 'Portuguese', '+244', 'Africa/Luanda', '+01:00', 'Sat, Sun', false, 'AFCFTA, SADC', true),
  ('AQ', 'ATA', null, '010', 'Antarctica', 'Antarctica', null, null, null, '+672', null, null, null, false, null, null),
  ('AR', 'ARG', 'ARS', '032', 'Argentine Republic', 'South America', 'South America', 'Buenos Aires', 'Guaraní, Spanish', '+54', 'America/Argentina/Buenos_Aires', '-03:00', 'Sat, Sun', false, 'MERCOSUR', true),
  ('AS', 'ASM', 'USD', '016', 'American Samoa', 'Oceania', 'Polynesia', 'Pago Pago', 'English, Samoan', '+1 684', 'Pacific/Pago_Pago', '-11:00', 'Sat, Sun', false, null, null),
  ('AT', 'AUT', 'EUR', '040', 'Republic of Austria', 'Europe', 'Western Europe', 'Vienna', 'German', '+43', 'Europe/Vienna', '+01:00 / +02:00', 'Sat, Sun', true, 'EU', true),
  ('AU', 'AUS', 'AUD', '036', 'Commonwealth of Australia', 'Oceania', 'Australia and New Zealand', 'Canberra', 'English', '+61', 'Australia/Sydney', '+10:00 / +11:00', 'Sat, Sun', false, null, true),
  ('AW', 'ABW', 'AWG', '533', 'Aruba', 'North America', 'Caribbean', 'Oranjestad', 'Dutch, Papiamento', '+297', 'America/Aruba', '-04:00', 'Sat, Sun', false, null, null),
  ('AX', 'ALA', 'EUR', '248', 'Åland Islands', 'Europe', 'Northern Europe', 'Mariehamn', 'Swedish', '+358', 'Europe/Mariehamn', '+02:00 / +03:00', 'Sat, Sun', false, null, null),
  ('AZ', 'AZE', 'AZN', '031', 'Republic of Azerbaijan', 'Asia', 'Western Asia', 'Baku', 'Azerbaijani', '+994', 'Asia/Baku', '+04:00', 'Sat, Sun', true, null, false),
  ('BA', 'BIH', 'BAM', '070', 'Bosnia and Herzegovina', 'Europe', 'Southern Europe', 'Sarajevo', 'Bosnian, Croatian, Serbian', '+387', 'Europe/Sarajevo', '+01:00 / +02:00', 'Sat, Sun', false, null, false),
  ('BB', 'BRB', 'BBD', '052', 'Barbados', 'North America', 'Caribbean', 'Bridgetown', 'English', '+1 246', 'America/Barbados', '-04:00', 'Sat, Sun', false, null, true),
  ('BD', 'BGD', 'BDT', '050', 'People''s Republic of Bangladesh', 'Asia', 'Southern Asia', 'Dhaka', 'Bengali', '+880', 'Asia/Dhaka', '+06:00', 'Fri, Sat', false, null, true),
  ('BE', 'BEL', 'EUR', '056', 'Kingdom of Belgium', 'Europe', 'Western Europe', 'Brussels', 'German, French, Dutch', '+32', 'Europe/Brussels', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('BF', 'BFA', 'XOF', '854', 'Burkina Faso', 'Africa', 'Western Africa', 'Ouagadougou', 'French', '+226', 'Africa/Ouagadougou', '+00:00', 'Sat, Sun', true, 'AFCFTA', true),
  ('BG', 'BGR', 'EUR', '100', 'Republic of Bulgaria', 'Europe', 'Eastern Europe', 'Sofia', 'Bulgarian', '+359', 'Europe/Sofia', '+02:00 / +03:00', 'Sat, Sun', false, 'EU', true),
  ('BH', 'BHR', 'BHD', '048', 'Kingdom of Bahrain', 'Asia', 'Western Asia', 'Manama', 'Arabic', '+973', 'Asia/Bahrain', '+03:00', 'Fri, Sat', false, 'GCC, GAFTA', true),
  ('BI', 'BDI', 'BIF', '108', 'Republic of Burundi', 'Africa', 'Eastern Africa', 'Gitega', 'French, Kirundi', '+257', 'Africa/Bujumbura', '+02:00', 'Sat, Sun', true, 'COMESA, AFCFTA, EAC', true),
  ('BJ', 'BEN', 'XOF', '204', 'Republic of Benin', 'Africa', 'Western Africa', 'Porto-Novo', 'French', '+229', 'Africa/Porto-Novo', '+01:00', 'Sat, Sun', false, 'ECOWAS', true),
  ('BL', 'BLM', 'EUR', '652', 'Collectivity of Saint Barthélemy', 'North America', 'Caribbean', 'Gustavia', 'French', '+590', 'America/St_Barthelemy', '-04:00', 'Sat, Sun', false, null, null),
  ('BM', 'BMU', 'BMD', '060', 'Bermuda', 'North America', 'Northern America', 'Hamilton', 'English', '+1 441', 'Atlantic/Bermuda', '-04:00 / -03:00', 'Sat, Sun', false, null, null),
  ('BN', 'BRN', 'BND', '096', 'Nation of Brunei, Abode of Peace', 'Asia', 'South-eastern Asia', 'Bandar Seri Begawan', 'Malay', '+673', 'Asia/Brunei', '+08:00', 'Fri, Sun', false, 'ASEAN', true),
  ('BO', 'BOL', 'BOB', '068', 'Plurinational State of Bolivia', 'South America', 'South America', 'Sucre', 'Aymara, Guaraní, Quechua, Spanish', '+591', 'America/La_Paz', '-04:00', 'Sat, Sun', true, 'MERCOSUR', true),
  ('BQ', 'BES', 'USD', '535', 'Bonaire, Sint Eustatius and Saba', 'North America', 'Caribbean', 'Kralendijk', 'English, Dutch, Papiamento', '+599', 'America/Kralendijk', '-04:00', 'Sat, Sun', false, null, null),
  ('BR', 'BRA', 'BRL', '076', 'Federative Republic of Brazil', 'South America', 'South America', 'Brasília', 'Portuguese', '+55', 'America/Sao_Paulo', '-03:00', 'Sat, Sun', false, 'MERCOSUR', true),
  ('BS', 'BHS', 'BSD', '044', 'Commonwealth of the Bahamas', 'North America', 'Caribbean', 'Nassau', 'English', '+1 242', 'America/Nassau', '-05:00 / -04:00', 'Sat, Sun', false, null, false),
  ('BT', 'BTN', 'BTN', '064', 'Kingdom of Bhutan', 'Asia', 'Southern Asia', 'Thimphu', 'Dzongkha', '+975', 'Asia/Thimphu', '+06:00', 'Sat, Sun', true, null, false),
  ('BV', 'BVT', 'NOK', '074', 'Bouvet Island', 'Antarctica', null, null, 'Norwegian', null, null, null, null, false, null, null),
  ('BW', 'BWA', 'BWP', '072', 'Republic of Botswana', 'Africa', 'Southern Africa', 'Gaborone', 'English, Tswana', '+267', 'Africa/Gaborone', '+02:00', 'Sat, Sun', true, 'AFCFTA, SADC', true),
  ('BY', 'BLR', 'BYN', '112', 'Republic of Belarus', 'Europe', 'Eastern Europe', 'Minsk', 'Belarusian, Russian', '+375', 'Europe/Minsk', '+03:00', 'Sat, Sun', true, 'EAEU', false),
  ('BZ', 'BLZ', 'BZD', '084', 'Belize', 'North America', 'Central America', 'Belmopan', 'Belizean Creole, English, Spanish', '+501', 'America/Belize', '-06:00', 'Sat, Sun', false, null, true),
  ('CA', 'CAN', 'CAD', '124', 'Canada', 'North America', 'Northern America', 'Ottawa', 'English, French', '+1', 'America/Toronto', '-05:00 / -04:00', 'Sat, Sun', false, 'USMCA', true),
  ('CC', 'CCK', 'AUD', '166', 'Territory of the Cocos (Keeling) Islands', 'Asia', 'Australia and New Zealand', 'West Island', 'English', '+61', 'Indian/Cocos', '+06:30', 'Sat, Sun', false, null, null),
  ('CD', 'COD', 'CDF', '180', 'Democratic Republic of the Congo', 'Africa', 'Middle Africa', 'Kinshasa', 'French, Kikongo, Lingala, Tshiluba, Swahili', '+243', 'Africa/Kinshasa', '+01:00', 'Sat, Sun', false, 'COMESA, AFCFTA, EAC, SADC', true),
  ('CF', 'CAF', 'XAF', '140', 'Central African Republic', 'Africa', 'Middle Africa', 'Bangui', 'French, Sango', '+236', 'Africa/Bangui', '+01:00', 'Sat, Sun', true, 'AFCFTA', true),
  ('CG', 'COG', 'XAF', '178', 'Republic of the Congo', 'Africa', 'Middle Africa', 'Brazzaville', 'French, Kikongo, Lingala', '+242', 'Africa/Brazzaville', '+01:00', 'Sat, Sun', false, 'AFCFTA', true),
  ('CH', 'CHE', 'CHF', '756', 'Swiss Confederation', 'Europe', 'Western Europe', 'Bern', 'German, French, Italian, Romansh', '+41', 'Europe/Zurich', '+01:00 / +02:00', 'Sat, Sun', true, 'EFTA', true),
  ('CI', 'CIV', 'XOF', '384', 'Republic of Côte d''Ivoire', 'Africa', 'Western Africa', 'Yamoussoukro', 'French', '+225', 'Africa/Abidjan', '+00:00', 'Sat, Sun', false, 'AFCFTA, ECOWAS', true),
  ('CK', 'COK', 'NZD', '184', 'Cook Islands', 'Oceania', 'Polynesia', 'Avarua', 'English, Cook Islands Māori', '+682', 'Pacific/Rarotonga', '-10:00', 'Sat, Sun', false, null, null),
  ('CL', 'CHL', 'CLP', '152', 'Republic of Chile', 'South America', 'South America', 'Santiago', 'Spanish', '+56', 'America/Santiago', '-04:00 / -03:00', 'Sat, Sun', false, null, true),
  ('CM', 'CMR', 'XAF', '120', 'Republic of Cameroon', 'Africa', 'Middle Africa', 'Yaoundé', 'English, French', '+237', 'Africa/Douala', '+01:00', 'Sat, Sun', false, 'AFCFTA', true),
  ('CN', 'CHN', 'CNY', '156', 'People''s Republic of China', 'Asia', 'Eastern Asia', 'Beijing', 'Chinese', '+86', 'Asia/Shanghai', '+08:00', 'Sat, Sun', false, null, true),
  ('CO', 'COL', 'COP', '170', 'Republic of Colombia', 'South America', 'South America', 'Bogotá', 'Spanish', '+57', 'America/Bogota', '-05:00', 'Sat, Sun', false, null, true),
  ('CR', 'CRI', 'CRC', '188', 'Republic of Costa Rica', 'North America', 'Central America', 'San José', 'Spanish', '+506', 'America/Costa_Rica', '-06:00', 'Sat, Sun', false, null, true),
  ('CU', 'CUB', 'CUP', '192', 'Republic of Cuba', 'North America', 'Caribbean', 'Havana', 'Spanish', '+53', 'America/Havana', '-05:00 / -04:00', 'Sat, Sun', false, null, true),
  ('CV', 'CPV', 'CVE', '132', 'Republic of Cabo Verde', 'Africa', 'Western Africa', 'Praia', 'Portuguese', '+238', 'Atlantic/Cape_Verde', '-01:00', 'Sat, Sun', false, 'AFCFTA, ECOWAS', true),
  ('CW', 'CUW', 'XCG', '531', 'Country of Curaçao', 'North America', 'Caribbean', 'Willemstad', 'English, Dutch, Papiamento', '+599', 'America/Curacao', '-04:00', 'Sat, Sun', false, null, null),
  ('CX', 'CXR', 'AUD', '162', 'Territory of Christmas Island', 'Asia', 'Australia and New Zealand', 'Flying Fish Cove', 'English', '+61', 'Indian/Christmas', '+07:00', 'Sat, Sun', false, null, null),
  ('CY', 'CYP', 'EUR', '196', 'Republic of Cyprus', 'Europe', 'Western Asia', 'Nicosia', 'Greek, Turkish', '+357', 'Asia/Nicosia', '+02:00 / +03:00', 'Sat, Sun', false, 'EU', true),
  ('CZ', 'CZE', 'CZK', '203', 'Czech Republic', 'Europe', 'Eastern Europe', 'Prague', 'Czech', '+420', 'Europe/Prague', '+01:00 / +02:00', 'Sat, Sun', true, 'EU', true),
  ('DE', 'DEU', 'EUR', '276', 'Federal Republic of Germany', 'Europe', 'Western Europe', 'Berlin', 'German', '+49', 'Europe/Berlin', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('DJ', 'DJI', 'DJF', '262', 'Republic of Djibouti', 'Africa', 'Eastern Africa', 'Djibouti', 'Arabic, French', '+253', 'Africa/Djibouti', '+03:00', 'Fri', false, 'COMESA, AFCFTA', true),
  ('DK', 'DNK', 'DKK', '208', 'Kingdom of Denmark', 'Europe', 'Northern Europe', 'Copenhagen', 'Danish', '+45', 'Europe/Copenhagen', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('DM', 'DMA', 'XCD', '212', 'Commonwealth of Dominica', 'North America', 'Caribbean', 'Roseau', 'English', '+1 767', 'America/Dominica', '-04:00', 'Sat, Sun', false, null, true),
  ('DO', 'DOM', 'DOP', '214', 'Dominican Republic', 'North America', 'Caribbean', 'Santo Domingo', 'Spanish', '+1 809, +1 829, +1 849', 'America/Santo_Domingo', '-04:00', 'Sat, Sun', false, null, true),
  ('DZ', 'DZA', 'DZD', '012', 'People''s Democratic Republic of Algeria', 'Africa', 'Northern Africa', 'Algiers', 'Arabic', '+213', 'Africa/Algiers', '+01:00', 'Fri, Sat', false, 'GAFTA, AFCFTA', false),
  ('EC', 'ECU', 'USD', '218', 'Republic of Ecuador', 'South America', 'South America', 'Quito', 'Spanish', '+593', 'America/Guayaquil', '-05:00', 'Sat, Sun', false, null, true),
  ('EE', 'EST', 'EUR', '233', 'Republic of Estonia', 'Europe', 'Northern Europe', 'Tallinn', 'Estonian', '+372', 'Europe/Tallinn', '+02:00 / +03:00', 'Sat, Sun', false, 'EU', true),
  ('EG', 'EGY', 'EGP', '818', 'Arab Republic of Egypt', 'Africa', 'Northern Africa', 'Cairo', 'Arabic', '+20', 'Africa/Cairo', '+02:00 / +03:00', 'Fri, Sat', false, 'GAFTA, AGADIR, COMESA, AFCFTA', true),
  ('EH', 'ESH', 'MAD', '732', 'Western Sahara', 'Africa', 'Northern Africa', 'El Aaiún', 'Berber, Hassaniya, Spanish', '+212', 'Africa/El_Aaiun', '+01:00', 'Sat, Sun', false, null, null),
  ('ER', 'ERI', 'ERN', '232', 'State of Eritrea', 'Africa', 'Eastern Africa', 'Asmara', 'Arabic, English, Tigrinya', '+291', 'Africa/Asmara', '+03:00', 'Sat, Sun', false, 'COMESA', false),
  ('ES', 'ESP', 'EUR', '724', 'Kingdom of Spain', 'Europe', 'Southern Europe', 'Madrid', 'Spanish', '+34', 'Europe/Madrid', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('ET', 'ETH', 'ETB', '231', 'Federal Democratic Republic of Ethiopia', 'Africa', 'Eastern Africa', 'Addis Ababa', 'Amharic', '+251', 'Africa/Addis_Ababa', '+03:00', 'Sat, Sun', true, 'COMESA, AFCFTA', false),
  ('FI', 'FIN', 'EUR', '246', 'Republic of Finland', 'Europe', 'Northern Europe', 'Helsinki', 'Finnish, Swedish', '+358', 'Europe/Helsinki', '+02:00 / +03:00', 'Sat, Sun', false, 'EU', true),
  ('FJ', 'FJI', 'FJD', '242', 'Republic of Fiji', 'Oceania', 'Melanesia', 'Suva', 'English, Fijian, Fiji Hindi', '+679', 'Pacific/Fiji', '+12:00', 'Sat, Sun', false, null, true),
  ('FK', 'FLK', 'FKP', '238', 'Falkland Islands', 'South America', 'South America', 'Stanley', 'English', '+500', 'Atlantic/Stanley', '-03:00', 'Sat, Sun', false, null, null),
  ('FM', 'FSM', 'USD', '583', 'Federated States of Micronesia', 'Oceania', 'Micronesia', 'Palikir', 'English', '+691', 'Pacific/Pohnpei', '+11:00', 'Sat, Sun', false, null, false),
  ('FO', 'FRO', 'DKK', '234', 'Faroe Islands', 'Europe', 'Northern Europe', 'Tórshavn', 'Danish, Faroese', '+298', 'Atlantic/Faroe', '+00:00 / +01:00', 'Sat, Sun', false, null, null),
  ('FR', 'FRA', 'EUR', '250', 'French Republic', 'Europe', 'Western Europe', 'Paris', 'French', '+33', 'Europe/Paris', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('GA', 'GAB', 'XAF', '266', 'Gabonese Republic', 'Africa', 'Middle Africa', 'Libreville', 'French', '+241', 'Africa/Libreville', '+01:00', 'Sat, Sun', false, 'AFCFTA', true),
  ('GB', 'GBR', 'GBP', '826', 'United Kingdom of Great Britain and Northern Ireland', 'Europe', 'Northern Europe', 'London', 'English', '+44', 'Europe/London', '+00:00 / +01:00', 'Sat, Sun', false, null, true),
  ('GD', 'GRD', 'XCD', '308', 'Grenada', 'North America', 'Caribbean', 'St. George''s', 'English', '+1 473', 'America/Grenada', '-04:00', 'Sat, Sun', false, null, true),
  ('GE', 'GEO', 'GEL', '268', 'Georgia', 'Asia', 'Western Asia', 'Tbilisi', 'Georgian', '+995', 'Asia/Tbilisi', '+04:00', 'Sat, Sun', false, null, true),
  ('GF', 'GUF', 'EUR', '254', 'French Guiana', 'South America', 'South America', 'Cayenne', 'French', '+594', 'America/Cayenne', '-03:00', 'Sat, Sun', false, null, null),
  ('GG', 'GGY', 'GBP', '831', 'Bailiwick of Guernsey', 'Europe', 'Northern Europe', 'St. Peter Port', 'English, French, Guernésiais', '+44', 'Europe/Guernsey', '+00:00 / +01:00', 'Sat, Sun', false, null, null),
  ('GH', 'GHA', 'GHS', '288', 'Republic of Ghana', 'Africa', 'Western Africa', 'Accra', 'English', '+233', 'Africa/Accra', '+00:00', 'Sat, Sun', false, 'AFCFTA, ECOWAS', true),
  ('GI', 'GIB', 'GIP', '292', 'Gibraltar', 'Europe', 'Southern Europe', 'Gibraltar', 'English', '+350', 'Europe/Gibraltar', '+01:00 / +02:00', 'Sat, Sun', false, null, null),
  ('GL', 'GRL', 'DKK', '304', 'Greenland', 'North America', 'Northern America', 'Nuuk', 'Greenlandic', '+299', 'America/Nuuk', '-02:00 / -01:00', 'Sat, Sun', false, null, null),
  ('GM', 'GMB', 'GMD', '270', 'Republic of the Gambia', 'Africa', 'Western Africa', 'Banjul', 'English', '+220', 'Africa/Banjul', '+00:00', 'Sat, Sun', false, 'AFCFTA, ECOWAS', true),
  ('GN', 'GIN', 'GNF', '324', 'Republic of Guinea', 'Africa', 'Western Africa', 'Conakry', 'French', '+224', 'Africa/Conakry', '+00:00', 'Sat, Sun', false, 'AFCFTA, ECOWAS', true),
  ('GP', 'GLP', 'EUR', '312', 'Guadeloupe', 'North America', 'Caribbean', 'Basse-Terre', 'French', '+590', 'America/Guadeloupe', '-04:00', 'Sat, Sun', false, null, null),
  ('GQ', 'GNQ', 'XAF', '226', 'Republic of Equatorial Guinea', 'Africa', 'Middle Africa', 'Ciudad de la Paz', 'French, Portuguese, Spanish', '+240', 'Africa/Malabo', '+01:00', 'Sat, Sun', false, 'AFCFTA', false),
  ('GR', 'GRC', 'EUR', '300', 'Hellenic Republic', 'Europe', 'Southern Europe', 'Athens', 'Greek', '+30', 'Europe/Athens', '+02:00 / +03:00', 'Sat, Sun', false, 'EU', true),
  ('GS', 'SGS', 'GBP', '239', 'South Georgia and the South Sandwich Islands', 'Antarctica', null, 'King Edward Point', 'English', '+500', 'Atlantic/South_Georgia', '-02:00', null, false, null, null),
  ('GT', 'GTM', 'GTQ', '320', 'Republic of Guatemala', 'North America', 'Central America', 'Guatemala City', 'Spanish', '+502', 'America/Guatemala', '-06:00', 'Sat, Sun', false, null, true),
  ('GU', 'GUM', 'USD', '316', 'Guam', 'Oceania', 'Micronesia', 'Hagåtña', 'Chamorro, English, Spanish', '+1 671', 'Pacific/Guam', '+10:00', 'Sat, Sun', false, null, null),
  ('GW', 'GNB', 'XOF', '624', 'Republic of Guinea-Bissau', 'Africa', 'Western Africa', 'Bissau', 'Portuguese, Upper Guinea Creole', '+245', 'Africa/Bissau', '+00:00', 'Sat, Sun', false, 'AFCFTA, ECOWAS', true),
  ('GY', 'GUY', 'GYD', '328', 'Co-operative Republic of Guyana', 'South America', 'South America', 'Georgetown', 'English', '+592', 'America/Guyana', '-04:00', 'Sat, Sun', false, null, true),
  ('HK', 'HKG', 'HKD', '344', 'Hong Kong Special Administrative Region of the People''s Republic of China', 'Asia', 'Eastern Asia', 'Hong Kong', 'English, Chinese', '+852', 'Asia/Hong_Kong', '+08:00', 'Sat, Sun', false, null, true),
  ('HM', 'HMD', 'AUD', '334', 'Heard Island and McDonald Islands', 'Antarctica', null, null, 'English', null, null, null, null, false, null, null),
  ('HN', 'HND', 'HNL', '340', 'Republic of Honduras', 'North America', 'Central America', 'Tegucigalpa', 'Spanish', '+504', 'America/Tegucigalpa', '-06:00', 'Sat, Sun', false, null, true),
  ('HR', 'HRV', 'EUR', '191', 'Republic of Croatia', 'Europe', 'Southern Europe', 'Zagreb', 'Croatian', '+385', 'Europe/Zagreb', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('HT', 'HTI', 'HTG', '332', 'Republic of Haiti', 'North America', 'Caribbean', 'Port-au-Prince', 'French, Haitian Creole', '+509', 'America/Port-au-Prince', '-05:00 / -04:00', 'Sat, Sun', false, null, true),
  ('HU', 'HUN', 'HUF', '348', 'Hungary', 'Europe', 'Eastern Europe', 'Budapest', 'Hungarian', '+36', 'Europe/Budapest', '+01:00 / +02:00', 'Sat, Sun', true, 'EU', true),
  ('ID', 'IDN', 'IDR', '360', 'Republic of Indonesia', 'Asia', 'South-eastern Asia', 'Jakarta', 'Indonesian', '+62', 'Asia/Jakarta', '+07:00', 'Sat, Sun', false, 'ASEAN', true),
  ('IE', 'IRL', 'EUR', '372', 'Ireland', 'Europe', 'Northern Europe', 'Dublin', 'English, Irish', '+353', 'Europe/Dublin', '+00:00 / +01:00', 'Sat, Sun', false, 'EU', true),
  ('IL', 'ISR', 'ILS', '376', 'State of Israel', 'Asia', 'Western Asia', 'Jerusalem', 'Arabic, Hebrew', '+972', 'Asia/Jerusalem', '+02:00 / +03:00', 'Fri, Sat', false, null, true),
  ('IM', 'IMN', 'GBP', '833', 'Isle of Man', 'Europe', 'Northern Europe', 'Douglas', 'English, Manx', '+44', 'Europe/Isle_of_Man', '+00:00 / +01:00', 'Sat, Sun', false, null, null),
  ('IN', 'IND', 'INR', '356', 'Republic of India', 'Asia', 'Southern Asia', 'New Delhi', 'Hindi, English', '+91', 'Asia/Kolkata', '+05:30', 'Sat, Sun', false, null, true),
  ('IO', 'IOT', 'USD', '086', 'British Indian Ocean Territory', 'Asia', 'Eastern Africa', 'Diego Garcia', 'English', '+246', 'Indian/Chagos', '+06:00', 'Sat, Sun', false, null, null),
  ('IQ', 'IRQ', 'IQD', '368', 'Republic of Iraq', 'Asia', 'Western Asia', 'Baghdad', 'Arabic, Aramaic, Sorani', '+964', 'Asia/Baghdad', '+03:00', 'Fri, Sat', false, 'GAFTA', false),
  ('IR', 'IRN', 'IRR', '364', 'Islamic Republic of Iran', 'Asia', 'Southern Asia', 'Tehran', 'Persian', '+98', 'Asia/Tehran', '+03:30', 'Fri', false, null, false),
  ('IS', 'ISL', 'ISK', '352', 'Iceland', 'Europe', 'Northern Europe', 'Reykjavik', 'Icelandic', '+354', 'Atlantic/Reykjavik', '+00:00', 'Sat, Sun', false, 'EFTA', true),
  ('IT', 'ITA', 'EUR', '380', 'Italian Republic', 'Europe', 'Southern Europe', 'Rome', 'Italian', '+39', 'Europe/Rome', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('JE', 'JEY', 'GBP', '832', 'Bailiwick of Jersey', 'Europe', 'Northern Europe', 'Saint Helier', 'English, French, Jèrriais', '+44', 'Europe/Jersey', '+00:00 / +01:00', 'Sat, Sun', false, null, null),
  ('JM', 'JAM', 'JMD', '388', 'Jamaica', 'North America', 'Caribbean', 'Kingston', 'English, Jamaican Patois', '+1 876, +1 658', 'America/Jamaica', '-05:00', 'Sat, Sun', false, null, true),
  ('JO', 'JOR', 'JOD', '400', 'Hashemite Kingdom of Jordan', 'Asia', 'Western Asia', 'Amman', 'Arabic', '+962', 'Asia/Amman', '+03:00', 'Fri, Sat', false, 'GAFTA, AGADIR', true),
  ('JP', 'JPN', 'JPY', '392', 'Japan', 'Asia', 'Eastern Asia', 'Tokyo', 'Japanese', '+81', 'Asia/Tokyo', '+09:00', 'Sat, Sun', false, null, true),
  ('KE', 'KEN', 'KES', '404', 'Republic of Kenya', 'Africa', 'Eastern Africa', 'Nairobi', 'English, Swahili', '+254', 'Africa/Nairobi', '+03:00', 'Sat, Sun', false, 'COMESA, AFCFTA, EAC', true),
  ('KG', 'KGZ', 'KGS', '417', 'Kyrgyz Republic', 'Asia', 'Central Asia', 'Bishkek', 'Kyrgyz, Russian', '+996', 'Asia/Bishkek', '+06:00', 'Sat, Sun', true, 'EAEU', true),
  ('KH', 'KHM', 'KHR', '116', 'Kingdom of Cambodia', 'Asia', 'South-eastern Asia', 'Phnom Penh', 'Khmer', '+855', 'Asia/Phnom_Penh', '+07:00', 'Sat, Sun', false, 'ASEAN', true),
  ('KI', 'KIR', 'AUD', '296', 'Independent and Sovereign Republic of Kiribati', 'Oceania', 'Micronesia', 'South Tarawa', 'English, Gilbertese', '+686', 'Pacific/Tarawa', '+12:00', 'Sat, Sun', false, null, false),
  ('KM', 'COM', 'KMF', '174', 'Union of the Comoros', 'Africa', 'Eastern Africa', 'Moroni', 'Arabic, French, Comorian', '+269', 'Indian/Comoro', '+03:00', 'Sat, Sun', false, 'COMESA, AFCFTA, SADC', true),
  ('KN', 'KNA', 'XCD', '659', 'Federation of Saint Christopher and Nevis', 'North America', 'Caribbean', 'Basseterre', 'English', '+1 869', 'America/St_Kitts', '-04:00', 'Sat, Sun', false, null, true),
  ('KP', 'PRK', 'KPW', '408', 'Democratic People''s Republic of Korea', 'Asia', 'Eastern Asia', 'Pyongyang', 'Korean', '+850', 'Asia/Pyongyang', '+09:00', 'Sat, Sun', false, null, false),
  ('KR', 'KOR', 'KRW', '410', 'Republic of Korea', 'Asia', 'Eastern Asia', 'Seoul', 'Korean', '+82', 'Asia/Seoul', '+09:00', 'Sat, Sun', false, null, true),
  ('KW', 'KWT', 'KWD', '414', 'State of Kuwait', 'Asia', 'Western Asia', 'Kuwait City', 'Arabic', '+965', 'Asia/Kuwait', '+03:00', 'Fri, Sat', false, 'GCC, GAFTA', true),
  ('KY', 'CYM', 'KYD', '136', 'Cayman Islands', 'North America', 'Caribbean', 'George Town', 'English', '+1 345', 'America/Cayman', '-05:00', 'Sat, Sun', false, null, null),
  ('KZ', 'KAZ', 'KZT', '398', 'Republic of Kazakhstan', 'Asia', 'Central Asia', 'Astana', 'Kazakh, Russian', '+7', 'Asia/Almaty', '+05:00', 'Sat, Sun', true, 'EAEU', true),
  ('LA', 'LAO', 'LAK', '418', 'Lao People''s Democratic Republic', 'Asia', 'South-eastern Asia', 'Vientiane', 'Lao', '+856', 'Asia/Vientiane', '+07:00', 'Sat, Sun', true, 'ASEAN', true),
  ('LB', 'LBN', 'LBP', '422', 'Lebanese Republic', 'Asia', 'Western Asia', 'Beirut', 'Arabic, French', '+961', 'Asia/Beirut', '+02:00 / +03:00', 'Sat, Sun', false, 'GAFTA', false),
  ('LC', 'LCA', 'XCD', '662', 'Saint Lucia', 'North America', 'Caribbean', 'Castries', 'English', '+1 758', 'America/St_Lucia', '-04:00', 'Sat, Sun', false, null, true),
  ('LI', 'LIE', 'CHF', '438', 'Principality of Liechtenstein', 'Europe', 'Western Europe', 'Vaduz', 'German', '+423', 'Europe/Vaduz', '+01:00 / +02:00', 'Sat, Sun', true, 'EFTA', true),
  ('LK', 'LKA', 'LKR', '144', 'Democratic Socialist Republic of Sri Lanka', 'Asia', 'Southern Asia', 'Colombo', 'Sinhala, Tamil', '+94', 'Asia/Colombo', '+05:30', 'Sat, Sun', false, null, true),
  ('LR', 'LBR', 'LRD', '430', 'Republic of Liberia', 'Africa', 'Western Africa', 'Monrovia', 'English', '+231', 'Africa/Monrovia', '+00:00', 'Sat, Sun', false, 'AFCFTA, ECOWAS', true),
  ('LS', 'LSO', 'LSL', '426', 'Kingdom of Lesotho', 'Africa', 'Southern Africa', 'Maseru', 'English, Sotho', '+266', 'Africa/Maseru', '+02:00', 'Sat, Sun', true, 'AFCFTA, SADC', true),
  ('LT', 'LTU', 'EUR', '440', 'Republic of Lithuania', 'Europe', 'Northern Europe', 'Vilnius', 'Lithuanian', '+370', 'Europe/Vilnius', '+02:00 / +03:00', 'Sat, Sun', false, 'EU', true),
  ('LU', 'LUX', 'EUR', '442', 'Grand Duchy of Luxembourg', 'Europe', 'Western Europe', 'Luxembourg', 'German, French, Luxembourgish', '+352', 'Europe/Luxembourg', '+01:00 / +02:00', 'Sat, Sun', true, 'EU', true),
  ('LV', 'LVA', 'EUR', '428', 'Republic of Latvia', 'Europe', 'Northern Europe', 'Riga', 'Latvian', '+371', 'Europe/Riga', '+02:00 / +03:00', 'Sat, Sun', false, 'EU', true),
  ('LY', 'LBY', 'LYD', '434', 'State of Libya', 'Africa', 'Northern Africa', 'Tripoli', 'Arabic', '+218', 'Africa/Tripoli', '+02:00', 'Fri, Sat', false, 'GAFTA, COMESA', false),
  ('MA', 'MAR', 'MAD', '504', 'Kingdom of Morocco', 'Africa', 'Northern Africa', 'Rabat', 'Arabic, Berber', '+212', 'Africa/Casablanca', '+01:00', 'Sat, Sun', false, 'GAFTA, AGADIR, AFCFTA', true),
  ('MC', 'MCO', 'EUR', '492', 'Principality of Monaco', 'Europe', 'Western Europe', 'Monaco', 'French', '+377', 'Europe/Monaco', '+01:00 / +02:00', 'Sat, Sun', false, null, false),
  ('MD', 'MDA', 'MDL', '498', 'Republic of Moldova', 'Europe', 'Eastern Europe', 'Chișinău', 'Romanian', '+373', 'Europe/Chisinau', '+02:00 / +03:00', 'Sat, Sun', true, null, true),
  ('ME', 'MNE', 'EUR', '499', 'Montenegro', 'Europe', 'Southern Europe', 'Podgorica', 'Montenegrin', '+382', 'Europe/Podgorica', '+01:00 / +02:00', 'Sat, Sun', false, null, true),
  ('MF', 'MAF', 'EUR', '663', 'Saint Martin', 'North America', 'Caribbean', 'Marigot', 'French', '+590', 'America/Marigot', '-04:00', 'Sat, Sun', false, null, null),
  ('MG', 'MDG', 'MGA', '450', 'Republic of Madagascar', 'Africa', 'Eastern Africa', 'Antananarivo', 'French, Malagasy', '+261', 'Indian/Antananarivo', '+03:00', 'Sat, Sun', false, 'COMESA, AFCFTA, SADC', true),
  ('MH', 'MHL', 'USD', '584', 'Republic of the Marshall Islands', 'Oceania', 'Micronesia', 'Majuro', 'English, Marshallese', '+692', 'Pacific/Majuro', '+12:00', 'Sat, Sun', false, null, false),
  ('MK', 'MKD', 'MKD', '807', 'Republic of North Macedonia', 'Europe', 'Southern Europe', 'Skopje', 'Macedonian', '+389', 'Europe/Skopje', '+01:00 / +02:00', 'Sat, Sun', true, null, true),
  ('ML', 'MLI', 'XOF', '466', 'Republic of Mali', 'Africa', 'Western Africa', 'Bamako', 'French', '+223', 'Africa/Bamako', '+00:00', 'Sat, Sun', true, 'AFCFTA', true),
  ('MM', 'MMR', 'MMK', '104', 'Republic of the Union of Myanmar', 'Asia', 'South-eastern Asia', 'Nay Pyi Taw', 'Burmese', '+95', 'Asia/Yangon', '+06:30', 'Sat, Sun', false, 'ASEAN', true),
  ('MN', 'MNG', 'MNT', '496', 'Mongolia', 'Asia', 'Eastern Asia', 'Ulaanbaatar', 'Mongolian', '+976', 'Asia/Ulaanbaatar', '+08:00', 'Sat, Sun', true, null, true),
  ('MO', 'MAC', 'MOP', '446', 'Macao Special Administrative Region of the People''s Republic of China', 'Asia', 'Eastern Asia', 'Macao', 'Portuguese, Chinese', '+853', 'Asia/Macau', '+08:00', 'Sat, Sun', false, null, true),
  ('MP', 'MNP', 'USD', '580', 'Commonwealth of the Northern Mariana Islands', 'Oceania', 'Micronesia', 'Saipan', 'Carolinian, Chamorro, English', '+1 670', 'Pacific/Saipan', '+10:00', 'Sat, Sun', false, null, null),
  ('MQ', 'MTQ', 'EUR', '474', 'Martinique', 'North America', 'Caribbean', 'Fort-de-France', 'French', '+596', 'America/Martinique', '-04:00', 'Sat, Sun', false, null, null),
  ('MR', 'MRT', 'MRU', '478', 'Islamic Republic of Mauritania', 'Africa', 'Western Africa', 'Nouakchott', 'Arabic', '+222', 'Africa/Nouakchott', '+00:00', 'Sat, Sun', false, 'AFCFTA', true),
  ('MS', 'MSR', 'XCD', '500', 'Montserrat', 'North America', 'Caribbean', 'Plymouth', 'English', '+1 664', 'America/Montserrat', '-04:00', 'Sat, Sun', false, null, null),
  ('MT', 'MLT', 'EUR', '470', 'Republic of Malta', 'Europe', 'Southern Europe', 'Valletta', 'English, Maltese', '+356', 'Europe/Malta', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('MU', 'MUS', 'MUR', '480', 'Republic of Mauritius', 'Africa', 'Eastern Africa', 'Port Louis', 'English, French, Mauritian Creole', '+230', 'Indian/Mauritius', '+04:00', 'Sat, Sun', false, 'COMESA, AFCFTA, SADC', true),
  ('MV', 'MDV', 'MVR', '462', 'Republic of the Maldives', 'Asia', 'Southern Asia', 'Malé', 'Maldivian', '+960', 'Indian/Maldives', '+05:00', 'Fri, Sat', false, null, true),
  ('MW', 'MWI', 'MWK', '454', 'Republic of Malawi', 'Africa', 'Eastern Africa', 'Lilongwe', 'English, Chewa', '+265', 'Africa/Blantyre', '+02:00', 'Sat, Sun', true, 'COMESA, AFCFTA, SADC', true),
  ('MX', 'MEX', 'MXN', '484', 'United Mexican States', 'North America', 'Central America', 'Mexico City', 'Spanish', '+52', 'America/Mexico_City', '-06:00', 'Sat, Sun', false, 'USMCA', true),
  ('MY', 'MYS', 'MYR', '458', 'Malaysia', 'Asia', 'South-eastern Asia', 'Kuala Lumpur', 'English, Malay', '+60', 'Asia/Kuala_Lumpur', '+08:00', 'Sat, Sun', false, 'ASEAN', true),
  ('MZ', 'MOZ', 'MZN', '508', 'Republic of Mozambique', 'Africa', 'Eastern Africa', 'Maputo', 'Portuguese', '+258', 'Africa/Maputo', '+02:00', 'Sat, Sun', false, 'AFCFTA, SADC', true),
  ('NA', 'NAM', 'NAD', '516', 'Republic of Namibia', 'Africa', 'Southern Africa', 'Windhoek', 'Afrikaans, German, English, Herero, Khoekhoe, Kwangali, Lozi, Ndonga, Tswana', '+264', 'Africa/Windhoek', '+02:00', 'Sat, Sun', false, 'AFCFTA, SADC', true),
  ('NC', 'NCL', 'XPF', '540', 'New Caledonia', 'Oceania', 'Melanesia', 'Nouméa', 'French', '+687', 'Pacific/Noumea', '+11:00', 'Sat, Sun', false, null, null),
  ('NE', 'NER', 'XOF', '562', 'Republic of Niger', 'Africa', 'Western Africa', 'Niamey', 'French', '+227', 'Africa/Niamey', '+01:00', 'Sat, Sun', true, 'AFCFTA', true),
  ('NF', 'NFK', 'AUD', '574', 'Territory of Norfolk Island', 'Oceania', 'Australia and New Zealand', 'Kingston', 'English, Norfuk', '+672', 'Pacific/Norfolk', '+11:00 / +12:00', 'Sat, Sun', false, null, null),
  ('NG', 'NGA', 'NGN', '566', 'Federal Republic of Nigeria', 'Africa', 'Western Africa', 'Abuja', 'English', '+234', 'Africa/Lagos', '+01:00', 'Sat, Sun', false, 'AFCFTA, ECOWAS', true),
  ('NI', 'NIC', 'NIO', '558', 'Republic of Nicaragua', 'North America', 'Central America', 'Managua', 'Spanish', '+505', 'America/Managua', '-06:00', 'Sat, Sun', false, null, true),
  ('NL', 'NLD', 'EUR', '528', 'Kingdom of the Netherlands', 'Europe', 'Western Europe', 'Amsterdam', 'Dutch', '+31', 'Europe/Amsterdam', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('NO', 'NOR', 'NOK', '578', 'Kingdom of Norway', 'Europe', 'Northern Europe', 'Oslo', 'Norwegian Nynorsk, Norwegian Bokmål, Sami', '+47', 'Europe/Oslo', '+01:00 / +02:00', 'Sat, Sun', false, 'EFTA', true),
  ('NP', 'NPL', 'NPR', '524', 'Federal Democratic Republic of Nepal', 'Asia', 'Southern Asia', 'Kathmandu', 'Nepali', '+977', 'Asia/Kathmandu', '+05:45', 'Sat, Sun', true, null, true),
  ('NR', 'NRU', 'AUD', '520', 'Republic of Nauru', 'Oceania', 'Micronesia', 'Yaren', 'English, Nauru', '+674', 'Pacific/Nauru', '+12:00', 'Sat, Sun', false, null, false),
  ('NU', 'NIU', 'NZD', '570', 'Niue', 'Oceania', 'Polynesia', 'Alofi', 'English, Niuean', '+683', 'Pacific/Niue', '-11:00', 'Sat, Sun', false, null, null),
  ('NZ', 'NZL', 'NZD', '554', 'New Zealand', 'Oceania', 'Australia and New Zealand', 'Wellington', 'English, Māori, New Zealand Sign Language', '+64', 'Pacific/Auckland', '+12:00 / +13:00', 'Sat, Sun', false, null, true),
  ('OM', 'OMN', 'OMR', '512', 'Sultanate of Oman', 'Asia', 'Western Asia', 'Muscat', 'Arabic', '+968', 'Asia/Muscat', '+04:00', 'Fri, Sat', false, 'GCC, GAFTA', true),
  ('PA', 'PAN', 'PAB', '591', 'Republic of Panama', 'North America', 'Central America', 'Panama City', 'Spanish', '+507', 'America/Panama', '-05:00', 'Sat, Sun', false, null, true),
  ('PE', 'PER', 'PEN', '604', 'Republic of Peru', 'South America', 'South America', 'Lima', 'Aymara, Quechua, Spanish', '+51', 'America/Lima', '-05:00', 'Sat, Sun', false, null, true),
  ('PF', 'PYF', 'XPF', '258', 'French Polynesia', 'Oceania', 'Polynesia', 'Papeete', 'French', '+689', 'Pacific/Tahiti', '-10:00', 'Sat, Sun', false, null, null),
  ('PG', 'PNG', 'PGK', '598', 'Independent State of Papua New Guinea', 'Oceania', 'Melanesia', 'Port Moresby', 'English, Hiri Motu, Tok Pisin', '+675', 'Pacific/Port_Moresby', '+10:00', 'Sat, Sun', false, null, true),
  ('PH', 'PHL', 'PHP', '608', 'Republic of the Philippines', 'Asia', 'South-eastern Asia', 'Manila', 'English, Filipino', '+63', 'Asia/Manila', '+08:00', 'Sat, Sun', false, 'ASEAN', true),
  ('PK', 'PAK', 'PKR', '586', 'Islamic Republic of Pakistan', 'Asia', 'Southern Asia', 'Islamabad', 'English, Urdu', '+92', 'Asia/Karachi', '+05:00', 'Sat, Sun', false, null, true),
  ('PL', 'POL', 'PLN', '616', 'Republic of Poland', 'Europe', 'Eastern Europe', 'Warsaw', 'Polish', '+48', 'Europe/Warsaw', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('PM', 'SPM', 'EUR', '666', 'Saint Pierre and Miquelon', 'North America', 'Northern America', 'Saint-Pierre', 'French', '+508', 'America/Miquelon', '-03:00 / -02:00', 'Sat, Sun', false, null, null),
  ('PN', 'PCN', 'NZD', '612', 'Pitcairn Group of Islands', 'Oceania', 'Polynesia', 'Adamstown', 'English', '+64', 'Pacific/Pitcairn', '-08:00', 'Sat, Sun', false, null, null),
  ('PR', 'PRI', 'USD', '630', 'Commonwealth of Puerto Rico', 'North America', 'Caribbean', 'San Juan', 'English, Spanish', '+1 787, +1 939', 'America/Puerto_Rico', '-04:00', 'Sat, Sun', false, null, null),
  ('PS', 'PSE', 'ILS', '275', 'State of Palestine', 'Asia', 'Western Asia', 'East Jerusalem', 'Arabic', '+970', 'Asia/Hebron', '+02:00 / +03:00', 'Fri, Sat', false, 'GAFTA', false),
  ('PT', 'PRT', 'EUR', '620', 'Portuguese Republic', 'Europe', 'Southern Europe', 'Lisbon', 'Portuguese', '+351', 'Europe/Lisbon', '+00:00 / +01:00', 'Sat, Sun', false, 'EU', true),
  ('PW', 'PLW', 'USD', '585', 'Republic of Palau', 'Oceania', 'Micronesia', 'Ngerulmud', 'English, Palauan', '+680', 'Pacific/Palau', '+09:00', 'Sat, Sun', false, null, false),
  ('PY', 'PRY', 'PYG', '600', 'Republic of Paraguay', 'South America', 'South America', 'Asunción', 'Guaraní, Spanish', '+595', 'America/Asuncion', '-03:00', 'Sat, Sun', true, 'MERCOSUR', true),
  ('QA', 'QAT', 'QAR', '634', 'State of Qatar', 'Asia', 'Western Asia', 'Doha', 'Arabic', '+974', 'Asia/Qatar', '+03:00', 'Fri, Sat', false, 'GCC, GAFTA', true),
  ('RE', 'REU', 'EUR', '638', 'Réunion', 'Africa', 'Eastern Africa', 'Saint-Denis', 'French', '+262', 'Indian/Reunion', '+04:00', 'Sat, Sun', false, null, null),
  ('RO', 'ROU', 'RON', '642', 'Romania', 'Europe', 'Eastern Europe', 'Bucharest', 'Romanian', '+40', 'Europe/Bucharest', '+02:00 / +03:00', 'Sat, Sun', false, 'EU', true),
  ('RS', 'SRB', 'RSD', '688', 'Republic of Serbia', 'Europe', 'Southern Europe', 'Belgrade', 'Serbian', '+381', 'Europe/Belgrade', '+01:00 / +02:00', 'Sat, Sun', true, null, false),
  ('RU', 'RUS', 'RUB', '643', 'Russian Federation', 'Europe', 'Eastern Europe', 'Moscow', 'Russian', '+7', 'Europe/Moscow', '+03:00', 'Sat, Sun', false, 'EAEU', true),
  ('RW', 'RWA', 'RWF', '646', 'Republic of Rwanda', 'Africa', 'Eastern Africa', 'Kigali', 'English, French, Kinyarwanda', '+250', 'Africa/Kigali', '+02:00', 'Sat, Sun', true, 'COMESA, AFCFTA, EAC', true),
  ('SA', 'SAU', 'SAR', '682', 'Kingdom of Saudi Arabia', 'Asia', 'Western Asia', 'Riyadh', 'Arabic', '+966', 'Asia/Riyadh', '+03:00', 'Fri, Sat', false, 'GCC, GAFTA', true),
  ('SB', 'SLB', 'SBD', '090', 'Solomon Islands', 'Oceania', 'Melanesia', 'Honiara', 'English', '+677', 'Pacific/Guadalcanal', '+11:00', 'Sat, Sun', false, null, true),
  ('SC', 'SYC', 'SCR', '690', 'Republic of Seychelles', 'Africa', 'Eastern Africa', 'Victoria', 'Seychellois Creole, English, French', '+248', 'Indian/Mahe', '+04:00', 'Sat, Sun', false, 'COMESA, AFCFTA, SADC', true),
  ('SD', 'SDN', 'SDG', '729', 'Republic of the Sudan', 'Africa', 'Northern Africa', 'Khartoum', 'Arabic, English', '+249', 'Africa/Khartoum', '+02:00', 'Fri, Sat', false, 'GAFTA, COMESA', false),
  ('SE', 'SWE', 'SEK', '752', 'Kingdom of Sweden', 'Europe', 'Northern Europe', 'Stockholm', 'Swedish', '+46', 'Europe/Stockholm', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('SG', 'SGP', 'SGD', '702', 'Republic of Singapore', 'Asia', 'South-eastern Asia', 'Singapore', 'English, Malay, Tamil, Chinese', '+65', 'Asia/Singapore', '+08:00', 'Sat, Sun', false, 'ASEAN', true),
  ('SH', 'SHN', 'SHP', '654', 'Saint Helena, Ascension and Tristan da Cunha', 'Africa', 'Western Africa', 'Jamestown', 'English', '+290', 'Atlantic/St_Helena', '+00:00', 'Sat, Sun', false, null, null),
  ('SI', 'SVN', 'EUR', '705', 'Republic of Slovenia', 'Europe', 'Southern Europe', 'Ljubljana', 'Slovene', '+386', 'Europe/Ljubljana', '+01:00 / +02:00', 'Sat, Sun', false, 'EU', true),
  ('SJ', 'SJM', 'NOK', '744', 'Svalbard and Jan Mayen', 'Europe', 'Northern Europe', 'Longyearbyen', 'Norwegian', '+47', 'Arctic/Longyearbyen', '+01:00 / +02:00', 'Sat, Sun', false, null, null),
  ('SK', 'SVK', 'EUR', '703', 'Slovak Republic', 'Europe', 'Eastern Europe', 'Bratislava', 'Slovak', '+421', 'Europe/Bratislava', '+01:00 / +02:00', 'Sat, Sun', true, 'EU', true),
  ('SL', 'SLE', 'SLE', '694', 'Republic of Sierra Leone', 'Africa', 'Western Africa', 'Freetown', 'English', '+232', 'Africa/Freetown', '+00:00', 'Sat, Sun', false, 'AFCFTA, ECOWAS', true),
  ('SM', 'SMR', 'EUR', '674', 'Most Serene Republic of San Marino', 'Europe', 'Southern Europe', 'San Marino', 'Italian', '+378', 'Europe/San_Marino', '+01:00 / +02:00', 'Sat, Sun', true, null, false),
  ('SN', 'SEN', 'XOF', '686', 'Republic of Senegal', 'Africa', 'Western Africa', 'Dakar', 'French', '+221', 'Africa/Dakar', '+00:00', 'Sat, Sun', false, 'AFCFTA, ECOWAS', true),
  ('SO', 'SOM', 'SOS', '706', 'Federal Republic of Somalia', 'Africa', 'Eastern Africa', 'Mogadishu', 'Arabic, Somali', '+252', 'Africa/Mogadishu', '+03:00', 'Fri', false, 'COMESA, AFCFTA, EAC', false),
  ('SR', 'SUR', 'SRD', '740', 'Republic of Suriname', 'South America', 'South America', 'Paramaribo', 'Dutch', '+597', 'America/Paramaribo', '-03:00', 'Sat, Sun', false, null, true),
  ('SS', 'SSD', 'SSP', '728', 'Republic of South Sudan', 'Africa', 'Eastern Africa', 'Juba', 'English', '+211', 'Africa/Juba', '+02:00', 'Sat, Sun', true, 'EAC', false),
  ('ST', 'STP', 'STN', '678', 'Democratic Republic of São Tomé and Príncipe', 'Africa', 'Middle Africa', 'São Tomé', 'Portuguese', '+239', 'Africa/Sao_Tome', '+00:00', 'Sat, Sun', false, 'AFCFTA', false),
  ('SV', 'SLV', 'USD', '222', 'Republic of El Salvador', 'North America', 'Central America', 'San Salvador', 'Spanish', '+503', 'America/El_Salvador', '-06:00', 'Sat, Sun', false, null, true),
  ('SX', 'SXM', 'XCG', '534', 'Sint Maarten', 'North America', 'Caribbean', 'Philipsburg', 'English, French, Dutch', '+1 721', 'America/Lower_Princes', '-04:00', 'Sat, Sun', false, null, null),
  ('SY', 'SYR', 'SYP', '760', 'Syrian Arab Republic', 'Asia', 'Western Asia', 'Damascus', 'Arabic', '+963', 'Asia/Damascus', '+03:00', 'Fri, Sat', false, 'GAFTA', false),
  ('SZ', 'SWZ', 'SZL', '748', 'Kingdom of Eswatini', 'Africa', 'Southern Africa', 'Mbabane', 'English, Swazi', '+268', 'Africa/Mbabane', '+02:00', 'Sat, Sun', true, 'COMESA, AFCFTA, SADC', true),
  ('TC', 'TCA', 'USD', '796', 'Turks and Caicos Islands', 'North America', 'Caribbean', 'Cockburn Town', 'English', '+1 649', 'America/Grand_Turk', '-05:00 / -04:00', 'Sat, Sun', false, null, null),
  ('TD', 'TCD', 'XAF', '148', 'Republic of Chad', 'Africa', 'Middle Africa', 'N''Djamena', 'Arabic, French', '+235', 'Africa/Ndjamena', '+01:00', 'Sat, Sun', true, 'AFCFTA', true),
  ('TF', 'ATF', 'EUR', '260', 'Territory of the French Southern and Antarctic Lands', 'Antarctica', null, 'Port-aux-Français', 'French', '+262', 'Indian/Kerguelen', '+05:00', null, false, null, null),
  ('TG', 'TGO', 'XOF', '768', 'Togolese Republic', 'Africa', 'Western Africa', 'Lomé', 'French', '+228', 'Africa/Lome', '+00:00', 'Sat, Sun', false, 'AFCFTA, ECOWAS', true),
  ('TH', 'THA', 'THB', '764', 'Kingdom of Thailand', 'Asia', 'South-eastern Asia', 'Bangkok', 'Thai', '+66', 'Asia/Bangkok', '+07:00', 'Sat, Sun', false, 'ASEAN', true),
  ('TJ', 'TJK', 'TJS', '762', 'Republic of Tajikistan', 'Asia', 'Central Asia', 'Dushanbe', 'Russian, Tajik', '+992', 'Asia/Dushanbe', '+05:00', 'Sat, Sun', true, null, true),
  ('TK', 'TKL', 'NZD', '772', 'Tokelau', 'Oceania', 'Polynesia', null, 'English, Samoan, Tokelauan', '+690', 'Pacific/Fakaofo', '+13:00', 'Sat, Sun', false, null, null),
  ('TL', 'TLS', 'USD', '626', 'Democratic Republic of Timor-Leste', 'Asia', 'South-eastern Asia', 'Dili', 'Portuguese, Tetum', '+670', 'Asia/Dili', '+09:00', 'Sat, Sun', false, 'ASEAN', true),
  ('TM', 'TKM', 'TMT', '795', 'Turkmenistan', 'Asia', 'Central Asia', 'Ashgabat', 'Russian, Turkmen', '+993', 'Asia/Ashgabat', '+05:00', 'Sat, Sun', true, null, false),
  ('TN', 'TUN', 'TND', '788', 'Tunisian Republic', 'Africa', 'Northern Africa', 'Tunis', 'Arabic', '+216', 'Africa/Tunis', '+01:00', 'Sat, Sun', false, 'GAFTA, AGADIR, COMESA, AFCFTA', true),
  ('TO', 'TON', 'TOP', '776', 'Kingdom of Tonga', 'Oceania', 'Polynesia', 'Nuku''alofa', 'English, Tongan', '+676', 'Pacific/Tongatapu', '+13:00', 'Sat, Sun', false, null, true),
  ('TR', 'TUR', 'TRY', '792', 'Republic of Türkiye', 'Asia', 'Western Asia', 'Ankara', 'Turkish', '+90', 'Europe/Istanbul', '+03:00', 'Sat, Sun', false, null, true),
  ('TT', 'TTO', 'TTD', '780', 'Republic of Trinidad and Tobago', 'North America', 'Caribbean', 'Port of Spain', 'English', '+1 868', 'America/Port_of_Spain', '-04:00', 'Sat, Sun', false, null, true),
  ('TV', 'TUV', 'AUD', '798', 'Tuvalu', 'Oceania', 'Polynesia', 'Funafuti', 'English, Tuvaluan', '+688', 'Pacific/Funafuti', '+12:00', 'Sat, Sun', false, null, false),
  ('TW', 'TWN', 'TWD', '158', 'Taiwan', 'Asia', 'Eastern Asia', 'Taipei', 'Chinese', '+886', 'Asia/Taipei', '+08:00', 'Sat, Sun', false, null, true),
  ('TZ', 'TZA', 'TZS', '834', 'United Republic of Tanzania', 'Africa', 'Eastern Africa', 'Dodoma', 'English, Swahili', '+255', 'Africa/Dar_es_Salaam', '+03:00', 'Sat, Sun', false, 'AFCFTA, EAC, SADC', true),
  ('UA', 'UKR', 'UAH', '804', 'Ukraine', 'Europe', 'Eastern Europe', 'Kyiv', 'Ukrainian', '+380', 'Europe/Kyiv', '+02:00 / +03:00', 'Sat, Sun', false, null, true),
  ('UG', 'UGA', 'UGX', '800', 'Republic of Uganda', 'Africa', 'Eastern Africa', 'Kampala', 'English, Swahili', '+256', 'Africa/Kampala', '+03:00', 'Sat, Sun', true, 'COMESA, AFCFTA, EAC', true),
  ('UM', 'UMI', 'USD', '581', 'United States Minor Outlying Islands', 'Oceania', 'Micronesia', null, 'English', null, null, null, null, false, null, null),
  ('US', 'USA', 'USD', '840', 'United States of America', 'North America', 'Northern America', 'Washington, D.C.', 'English', '+1', 'America/New_York', '-05:00 / -04:00', 'Sat, Sun', false, 'USMCA', true),
  ('UY', 'URY', 'UYU', '858', 'Oriental Republic of Uruguay', 'South America', 'South America', 'Montevideo', 'Spanish', '+598', 'America/Montevideo', '-03:00', 'Sat, Sun', false, 'MERCOSUR', true),
  ('UZ', 'UZB', 'UZS', '860', 'Republic of Uzbekistan', 'Asia', 'Central Asia', 'Tashkent', 'Russian, Uzbek', '+998', 'Asia/Tashkent', '+05:00', 'Sat, Sun', true, null, false),
  ('VA', 'VAT', 'EUR', '336', 'Vatican City State', 'Europe', 'Southern Europe', 'Vatican City', 'Italian, Latin', '+39 06', 'Europe/Vatican', '+01:00 / +02:00', 'Sat, Sun', true, null, false),
  ('VC', 'VCT', 'XCD', '670', 'Saint Vincent and the Grenadines', 'North America', 'Caribbean', 'Kingstown', 'English', '+1 784', 'America/St_Vincent', '-04:00', 'Sat, Sun', false, null, true),
  ('VE', 'VEN', 'VES', '862', 'Bolivarian Republic of Venezuela', 'South America', 'South America', 'Caracas', 'Spanish', '+58', 'America/Caracas', '-04:00', 'Sat, Sun', false, null, true),
  ('VG', 'VGB', 'USD', '092', 'British Virgin Islands', 'North America', 'Caribbean', 'Road Town', 'English', '+1 284', 'America/Tortola', '-04:00', 'Sat, Sun', false, null, null),
  ('VI', 'VIR', 'USD', '850', 'Virgin Islands of the United States', 'North America', 'Caribbean', 'Charlotte Amalie', 'English', '+1 340', 'America/St_Thomas', '-04:00', 'Sat, Sun', false, null, null),
  ('VN', 'VNM', 'VND', '704', 'Socialist Republic of Vietnam', 'Asia', 'South-eastern Asia', 'Hanoi', 'Vietnamese', '+84', 'Asia/Ho_Chi_Minh', '+07:00', 'Sat, Sun', false, 'ASEAN', true),
  ('VU', 'VUT', 'VUV', '548', 'Republic of Vanuatu', 'Oceania', 'Melanesia', 'Port Vila', 'Bislama, English, French', '+678', 'Pacific/Efate', '+11:00', 'Sat, Sun', false, null, true),
  ('WF', 'WLF', 'XPF', '876', 'Territory of the Wallis and Futuna Islands', 'Oceania', 'Polynesia', 'Mata-Utu', 'French', '+681', 'Pacific/Wallis', '+12:00', 'Sat, Sun', false, null, null),
  ('WS', 'WSM', 'WST', '882', 'Independent State of Samoa', 'Oceania', 'Polynesia', 'Apia', 'English, Samoan', '+685', 'Pacific/Apia', '+13:00', 'Sat, Sun', false, null, true),
  ('YE', 'YEM', 'YER', '887', 'Republic of Yemen', 'Asia', 'Western Asia', 'Sana''a', 'Arabic', '+967', 'Asia/Aden', '+03:00', 'Fri, Sat', false, 'GAFTA', true),
  ('YT', 'MYT', 'EUR', '175', 'Department of Mayotte', 'Africa', 'Eastern Africa', 'Mamoudzou', 'French', '+262', 'Indian/Mayotte', '+03:00', 'Sat, Sun', false, null, null),
  ('ZA', 'ZAF', 'ZAR', '710', 'Republic of South Africa', 'Africa', 'Southern Africa', 'Pretoria', 'Afrikaans, English, Southern Ndebele, Northern Sotho, Southern Sotho, Swazi, Tswana, Tsonga, Venda, Xhosa, Zulu', '+27', 'Africa/Johannesburg', '+02:00', 'Sat, Sun', false, 'AFCFTA, SADC', true),
  ('ZM', 'ZMB', 'ZMW', '894', 'Republic of Zambia', 'Africa', 'Eastern Africa', 'Lusaka', 'English', '+260', 'Africa/Lusaka', '+02:00', 'Sat, Sun', true, 'COMESA, AFCFTA, SADC', true),
  ('ZW', 'ZWE', 'ZWG', '716', 'Republic of Zimbabwe', 'Africa', 'Eastern Africa', 'Harare', 'Chibarwe, English, Kalanga, Khoisan, Ndau, Northern Ndebele, Chewa, Shona, Sotho, Tonga, Tswana, Tsonga, Venda, Xhosa, Zimbabwean Sign Language', '+263', 'Africa/Harare', '+02:00', 'Sat, Sun', true, 'COMESA, AFCFTA, SADC', true)
)
update md.cnt c
   set iso3 = coalesce(nullif(c.iso3, ''), v.iso3),
       cur_code = coalesce(nullif(c.cur_code, ''), v.cur),
       region = coalesce(nullif(c.region, ''), case v.code when 'IL' then 'MENA' end),
       iso_num = coalesce(c.iso_num, v.iso_num),
       official_name = coalesce(c.official_name, v.official_name),
       continent = coalesce(c.continent, v.continent),
       subregion = coalesce(c.subregion, v.subregion),
       capital = coalesce(c.capital, v.capital),
       languages = coalesce(c.languages, v.languages),
       calling_code = coalesce(c.calling_code, v.calling_code),
       time_zone = coalesce(c.time_zone, v.time_zone),
       utc_offset = coalesce(c.utc_offset, v.utc_offset),
       weekend = coalesce(c.weekend, v.weekend),
       landlocked = coalesce(c.landlocked, v.landlocked),
       trade_blocs = coalesce(c.trade_blocs, v.trade_blocs),
       wto_member = coalesce(c.wto_member, v.wto_member),
       updated_at = now()
  from v
 where c.cnt_code = v.code and c.tenant_id = 'a1000000-0000-0000-0000-000000000001';

-- 4. Pickers search every column, so with more columns more rows match. Rows whose name matches now come before the other matches
--    (same order in src/infra/cache/bcache.ts). Only the "order by" is new.
create or replace function public.mdx_lookup(p_code text, p_q text default null::text, p_filter_col text default null::text, p_filter_val text default null::text, p_key text default null::text, p_limit integer default 30)
returns table(row_key text, data jsonb)
language plpgsql stable security definer set search_path to 'public'
as $function$
declare t public.mdx_tables; lvl text; tid uuid := public.current_tenant_id(); linked uuid[] := public.mdx_linked_tenants();
        dep uuid := (select department_id from public.users where id = public.fn_me()); q text := nullif(trim(coalesce(p_q,'')), ''); b text;
begin
  select * into t from public.mdx_tables m where m.code = upper(p_code) and (m.tenant_id is null or m.tenant_id = tid)
   order by m.tenant_id nulls last limit 1;
  if not found or not public.mdx_can_see(t) then return; end if;
  lvl := public.mdx_level(t);
  b := public.mdx_branch_sql(t.id);
  if b is null then return; end if;
  return query execute format($q$
  select r.row_key, r.data from (%s) r
  where ($1 = 'F'
      or ($1 = 'R' and ($2 = 'portal' or r.tenant_id = any($3)))
      or ($1 = 'O' and ($2 = 'portal' or r.tenant_id = $4))
      or ($1 = 'RO' and r.tenant_id = $4)
      or ($1 = 'A' and ($4 = any(r.assigned_tenants) or (r.tenant_id = $4 and $5 = any(r.assigned_departments)))))
    and ($6::text is null or r.row_key = $6 or r.data->>($7) = $6)
    and (nullif($8,'') is null or nullif($9,'') is null or r.data->>$8 = $9)
    and ($10::text is null or r.row_key ilike '%%'||$10||'%%' or r.data::text ilike '%%'||$10||'%%')
  order by ($10 is not null and upper(r.row_key) = upper($10)) desc,
           ($10 is not null and r.row_key ilike $10||'%%') desc,
           ($10 is not null and coalesce(r.data->>$12 ilike $10||'%%', false)) desc,
           ($10 is not null and coalesce(r.data->>$12 ilike '%%'||$10||'%%', false)) desc, r.row_key
  limit least(greatest(coalesce($11,30),1), 100)$q$, b)
  using lvl, t.scope::text, linked, tid, dep, p_key, t.key_cols[1], p_filter_col, p_filter_val, q, p_limit, t.code || '_NAME';
end $function$;

-- 5. The new texts in the other 11 languages (translation queue), and the note for the in-app documentation.
select public.fn_ui_queue(array(
  select distinct x from md.cnt c, unnest(array[c.continent, c.subregion, c.capital, c.languages, c.weekend]) x where x is not null
  union
  select n ->> 'n' from public.mdx_tables t, jsonb_array_elements(t.cols) n where t.code = 'CNT'))
 where exists (select 1 from public.mdx_tables where code = 'CNT');
select public.fn_app_change_note('Master Data', 'The Countries list has 13 more columns: ISO numeric code, official name, continent, subregion, capital, languages, calling code, time zone, UTC offset, weekend, landlocked, trade blocs and WTO membership. ISO3 and currency are filled for every country. Everybody who can open Master Data or Locations sees them; country pickers show name matches first.')
 where exists (select 1 from public.mdx_tables where code = 'CNT');
