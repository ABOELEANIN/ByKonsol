-- Exchange rates: a daily update of md.cur with a switch on the Settings page. The switch starts OFF.
-- Source: the free currency-api (CC0), one file per day with what 1 EGP is in every currency.
set local lock_timeout = '3s';

create table if not exists md.fx_job (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  req_id bigint,
  asked_at timestamptz,
  tries integer not null default 0,
  last_ok_at timestamptz,
  last_count integer,
  last_kept text[],
  last_error text
);
comment on table md.fx_job is 'Daily exchange rate update: the switch (one row) and how the last run went.';
comment on column md.fx_job.enabled is 'The switch on the Settings page. Off = the daily job does nothing.';
comment on column md.fx_job.last_kept is 'Currencies whose new rate differed by more than half, so the old rate stayed.';
insert into md.fx_job (id) values (true) on conflict do nothing;
alter table md.fx_job enable row level security;
revoke all on md.fx_job from public, anon, authenticated;
select audit.fn_attach('md.fx_job', '{updated_at,req_id,asked_at,tries,last_ok_at,last_count,last_kept,last_error}');

-- Asks for the rates of today. The answer comes a moment later (pg_net); md.fn_fx_collect reads it.
create or replace function md.fn_fx_send() returns bigint
language plpgsql security definer set search_path to 'pg_temp'
as $$
declare rid bigint; n int;
begin
  select tries into n from md.fx_job where id for update;
  select net.http_get(url := case when n % 2 = 0 then 'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/egp.json'
                                  else 'https://latest.currency-api.pages.dev/v1/currencies/egp.json' end, timeout_milliseconds := 30000) into rid;
  update md.fx_job set req_id = rid, asked_at = now(), tries = n + 1 where id;
  return rid;
end $$;

-- Reads the answer into md.cur. Returns the number of rates, 0 after a bad answer, null while there is none yet.
create or replace function md.fn_fx_collect() returns integer
language plpgsql security definer set search_path to 'pg_temp'
as $$
declare j md.fx_job; h record; a jsonb; d date; n int; kept text[];
  p constant uuid := 'a1000000-0000-0000-0000-000000000001';
begin
  select * into j from md.fx_job where id for update;
  if j.req_id is null then return null; end if;
  select r.status_code, r.content, r.error_msg into h from net._http_response r where r.id = j.req_id limit 1;
  if not found then return null; end if;
  begin
    if h.status_code is distinct from 200 then raise exception '%', coalesce(h.error_msg, 'answer ' || h.status_code, 'no answer'); end if;
    a := h.content::jsonb;
    d := (a ->> 'date')::date;
    if d is null or jsonb_typeof(a -> 'egp') is distinct from 'object' or d > current_date + 1 then raise exception 'the answer has no usable rates'; end if;
    if d < (select max(c.latest_fx_date) from md.cur c where c.tenant_id = p and c.latest_fx_date ~ '^\d{4}-\d{2}-\d{2}$')::date then
      raise exception 'the rates of % are older than the ones in the list', d;
    end if;
    create temp table fx_new on commit drop as
      select c.row_key, round(v.r, 5 - floor(log(v.r))::int) as r, c.rate_to_egp as old
        from md.cur c
        cross join lateral (select 1 / nullif((a -> 'egp' ->> lower(c.cur_code))::numeric, 0) as r) v
       where c.tenant_id = p and c.cur_code <> 'EGP' and coalesce(c.fx_auto_update, true) and v.r > 0;
    -- a jump of more than half is more likely a mistake in the source than a real change: a person decides
    select array_agg(x.row_key order by x.row_key) into kept from pg_temp.fx_new x where x.old > 0 and (x.r > x.old * 1.5 or x.r < x.old / 1.5);
    update md.cur c
       set rate_to_egp = x.r, latest_fx_date = d::text, updated_at = now(), updated_by = null,
           fx_source = 'Daily reference rate ' || to_char(d, 'DD-Mon-YYYY') || ' (fawazahmed0 currency-api)' || coalesce(substring(c.fx_source from ' · .*$'), '')
      from pg_temp.fx_new x
     where c.tenant_id = p and c.row_key = x.row_key and x.row_key <> all (coalesce(kept, '{}'));
    get diagnostics n = row_count;
    drop table pg_temp.fx_new;
    if n = 0 then raise exception 'the answer has none of our currencies'; end if;
    update md.fx_job set req_id = null, tries = 0, last_ok_at = now(), last_count = n, last_kept = kept, last_error = null where id;
    return n;
  exception when others then
    update md.fx_job set req_id = null, last_error = left(sqlerrm, 300) where id;
    return 0;
  end;
