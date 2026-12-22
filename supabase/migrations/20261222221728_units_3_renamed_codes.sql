-- Units of measure: the metric ton has the code MTN now (was TNE) and the lump sum LMS (was LS), changed in Master Data on
-- 22 Dec 2026. Same values and names as in the two steps before; imports still read the old codes, through ALIASES.
set local lock_timeout = '3s';
with v(code, symbol, base_uom, to_base, conversion, system, unece_code, aliases, description, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko) as (values
  ('MTN', 't', 'KGM', 1000, 'Fixed', 'Metric', 'TNE', 'TNE, T, MT, TON, TONS, TONNE', 'Metric ton, 1000 kilograms. Not the US short ton or the UK long ton.',
   'طن', 'Metrik ton', 'Tonne métrique', 'Tonelada métrica', '公吨', 'Metrische Tonne', 'मीट्रिक टन', 'Tonelada métrica', 'メートルトン', 'Метрическая тонна', '미터톤'),
  ('LMS', null, null, null, 'None', null, 'LS', 'LS, LUMP SUM', 'One price for the whole service.',
   'مبلغ مقطوع (خدمة)', 'Götürü bedel (hizmet)', 'Forfait (service)', 'Suma global (servicio)', '一次性总价（服务）', 'Pauschalbetrag (Dienstleistung)', 'एकमुश्त राशि (सेवा)', 'Valor global (serviço)', '一式（サービス）', 'Паушальная сумма (услуга)', '일괄 금액 (서비스)')
)
update md.uom u
   set symbol = v.symbol, base_uom = v.base_uom, to_base = v.to_base, conversion = v.conversion, system = v.system,
       unece_code = v.unece_code, aliases = v.aliases, description = v.description,
       uom_name_ar = coalesce(u.uom_name_ar, v.ar), uom_name_tr = v.tr, uom_name_fr = v.fr, uom_name_es = v.es, uom_name_zh = v.zh, uom_name_de = v.de, uom_name_hi = v.hi, uom_name_pt = v.pt, uom_name_ja = v.ja, uom_name_ru = v.ru, uom_name_ko = v.ko,
       updated_at = now()
  from v
 where u.uom_code = v.code and u.tenant_id = 'a1000000-0000-0000-0000-000000000001';
