-- Currencies: one table. The Master Data list EXCHANGE RATE (FXE, table md.fxe) moves into CURRENCY (CUR, table md.cur).
-- Every row of md.fxe was a rate to EGP, and md.cur already had the same rate and date in rate_to_egp and latest_fx_date.
-- So base_rate, base_date, to_cur and cur_name are not copied as new columns; the budget rates, the source and the auto-update mark are.
set local lock_timeout = '3s';

-- 1. Columns
alter table md.cur
  add column if not exists fx_auto_update boolean,
  add column if not exists fx_source text,
  add column if not exists budget_year numeric,
  add column if not exists budget_m01 numeric,
  add column if not exists budget_m02 numeric,
  add column if not exists budget_m03 numeric,
  add column if not exists budget_m04 numeric,
  add column if not exists budget_m05 numeric,
  add column if not exists budget_m06 numeric,
  add column if not exists budget_m07 numeric,
  add column if not exists budget_m08 numeric,
  add column if not exists budget_m09 numeric,
  add column if not exists budget_m10 numeric,
  add column if not exists budget_m11 numeric,
  add column if not exists budget_m12 numeric;
comment on column md.cur.rate_to_egp is 'Exchange rate: how many EGP one unit of this currency is on LATEST_FX_DATE. item.fx reads it.';
comment on column md.cur.latest_fx_date is 'Day of RATE_TO_EGP, as YYYY-MM-DD. Without it item.fx does not use the rate.';
comment on column md.cur.fx_auto_update is 'Yes = the rate may be updated by an import. No = only by hand.';
comment on column md.cur.fx_source is 'Where the rate comes from.';
comment on column md.cur.budget_year is 'Year of the budget rates BUDGET_M01 to BUDGET_M12.';
comment on column md.cur.budget_m01 is 'Budget rate to EGP for January; budget_m02 to budget_m12 are the other months.';

-- 2. Values. Somebody may have edited a list since this was written: stop rather than lose a rate.
do $do$
begin
  if exists (select 1 from md.fxe where coalesce(nullif(to_cur, ''), 'EGP') <> 'EGP') then
    raise exception 'md.fxe has a rate that is not to EGP: md.cur has no place for it';
  end if;
  if exists (select 1 from md.fxe where extra is not null and extra <> '{}'::jsonb) then
    raise exception 'md.fxe has values in extra that would be lost';
  end if;
  if exists (select 1 from md.fxe f where not exists (select 1 from md.cur c where c.tenant_id = f.tenant_id and c.row_key = f.row_key and c.cur_code = f.fxe_code)) then
    raise exception 'md.fxe has a currency that md.cur does not have';
  end if;
end $do$;
update md.cur c
   set rate_to_egp = coalesce(f.base_rate, c.rate_to_egp), latest_fx_date = coalesce(f.base_date, c.latest_fx_date),
       fx_auto_update = f.auto_update, fx_source = f.source, budget_year = f.budget_year,
       budget_m01 = f.m01, budget_m02 = f.m02, budget_m03 = f.m03, budget_m04 = f.m04, budget_m05 = f.m05, budget_m06 = f.m06,
       budget_m07 = f.m07, budget_m08 = f.m08, budget_m09 = f.m09, budget_m10 = f.m10, budget_m11 = f.m11, budget_m12 = f.m12,
       updated_at = now()
  from md.fxe f
 where f.tenant_id = c.tenant_id and f.row_key = c.row_key;
set constraints all immediate; -- or the drop below is refused

-- 3. What reads the rates: item.fx reads this view.
create or replace view item.fx_rate as
 select md5(tenant_id::text || ':' || row_key)::uuid as id,
    cur_code::character(3) as currency,
    'EGP'::character(3) as quote,
    case when latest_fx_date ~ '^\d{4}-\d{2}-\d{2}$' then latest_fx_date::date end as rate_date,
    rate_to_egp as rate,
    'PORTAL'::text as source
   from md.cur c
  where tenant_id = 'a1000000-0000-0000-0000-000000000001'::uuid and rate_to_egp > 0 and cur_code <> 'EGP';

-- It wrote to the list FXE for the view public.exchange_rates, which was dropped on 21 December.
drop function core.vw_exchange_rates_w();

-- 4. The list CURRENCY shows the new columns; the list EXCHANGE RATE goes. The trigger on public.mdx_tables builds the view public.mdx_rows again.
update public.mdx_tables t
   set cols = t.cols || '[{"n": "FX_AUTO_UPDATE", "t": "yesno"}, {"n": "FX_SOURCE", "t": "text"}, {"n": "BUDGET_YEAR", "t": "number"},
                {"n": "BUDGET_M01", "t": "number"}, {"n": "BUDGET_M02", "t": "number"}, {"n": "BUDGET_M03", "t": "number"}, {"n": "BUDGET_M04", "t": "number"},
                {"n": "BUDGET_M05", "t": "number"}, {"n": "BUDGET_M06", "t": "number"}, {"n": "BUDGET_M07", "t": "number"}, {"n": "BUDGET_M08", "t": "number"},
                {"n": "BUDGET_M09", "t": "number"}, {"n": "BUDGET_M10", "t": "number"}, {"n": "BUDGET_M11", "t": "number"}, {"n": "BUDGET_M12", "t": "number"}]'::jsonb,
       updated_at = now()
 where t.code = 'CUR' and not t.cols @> '[{"n": "BUDGET_YEAR"}]'::jsonb;
delete from public.mdx_tables where code = 'FXE';