end $$;

-- The daily job runs three times in a quarter of an hour: ask, read, and once more from the second address when that failed.
create or replace function md.fn_fx_tick() returns text
language plpgsql security definer set search_path to 'pg_temp'
as $$
declare j md.fx_job;
begin
  select * into j from md.fx_job where id;
  if not coalesce(j.enabled, false) then return 'off'; end if;
  if j.req_id is not null and md.fn_fx_collect() > 0 then return 'updated'; end if;
  if j.last_ok_at >= date_trunc('day', now()) then return 'done today'; end if;
  perform md.fn_fx_send();
  return 'asked';
end $$;
revoke all on function md.fn_fx_send(), md.fn_fx_collect(), md.fn_fx_tick() from public, anon, authenticated;

-- The card on the Settings page: Portal Super Admin and Portal Admins.
create or replace function public.fn_fx_schedule_get() returns jsonb
language sql stable security definer set search_path to 'pg_temp'
as $$
  select jsonb_build_object('enabled', j.enabled, 'last_ok_at', j.last_ok_at, 'count', j.last_count, 'kept', to_jsonb(j.last_kept), 'error', j.last_error,
           'rate_date', (select max(c.latest_fx_date) from md.cur c where c.tenant_id = 'a1000000-0000-0000-0000-000000000001'))
    from md.fx_job j where j.id and coalesce(public.is_platform_admin(), false)
$$;
create or replace function public.fn_fx_schedule_set(p_enabled boolean) returns jsonb
language plpgsql security definer set search_path to 'pg_temp'
as $$
begin
  if not coalesce(public.is_platform_admin(), false) then raise exception 'Portal admins only' using errcode = '42501'; end if;
  update md.fx_job set enabled = coalesce(p_enabled, false), updated_at = now(), updated_by = auth.uid(), req_id = null, tries = 0 where id;
  return public.fn_fx_schedule_get();
end $$;
revoke all on function public.fn_fx_schedule_get(), public.fn_fx_schedule_set(boolean) from public, anon;
grant execute on function public.fn_fx_schedule_get(), public.fn_fx_schedule_set(boolean) to authenticated, service_role;

select cron.schedule('fx-rates-daily', '30,35,45 4 * * *', 'select md.fn_fx_tick()');

