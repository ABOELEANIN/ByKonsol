set local lock_timeout = '3s';
-- SCZN, the Suez Canal Economic Zone, beside SPZN for the other special economic zones (owner, 1 January 2027). Every rule asks for
-- the customs side, so it follows the economic zones everywhere: registration, flows, permits, signs and the advice on modules.
insert into core.operating_regime (code, sort, customs_side, name_en, name_ar, name_tr, name_fr, name_es, name_zh, name_de, name_hi, name_pt, name_ja, name_ru, name_ko) values
('SCZN', 8, 'ECONOMIC_ZONE', 'Suez Canal Economic Zone', 'المنطقة الاقتصادية لقناة السويس', 'Süveyş Kanalı Ekonomik Bölgesi', 'Zone économique du canal de Suez', 'Zona Económica del Canal de Suez', '苏伊士运河经济区', 'Wirtschaftszone Suezkanal', 'स्वेज़ नहर आर्थिक क्षेत्र', 'Zona Económica do Canal de Suez', 'スエズ運河経済特区', 'Экономическая зона Суэцкого канала', '수에즈 운하 경제구역');

-- GEN, a mainland company outside the Investment Law, is not wanted as a regime of its own (owner, same day). Its companies are mainland
-- companies like those of MNLD, with the same customs side, so no rule changes for them.
update core.organizations set operating_regime = 'MNLD', updated_at = now() where operating_regime = 'GEN';
update public.organization_signups set operating_regime = 'MNLD' where operating_regime = 'GEN';
delete from core.operating_regime where code = 'GEN';

-- MNLD is called Mainland, not Mainland Investment (owner, same day): it holds every company on the mainland now. Same word as on the screens.
update core.operating_regime set name_en = 'Mainland', name_ar = 'البر الرئيسي', name_tr = 'Ana kara', name_fr = 'Territoire principal',
  name_es = 'Territorio principal', name_zh = '本土', name_de = 'Festland', name_hi = 'मुख्य भूमि', name_pt = 'Território principal',
  name_ja = '本土', name_ru = 'Материковая часть', name_ko = '본토' where code = 'MNLD';

select public.fn_app_change_note('Settings', 'The operating regimes have SCZN, Suez Canal Economic Zone, beside SPZN for the other special economic zones. It follows the same rules as an economic zone. An organization chooses it when it registers, and in COMPANY PROFILE on ALL SETTINGS.');
select public.fn_app_change_note('Settings', 'The operating regime GEN is removed. A company on the mainland has MNLD, which is called Mainland and no longer Mainland Investment, and organizations that had GEN were moved to MNLD. Nothing else changed for them.');