-- A database built from the files has no rows in public.mdx_tables, so there the view is changed here.
do $do$
declare w text := pg_get_viewdef('public.mdx_rows'::regclass);
begin
  if exists (select 1 from public.mdx_tables where code = 'CUR') then return; end if;
  w := replace(w, '''RATE_TO_EGP'', cur.rate_to_egp', $v$'RATE_TO_EGP', cur.rate_to_egp, 'FX_AUTO_UPDATE', case when cur.fx_auto_update then 'Y' when not cur.fx_auto_update then 'N' end, 'FX_SOURCE', cur.fx_source, 'BUDGET_YEAR', cur.budget_year, 'BUDGET_M01', cur.budget_m01, 'BUDGET_M02', cur.budget_m02, 'BUDGET_M03', cur.budget_m03, 'BUDGET_M04', cur.budget_m04, 'BUDGET_M05', cur.budget_m05, 'BUDGET_M06', cur.budget_m06, 'BUDGET_M07', cur.budget_m07, 'BUDGET_M08', cur.budget_m08, 'BUDGET_M09', cur.budget_m09, 'BUDGET_M10', cur.budget_m10, 'BUDGET_M11', cur.budget_m11, 'BUDGET_M12', cur.budget_m12$v$);
  w := regexp_replace(w, 'SELECT ''[0-9a-f-]{36}''::uuid AS table_id,\s+fxe\.tenant_id,.*?FROM md\.fxe\s+UNION ALL\s+', '');
  if w ~ 'fxe\.' or w !~ 'cur\.budget_m12' then raise exception 'public.mdx_rows: the currency columns were not found'; end if;
  execute 'create or replace view public.mdx_rows as ' || w;
end $do$;

-- 5. The second copy goes.
drop table md.fxe;

-- 6. The column names in the 11 other languages, and the note for the in-app documentation.
insert into public.name_translations (en, kind, source, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
select v.en, 'ui', 'currencies', v.ar, v.tr, v.fr, v.es, v.zh, v.de, v.hi, v.pt, v.ja, v.ru, v.ko
from (
  values
  ('RATE_TO_EGP', 'السعر مقابل الجنيه المصري', 'EGP KARŞILIĞI', 'TAUX EN EGP', 'TIPO A EGP', '兑埃及镑汇率', 'KURS IN EGP', 'EGP में दर', 'TAXA EM EGP', '対EGPレート', 'КУРС К EGP', 'EGP 환율'),
  ('LATEST_FX_DATE', 'تاريخ آخر سعر صرف', 'SON KUR TARİHİ', 'DATE DU DERNIER TAUX', 'FECHA DEL ÚLTIMO TIPO', '最新汇率日期', 'DATUM DES LETZTEN KURSES', 'नवीनतम दर की तिथि', 'DATA DA ÚLTIMA TAXA', '最新レートの日付', 'ДАТА ПОСЛЕДНЕГО КУРСА', '최근 환율 날짜'),
  ('FX_AUTO_UPDATE', 'تحديث السعر تلقائيًا', 'KURU OTOMATİK GÜNCELLE', 'MISE À JOUR AUTO DU TAUX', 'ACTUALIZAR TIPO AUTOMÁTICAMENTE', '自动更新汇率', 'KURS AUTOMATISCH AKTUALISIEREN', 'दर का स्वतः अपडेट', 'ATUALIZAR TAXA AUTOMATICAMENTE', 'レート自動更新', 'АВТООБНОВЛЕНИЕ КУРСА', '환율 자동 업데이트'),
  ('FX_SOURCE', 'مصدر سعر الصرف', 'KUR KAYNAĞI', 'SOURCE DU TAUX', 'FUENTE DEL TIPO', '汇率来源', 'KURSQUELLE', 'दर का स्रोत', 'FONTE DA TAXA', 'レートの出所', 'ИСТОЧНИК КУРСА', '환율 출처'),
  ('BUDGET_YEAR', 'سنة الموازنة', 'BÜTÇE YILI', 'ANNÉE BUDGÉTAIRE', 'AÑO DEL PRESUPUESTO', '预算年度', 'BUDGETJAHR', 'बजट वर्ष', 'ANO DO ORÇAMENTO', '予算年度', 'БЮДЖЕТНЫЙ ГОД', '예산 연도')
  union all
  select 'BUDGET_M' || m, 'سعر الموازنة شهر ' || m, 'BÜTÇE KURU AY ' || m, 'TAUX BUDGET MOIS ' || m, 'TIPO PRESUPUESTO MES ' || m, '预算汇率 ' || m || ' 月',
         'BUDGETKURS MONAT ' || m, 'बजट दर माह ' || m, 'TAXA ORÇAMENTO MÊS ' || m, '予算レート ' || m || '月', 'БЮДЖЕТНЫЙ КУРС МЕСЯЦ ' || m, '예산 환율 ' || m || '월'
    from (select lpad(g::text, 2, '0') m from generate_series(1, 12) g) x
) v(en, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko)
 where exists (select 1 from public.mdx_tables where code = 'CUR')
on conflict do nothing;

select public.fn_app_change_note('Master Data', 'The Currency list now holds the exchange rates too, so the separate Exchange Rate list is gone. The rate to EGP and its date were already there; new columns are the source of the rate, the auto-update mark, the budget year and the budget rate per month. Logistics Managers and Portal Admins see it in Master Data.')
 where exists (select 1 from public.mdx_tables where code = 'CUR');