-- The texts of the card in the languages that come from the database (the other five are in src/infra/i18n/dict).
insert into public.name_translations (en, kind, source, de, hi, pt, ja, ru, ko)
select v.*  from (values
  ('EXCHANGE RATES', 'dict', 'fx', 'WECHSELKURSE', 'विनिमय दरें', 'TAXAS DE CÂMBIO', '為替レート', 'КУРСЫ ВАЛЮТ', '환율'),
  ('Currency rates to EGP in Master Data, the same for every organization. Source: a free public daily rate.', 'dict', 'fx', 'Währungskurse in EGP in den Stammdaten, für alle Organisationen gleich. Quelle: ein kostenloser öffentlicher Tageskurs.', 'मास्टर डेटा में EGP के मुकाबले मुद्रा दरें, हर संगठन के लिए समान। स्रोत: मुफ़्त सार्वजनिक दैनिक दर।', 'Taxas de câmbio em EGP nos dados mestres, iguais para todas as organizações. Fonte: uma taxa diária pública gratuita.', 'マスターデータの対EGP為替レート。すべての組織で共通です。出典：無料の公開日次レート。', 'Курсы валют к EGP в основных данных, одинаковые для всех организаций. Источник: бесплатный публичный дневной курс.', '기준 데이터의 EGP 대비 환율이며 모든 조직에 동일합니다. 출처: 무료 공개 일일 환율.'),
  ('DAILY UPDATE', 'dict', 'fx', 'TÄGLICHE AKTUALISIERUNG', 'दैनिक अपडेट', 'ATUALIZAÇÃO DIÁRIA', '毎日の更新', 'ЕЖЕДНЕВНОЕ ОБНОВЛЕНИЕ', '매일 업데이트'),
  ('Every day at 04:30 UTC. When it is off, rates change only by hand in Master Data.', 'dict', 'fx', 'Jeden Tag um 04:30 UTC. Wenn aus, ändern sich Kurse nur von Hand in den Stammdaten.', 'हर दिन 04:30 UTC पर। बंद होने पर दरें केवल मास्टर डेटा में हाथ से बदलती हैं।', 'Todos os dias às 04:30 UTC. Quando desligada, as taxas só mudam manualmente nos dados mestres.', '毎日04:30 UTCに実行。オフの場合、レートはマスターデータで手動でのみ変更されます。', 'Каждый день в 04:30 UTC. Если выключено, курсы меняются только вручную в основных данных.', '매일 04:30 UTC에 실행됩니다. 꺼져 있으면 기준 데이터에서 직접 바꿀 때만 환율이 변경됩니다.'),
  ('DATE OF THE RATES', 'dict', 'fx', 'DATUM DER KURSE', 'दरों की तिथि', 'DATA DAS TAXAS', 'レートの日付', 'ДАТА КУРСОВ', '환율 날짜'),
  ('LAST UPDATE', 'dict', 'fx', 'LETZTE AKTUALISIERUNG', 'अंतिम अपडेट', 'ÚLTIMA ATUALIZAÇÃO', '最終更新', 'ПОСЛЕДНЕЕ ОБНОВЛЕНИЕ', '마지막 업데이트'),
  ('NOT CHANGED, PLEASE CHECK', 'dict', 'fx', 'NICHT GEÄNDERT, BITTE PRÜFEN', 'नहीं बदला गया, कृपया जाँचें', 'NÃO ALTERADAS, VERIFIQUE', '未変更、確認してください', 'НЕ ИЗМЕНЕНЫ, ПРОВЕРЬТЕ', '변경되지 않음, 확인하세요'),
  ('LAST PROBLEM', 'dict', 'fx', 'LETZTES PROBLEM', 'अंतिम समस्या', 'ÚLTIMO PROBLEMA', '最後の問題', 'ПОСЛЕДНЯЯ ПРОБЛЕМА', '마지막 문제'),
  ('Daily exchange rate update is on', 'dict', 'fx', 'Tägliche Kursaktualisierung ist an', 'दैनिक विनिमय दर अपडेट चालू है', 'A atualização diária de câmbio está ligada', '為替レートの毎日更新はオンです', 'Ежедневное обновление курсов включено', '환율 매일 업데이트가 켜졌습니다'),
  ('Daily exchange rate update is off', 'dict', 'fx', 'Tägliche Kursaktualisierung ist aus', 'दैनिक विनिमय दर अपडेट बंद है', 'A atualização diária de câmbio está desligada', '為替レートの毎日更新はオフです', 'Ежедневное обновление курсов выключено', '환율 매일 업데이트가 꺼졌습니다')
) v(en, kind, source, de, hi, pt, ja, ru, ko)
on conflict do nothing;

select public.fn_app_change_note('Settings', 'The Settings page has a new card Exchange Rates with a switch for the daily update of the currency rates in Master Data. It is off at first. When it is on, the rates to EGP are updated every day at 04:30 UTC; a rate that differs by more than half stays as it was and is shown on the card. Only the Portal Super Admin and Portal Admins see the card.')
 where exists (select 1 from public.mdx_tables where code = 'CUR');
