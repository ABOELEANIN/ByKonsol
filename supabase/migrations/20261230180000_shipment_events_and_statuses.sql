-- Two things the owner asked for on 30 December 2026 (docs/adr/0071).
-- 1. The event codes of a shipment (ops.milestone.event_code) are a list of Master Data, md.evt, with names in 12 languages and an order.
-- 2. The status of a shipment on My MAP follows from the dates of these events. Until now the events that lead to each status were written
--    in ops.fn_map_shipments, and the names and colours in the app. Now the Portal Super Admin sets all three for everyone (Settings, SHIPMENT STATUS
--    SETTINGS), and the people who work on a shipment correct its dates. The rows below are the rule as it was, so no shipment changes its status here.
set local lock_timeout = '3s';

-- ---------- 1. the event codes ----------
create table md.evt (
  tenant_id uuid not null references core.organizations (organization_id) deferrable initially deferred,
  row_key text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  assigned_tenants uuid[],
  assigned_departments uuid[],
  extra jsonb,
  evt_code text constraint evt_evt_code_key unique constraint evt_evt_code_check check (evt_code ~ '^[A-Z][A-Z0-9_]{1,29}$'),
  evt_seq numeric,
  evt_name text, evt_name_ar text, evt_name_tr text, evt_name_fr text, evt_name_es text, evt_name_zh text, evt_name_de text, evt_name_hi text, evt_name_pt text, evt_name_ja text, evt_name_ru text, evt_name_ko text,
  active boolean default true,
  primary key (tenant_id, row_key)
);
comment on table md.evt is 'EVENT CODE (master-data list EVT): what can happen to a shipment, with a planned and an actual date in ops.milestone';
comment on column md.evt.tenant_id is 'Portal client (tenant) that owns the row; row security filters on it.';
comment on column md.evt.updated_at is 'When the row was last changed (UTC).';
comment on column md.evt.evt_code is 'Code of the event, as ops.milestone.event_code keeps it.';
comment on column md.evt.evt_seq is 'Place in the usual order of events.';
alter table md.evt enable row level security;
create policy ref_read on md.evt for select to authenticated using (tenant_id = 'a1000000-0000-0000-0000-000000000001'::uuid or tenant_id = (select public.current_tenant_id()));
revoke all on md.evt from public, anon, authenticated, service_role;
grant select on md.evt to authenticated;
create trigger trg_01_text_unchanged before update of evt_name on md.evt for each row execute function public.trg_text_unchanged('evt_name');
create trigger trg_80_text_typed after insert or delete or update of evt_name on md.evt for each row execute function public.trg_text_typed('', 'evt_name:list:');
create trigger trg_names before insert or update of evt_name, evt_name_ar, evt_name_tr, evt_name_fr, evt_name_es, evt_name_zh, evt_name_de, evt_name_hi, evt_name_pt, evt_name_ja, evt_name_ru, evt_name_ko on md.evt
  for each row execute function md.trg_names('evt_name', 'evt_name', 'true');
create trigger zz_audit after insert or delete or update on md.evt for each row execute function audit.fn_log('updated_at');

-- The app writes these codes itself, so they keep their name; everything else about them can change
create function md.trg_event_code_stays() returns trigger language plpgsql security definer set search_path to '' as $function$
begin
  if tg_op = 'UPDATE' and new.evt_code is not distinct from old.evt_code then return new; end if;
  if old.evt_code = any ('{CARGO_READY,PICKUP,EMPTY_PICKED_UP,SHIPPER_LOADED,WAREHOUSE_IN,CUT_OFF,DCO,GCO,PORT_IN,LOADED,EXPORT_CLEARED,ON_BOARD,DISPATCHED,DEPARTURE,ARRIVAL,CUSTOMS_DECLARED,RELEASED,GATE_OUT,ARRIVED_SITE,RECEIVED,DELIVERED,EMPTY_RETURNED}'::text[]) then
    raise exception 'The app records this event itself, so its code cannot be changed or deleted';
  end if;
  if exists (select 1 from ops.shipment_status s where old.evt_code = any (s.import || s.export || s.local)) then
    raise exception 'This event leads to a status: take it out of SHIPMENT STATUS SETTINGS first';
  end if;
  return case tg_op when 'DELETE' then old else new end;
end $function$;
revoke all on function md.trg_event_code_stays() from public, anon, authenticated;
create trigger trg_02_code_stays before delete or update of evt_code on md.evt for each row execute function md.trg_event_code_stays();

-- the names of the list are kept in 12 languages, as those of the other lists
do $do$
declare d text := pg_get_functiondef('md.name_lists()'::regprocedure); v_old text := $a$('DOC', 'doc_name', 'doc_name', true),$a$;
begin
  if position(v_old in d) = 0 then raise exception 'md.name_lists: % was not found', v_old; end if;
  execute replace(d, v_old, v_old || $a$
  ('EVT', 'evt_name', 'evt_name', true),$a$);
end $do$;

-- the list on the page of Master Data. The trigger on public.mdx_tables builds the view public.mdx_rows again
insert into public.mdx_tables (id, code, title, grp, kind, scope, source, access, key_cols, position, cols)
  select '5b0c8f7e-3d52-4c1a-9a64-7e2f1c9d6a31', 'EVT', 'EVENT CODE', m.grp, m.kind, m.scope, m.source, m.access, array['EVT_CODE'], 26,
    (select jsonb_agg(jsonb_build_object('n', n, 't', case n when 'ACTIVE' then 'yesno' when 'EVT_SEQ' then 'number' else 'text' end) order by i)
      from unnest(array['EVT_CODE', 'EVT_SEQ', 'EVT_NAME', 'EVT_NAME_AR', 'EVT_NAME_TR', 'EVT_NAME_FR', 'EVT_NAME_ES', 'EVT_NAME_ZH', 'EVT_NAME_DE', 'EVT_NAME_HI', 'EVT_NAME_PT', 'EVT_NAME_JA', 'EVT_NAME_RU', 'EVT_NAME_KO', 'ACTIVE']) with ordinality x (n, i))
  from public.mdx_tables m where m.code = 'MTC';
select public.fn_ui_queue(array['EVT_CODE', 'EVT_SEQ', 'EVT_NAME', 'EVENT CODE']) where exists (select 1 from public.mdx_tables where code = 'MTC');
-- a database built from the files has no rows in public.mdx_tables, so there the view gets the same here
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); v_was text := E'           FROM md.mtc\n';
begin
  if exists (select 1 from public.mdx_tables where code = 'MTC') or position('md.mtc' in v) = 0 then return; end if;
  if length(v) - length(replace(v, v_was, '')) <> length(v_was) then raise exception 'public.mdx_rows: % was not found once', v_was; end if;
  execute 'create or replace view public.mdx_rows as ' || replace(v, v_was, v_was || E'        UNION ALL
         SELECT ''5b0c8f7e-3d52-4c1a-9a64-7e2f1c9d6a31''::uuid AS table_id, evt.tenant_id, evt.row_key,
            (COALESCE(evt.extra, ''{}''::jsonb) || jsonb_strip_nulls(jsonb_build_object(''EVT_CODE'', evt.evt_code, ''EVT_SEQ'', evt.evt_seq, ''EVT_NAME'', evt.evt_name, ''EVT_NAME_AR'', evt.evt_name_ar, ''EVT_NAME_TR'', evt.evt_name_tr, ''EVT_NAME_FR'', evt.evt_name_fr, ''EVT_NAME_ES'', evt.evt_name_es, ''EVT_NAME_ZH'', evt.evt_name_zh, ''EVT_NAME_DE'', evt.evt_name_de, ''EVT_NAME_HI'', evt.evt_name_hi, ''EVT_NAME_PT'', evt.evt_name_pt, ''EVT_NAME_JA'', evt.evt_name_ja, ''EVT_NAME_RU'', evt.evt_name_ru, ''EVT_NAME_KO'', evt.evt_name_ko, ''ACTIVE'',
              CASE WHEN evt.active THEN ''Y''::text WHEN (NOT evt.active) THEN ''N''::text ELSE NULL::text END))) AS data,
            evt.updated_at, evt.updated_by, evt.assigned_tenants, evt.assigned_departments
           FROM md.evt\n');
end $do$;

insert into md.evt (tenant_id, row_key, evt_code, evt_seq, evt_name, evt_name_ar, evt_name_tr, evt_name_fr, evt_name_es, evt_name_zh, evt_name_de, evt_name_hi, evt_name_pt, evt_name_ja, evt_name_ru, evt_name_ko)
select o.organization_id, x.code, x.code, x.seq, x.name, x.ar, x.tr, x.fr, x.es, x.zh, x.de, x.hi, x.pt, x.ja, x.ru, x.ko from (values
  ('CARGO_READY', 10, 'Cargo ready', 'البضاعة جاهزة', 'Yük hazır', 'Marchandises prêtes', 'Carga lista', '货物备妥', 'Ware bereit', 'माल तैयार', 'Carga pronta', '貨物準備完了', 'Груз готов', '화물 준비 완료'),
  ('PICKUP', 20, 'Cargo picked up', 'تم استلام البضاعة', 'Yük teslim alındı', 'Marchandises enlevées', 'Carga recogida', '已提货', 'Ware abgeholt', 'माल उठाया गया', 'Carga coletada', '貨物を集荷済み', 'Груз забран', '화물 픽업 완료'),
  ('EMPTY_PICKED_UP', 30, 'Empty containers picked up', 'تم استلام الحاويات الفارغة', 'Boş konteynerler alındı', 'Conteneurs vides retirés', 'Contenedores vacíos recogidos', '已提取空箱', 'Leere Container abgeholt', 'खाली कंटेनर उठाए गए', 'Contêineres vazios retirados', '空コンテナを引き取り済み', 'Порожние контейнеры получены', '빈 컨테이너 반출'),
  ('SHIPPER_LOADED', 40, 'Goods loaded at the shipper', 'تم تحميل البضاعة عند الشاحن', 'Mallar göndericide yüklendi', 'Marchandises chargées chez l’expéditeur', 'Mercancía cargada donde el expedidor', '货物已在发货人处装载', 'Ware beim Versender verladen', 'शिपर के यहाँ माल लोड हुआ', 'Mercadoria carregada no embarcador', '荷送人で貨物を積込', 'Груз погружен у отправителя', '송하인 측에서 화물 적재'),
  ('WAREHOUSE_IN', 50, 'Goods received in the warehouse of the service provider', 'تم استلام البضاعة في مخزن مقدم الخدمة', 'Mallar hizmet sağlayıcının deposuna alındı', 'Marchandises reçues dans l’entrepôt du prestataire', 'Mercancía recibida en el almacén del proveedor de servicios', '货物已进入服务商仓库', 'Ware im Lager des Dienstleisters eingegangen', 'माल सेवा प्रदाता के गोदाम में पहुँचा', 'Mercadoria recebida no armazém do prestador de serviços', 'サービス提供者の倉庫で貨物を受領', 'Груз принят на склад поставщика услуг', '서비스 제공업체 창고에 화물 입고'),
  ('CUT_OFF', 60, 'Cut-off', 'آخر موعد للتسليم', 'Son teslim zamanı', 'Date limite de remise', 'Fecha límite de entrega', '截关时间', 'Annahmeschluss', 'अंतिम स्वीकृति समय', 'Prazo limite de entrega', 'カットオフ', 'Крайний срок сдачи груза', '반입 마감'),
  ('DCO', 62, 'Documents cut-off (DCO)', 'آخر موعد لتسليم المستندات (DCO)', 'Evrak kapanışı (DCO)', 'Clôture documentaire (DCO)', 'Cierre documental (DCO)', '截单时间 (DCO)', 'Dokumentenschluss (DCO)', 'दस्तावेज़ जमा करने का अंतिम समय (DCO)', 'Prazo limite de documentos (DCO)', '書類カットオフ (DCO)', 'Крайний срок подачи документов (DCO)', '서류 마감 (DCO)'),
  ('GCO', 65, 'Gate in cut-off (GCO)', 'آخر موعد لدخول البوابة (GCO)', 'Liman giriş kapanışı (GCO)', 'Clôture de l’entrée au terminal (GCO)', 'Cierre de entrada a terminal (GCO)', '截港时间 (GCO)', 'Annahmeschluss am Terminal (GCO)', 'टर्मिनल प्रवेश का अंतिम समय (GCO)', 'Prazo limite de entrada no terminal (GCO)', '搬入カットオフ (GCO)', 'Крайний срок ввоза на терминал (GCO)', '게이트 반입 마감 (GCO)'),
  ('PORT_IN', 70, 'Containers entered the port', 'دخلت الحاويات الميناء', 'Konteynerler limana girdi', 'Conteneurs entrés au port', 'Contenedores ingresados al puerto', '集装箱已进港', 'Container im Hafen eingegangen', 'कंटेनर बंदरगाह में पहुँचे', 'Contêineres entraram no porto', 'コンテナが港に搬入', 'Контейнеры завезены в порт', '컨테이너 항만 반입'),
  ('LOADED', 80, 'Loaded', 'تم التحميل', 'Yüklendi', 'Chargé', 'Cargado', '已装载', 'Verladen', 'लोड किया गया', 'Carregado', '積込済み', 'Погружено', '선적 완료'),
  ('EXPORT_CLEARED', 90, 'Customs cleared the goods for export', 'أفرجت الجمارك عن البضاعة للتصدير', 'Gümrük malları ihracat için serbest bıraktı', 'La douane a dédouané les marchandises à l’export', 'La aduana despachó la mercancía para exportación', '海关已放行出口', 'Zoll hat die Ware zur Ausfuhr freigegeben', 'सीमा शुल्क ने निर्यात के लिए माल छोड़ा', 'A alfândega liberou a mercadoria para exportação', '税関が輸出を許可', 'Таможня выпустила груз на экспорт', '세관이 수출 통관 완료'),
  ('ON_BOARD', 100, 'On board', 'على متن الناقل', 'Araca yüklendi', 'À bord', 'A bordo', '已装船（机）', 'An Bord', 'वाहन पर लदा', 'A bordo', '船積み・搭載済み', 'На борту', '본선 적재'),
  ('DISPATCHED', 110, 'Dispatched', 'تم الإرسال', 'Sevk edildi', 'Expédié', 'Despachado', '已发运', 'Versandt', 'भेजा गया', 'Despachado', '発送済み', 'Отправлено', '발송됨'),
  ('DEPARTURE', 120, 'Departure', 'المغادرة', 'Kalkış', 'Départ', 'Salida', '出发', 'Abfahrt', 'प्रस्थान', 'Partida', '出発', 'Отправление', '출발'),
  ('ARRIVAL', 130, 'Arrival', 'الوصول', 'Varış', 'Arrivée', 'Llegada', '到达', 'Ankunft', 'आगमन', 'Chegada', '到着', 'Прибытие', '도착'),
  ('CUSTOMS_DECLARED', 140, 'Declared to customs', 'تم تقديم البيان الجمركي', 'Gümrüğe beyan edildi', 'Déclaré en douane', 'Declarado en aduana', '已报关', 'Beim Zoll angemeldet', 'सीमा शुल्क में घोषित', 'Declarado à alfândega', '税関に申告済み', 'Задекларировано на таможне', '세관 신고 완료'),
  ('RELEASED', 150, 'Released', 'تم الإفراج', 'Serbest bırakıldı', 'Mainlevée obtenue', 'Liberado', '已放行', 'Freigegeben', 'रिलीज़', 'Desembaraçada', '許可済み', 'Выпущено', '반출 승인됨'),
  ('GATE_OUT', 160, 'Left the port', 'غادرت الميناء', 'Limandan çıktı', 'Sorti du port', 'Salió del puerto', '已离港', 'Hafen verlassen', 'बंदरगाह से निकला', 'Saiu do porto', '港を搬出', 'Вывезено из порта', '항구 반출'),
  ('ARRIVED_SITE', 170, 'Arrived at the site', 'وصلت إلى الموقع', 'Tesise ulaştı', 'Arrivé sur le site', 'Llegó al sitio', '已到达场地', 'Am Standort angekommen', 'स्थल पर पहुँचा', 'Chegou ao local', '拠点に到着', 'Прибыло на объект', '현장 도착'),
  ('RECEIVED', 180, 'Received', 'مستلم', 'Alındı', 'Reçu', 'Recibido', '已接收', 'Erhalten', 'प्राप्त', 'Recebido', '受領済み', 'Получено', '수령됨'),
  ('DELIVERED', 190, 'Delivered', 'تم التسليم', 'Teslim edildi', 'Livré', 'Entregado', '已交付', 'Geliefert', 'वितरित', 'Entregue', '配達済み', 'Доставлено', '배송 완료'),
  ('EMPTY_RETURNED', 200, 'Empty container returned', 'تم إرجاع الحاوية الفارغة', 'Boş konteyner iade edildi', 'Conteneur vide restitué', 'Contenedor vacío devuelto', '空箱已归还', 'Leercontainer zurückgegeben', 'खाली कंटेनर लौटाया गया', 'Contêiner vazio devolvido', '空コンテナ返却済み', 'Порожний контейнер возвращён', '빈 컨테이너 반납')
) x (code, seq, name, ar, tr, fr, es, zh, de, hi, pt, ja, ru, ko) join core.organizations o on o.organization_id = 'a1000000-0000-0000-0000-000000000001';

-- a recorded event is one of the list; an event that was recorded cannot be deleted from it
alter table ops.milestone add constraint milestone_event_code_fkey foreign key (event_code) references md.evt (evt_code);

-- ---------- 2. the statuses ----------
create table ops.shipment_status (
  code text primary key check (code in ('BOOKED', 'EXPORT_CUSTOMS', 'LOADING', 'IN_TRANSIT', 'ARRIVED', 'AT_CUSTOMS', 'CLEARED', 'DELIVERED')),
  position smallint not null unique,
  name text check (length(btrim(name)) between 1 and 40),
  color text check (color ~ '^#[0-9A-F]{6}$'),
  import text[],
  export text[],
  local text[],
  planned boolean not null default false,
  updated_at timestamptz not null default now()
);
comment on table ops.shipment_status is 'The statuses of a shipment on My MAP, for all organizations: name, colour and the events (md.evt) whose recorded date leads to each. The furthest one reached counts';
comment on column ops.shipment_status.name is 'Null: the standard name of the app';
comment on column ops.shipment_status.color is 'Null: the standard colour of the app';
comment on column ops.shipment_status.import is 'Null: an import never has this status. Empty: it is switched off, except BOOKED, which is the start';
comment on column ops.shipment_status.planned is 'A planned departure that has passed counts until somebody records the real one';

insert into ops.shipment_status (code, position, import, export, local, planned) values
  ('BOOKED', 1, '{}', '{}', '{}', false),
  ('EXPORT_CUSTOMS', 2, null, '{CUSTOMS_DECLARED}', null, false),
  ('LOADING', 3, '{LOADED}', '{LOADED,RELEASED}', '{LOADED}', false),
  ('IN_TRANSIT', 4, '{DEPARTURE}', '{DEPARTURE}', '{DEPARTURE}', true),
  ('ARRIVED', 5, '{ARRIVAL}', '{ARRIVAL}', null, false),
  ('AT_CUSTOMS', 6, '{CUSTOMS_DECLARED}', null, null, false),
  ('CLEARED', 7, '{RELEASED}', null, null, false),
  ('DELIVERED', 8, '{DELIVERED,RECEIVED,ARRIVED_SITE}', '{DELIVERED,RECEIVED,ARRIVED_SITE}', '{ARRIVAL,DELIVERED,RECEIVED,ARRIVED_SITE}', false);

-- read and changed only through the functions below
alter table ops.shipment_status enable row level security;
revoke all on ops.shipment_status from public, anon, authenticated;
select audit.fn_attach('ops.shipment_status', '{updated_at}');

-- a name that was typed is kept in 12 languages, like every other
do $do$
declare d text := pg_get_functiondef('public.text_fields()'::regprocedure); a text := '(''cst.acid'', ''remark'', ''keep'', ''tenant_id'', null)';
begin
  if position(a in d) = 0 then raise exception 'public.text_fields is not the version this migration expects'; end if;
  execute replace(d, a, a || ',
    (''ops.shipment_status'', ''name'', ''keep'', null, null)');
end $do$;
create trigger trg_80_text_typed after insert or update of name or delete on ops.shipment_status for each row execute function public.trg_text_typed('', 'name:keep:');
create trigger trg_01_text_unchanged before update of name on ops.shipment_status for each row execute function public.trg_text_unchanged('name');

create function public.fn_shipment_statuses() returns jsonb
 language sql stable security definer set search_path to ''
as $function$
  select jsonb_agg(jsonb_build_object('code', s.code, 'name', s.name, 'color', s.color, 'import', s.import, 'export', s.export, 'local', s.local, 'planned', s.planned) order by s.position)
  from ops.shipment_status s
$function$;
comment on function public.fn_shipment_statuses() is 'The statuses of a shipment on My MAP in the order of the route: name and colour (null = the standard of the app) and the recorded dates that lead to each';

create function public.fn_shipment_events() returns jsonb
 language sql stable set search_path to ''
as $function$
  select coalesce(jsonb_agg(jsonb_build_object('code', e.evt_code, 'name', e.evt_name) order by e.evt_seq, e.evt_code), '[]') from md.evt e where e.active
$function$;
comment on function public.fn_shipment_events() is 'The event codes in use (md.evt), code and English name, in their usual order: what can lead to a status';

create function public.fn_shipment_statuses_save(p_list jsonb) returns jsonb
 language plpgsql security definer set search_path to ''
as $function$
declare
  v ops.shipment_status[];
begin
  if not coalesce(public.is_super_admin(), false) then
    raise exception 'Only the Portal Super Admin can change this' using errcode = '42501';
  end if;
  if jsonb_typeof(p_list) is distinct from 'array' then raise exception 'These are no statuses of a shipment'; end if;
  v := array(select row(btrim(a.code), 0, nullif(btrim(a.name), ''), nullif(upper(btrim(a.color)), ''), a.import, a.export, a.local, coalesce(a.planned, false) and a.code = 'IN_TRANSIT', now())::ops.shipment_status
    from jsonb_to_recordset(p_list) a (code text, name text, color text, import text[], export text[], local text[], planned boolean));
  -- all of them, each once, in the flows it belongs to: the places on the map depend on it
  if cardinality(v) <> 8 or exists (select 1 from ops.shipment_status s left join unnest(v) a on a.code = s.code
      where a.code is null or (a.import is null, a.export is null, a.local is null) is distinct from (s.import is null, s.export is null, s.local is null)) then
    raise exception 'These are no statuses of a shipment';
  end if;
  if exists (select 1 from unnest(v) a where length(a.name) > 40) then raise exception 'The name of a status has at most 40 characters'; end if;
  if exists (select 1 from unnest(v) a where a.color !~ '^#[0-9A-F]{6}$') then raise exception 'This is not a colour'; end if;
  if exists (select 1 from unnest(v) a, unnest(a.import || a.export || a.local) e where a.code = 'BOOKED' or not exists (select 1 from md.evt m where m.evt_code = e)) then
    raise exception 'This event cannot lead to a status';
  end if;
  if exists (select 1 from (select 'i' as flow, unnest(a.import) as e from unnest(v) a union all select 'e', unnest(a.export) from unnest(v) a
      union all select 'l', unnest(a.local) from unnest(v) a) x group by x.flow, x.e having count(*) > 1) then
    raise exception 'An event can lead to one status only';
  end if;
  if exists (select 1 from unnest(v) a where a.code = 'DELIVERED' and 0 in (cardinality(a.import), cardinality(a.export), cardinality(a.local))) then
    raise exception 'The last status needs at least one event';
  end if;
  update ops.shipment_status s set name = a.name, color = a.color, import = a.import, export = a.export, local = a.local, planned = a.planned, updated_at = now()
  from unnest(v) a
  where a.code = s.code and (s.name, s.color, s.import, s.export, s.local, s.planned) is distinct from (a.name, a.color, a.import, a.export, a.local, a.planned);
  return public.fn_shipment_statuses();
end $function$;
comment on function public.fn_shipment_statuses_save(jsonb) is 'Keeps the names, colours and dates of all statuses of a shipment for everyone (Portal Super Admin only)';

create or replace function pg_temp.change(p_fn regprocedure, variadic p_pairs text[]) returns void
language plpgsql as $function$
declare d text := pg_get_functiondef(p_fn); i int;
begin
  for i in 1 .. cardinality(p_pairs) by 2 loop
    if length(d) - length(replace(d, p_pairs[i], '')) <> length(p_pairs[i]) then raise exception '%: % was not found once', p_fn, p_pairs[i]; end if;
    d := replace(d, p_pairs[i], p_pairs[i + 1]);
  end loop;
  execute d;
end $function$;

-- each recorded date belongs to at most one status of its flow, so the join adds no rows
select pg_temp.change('ops.fn_map_shipments(uuid[], text[])',
  '  ), ms as (
    select x.shipment_id,', '  ), st as materialized (
    select f.flow, e.event, r.code from ops.shipment_status r
    cross join lateral (values (''IMPORT'', r.import), (''EXPORT'', r.export), (''LOCAL'', r.local)) f (flow, events) cross join lateral unnest(f.events) e (event)
  ), ms as (
    select x.shipment_id,',
  'max(x.actual_at) filter (where x.event_code = ''LOADED'') as loaded, max(x.actual_at) filter (where x.event_code = ''CUSTOMS_DECLARED'') as declared,
      max(x.actual_at) filter (where x.event_code = ''RELEASED'') as released,
      max(x.actual_at) filter (where x.event_code in (''DELIVERED'', ''RECEIVED'', ''ARRIVED_SITE'')) as delivered
    from ops.milestone x where x.shipment_id in (select s.id from s) group by x.shipment_id',
  'max(x.actual_at) filter (where st.code = ''LOADING'') as loading_at, max(x.actual_at) filter (where st.code = ''EXPORT_CUSTOMS'') as export_at,
      max(x.actual_at) filter (where st.code = ''IN_TRANSIT'') as transit_at, max(x.actual_at) filter (where st.code = ''ARRIVED'') as arrived_at,
      max(x.actual_at) filter (where st.code = ''AT_CUSTOMS'') as customs_at, max(x.actual_at) filter (where st.code = ''CLEARED'') as cleared_at,
      coalesce(max(x.actual_at) filter (where st.code = ''DELIVERED'' and x.event_code <> ''ARRIVAL''), max(x.actual_at) filter (where st.code = ''DELIVERED'')) as delivered_at,
      max(x.planned_at) filter (where x.event_code = ''DEPARTURE'' and st.code = ''IN_TRANSIT'' and (select r.planned from ops.shipment_status r where r.code = ''IN_TRANSIT'')) as leaves_at
    from ops.milestone x join s on s.id = x.shipment_id left join st on st.flow = s.direction and st.event = x.event_code group by x.shipment_id',
  'ms.loaded, ms.declared, ms.released, ms.delivered,', 'ms.loading_at, ms.export_at, ms.arrived_at, ms.customs_at, ms.cleared_at, ms.delivered_at,',
  'coalesce(ms.atd, case when ms.etd <= now() then ms.etd end) as gone', 'coalesce(ms.transit_at, case when ms.leaves_at <= now() then ms.leaves_at end) as gone',
  '      case when a.step_state = ''COMPLETED'' or a.delivered is not null or (a.direction = ''LOCAL'' and a.ata is not null) then ''DELIVERED''
        when a.ata is not null and a.direction = ''IMPORT'' and a.released is not null then ''CLEARED''
        when a.ata is not null and a.direction = ''IMPORT'' and a.declared is not null then ''AT_CUSTOMS''
        when a.ata is not null then ''ARRIVED''
        when a.gone is not null then ''IN_TRANSIT''
        when a.loaded is not null then ''LOADING''
        when a.direction = ''EXPORT'' and a.released is not null then ''LOADING''
        when a.direction = ''EXPORT'' and a.declared is not null then ''EXPORT_CUSTOMS''
', '      -- the furthest status that a recorded date leads to (ops.shipment_status); customs papers made before the arrival wait for it
      case when a.step_state = ''COMPLETED'' or a.delivered_at is not null then ''DELIVERED''
        when a.ata is not null and a.cleared_at is not null then ''CLEARED''
        when a.ata is not null and a.customs_at is not null then ''AT_CUSTOMS''
        when a.arrived_at is not null then ''ARRIVED''
        when a.gone is not null then ''IN_TRANSIT''
        when a.loading_at is not null then ''LOADING''
        when a.export_at is not null then ''EXPORT_CUSTOMS''
',
  'coalesce(b.delivered, b.completed_at, b.ata) when ''CLEARED'' then b.released when ''AT_CUSTOMS'' then b.declared
      when ''ARRIVED'' then b.ata when ''IN_TRANSIT'' then b.gone when ''LOADING'' then coalesce(b.loaded, b.released)
      when ''EXPORT_CUSTOMS'' then b.declared', 'coalesce(b.delivered_at, b.completed_at, b.ata) when ''CLEARED'' then b.cleared_at when ''AT_CUSTOMS'' then b.customs_at
      when ''ARRIVED'' then b.arrived_at when ''IN_TRANSIT'' then b.gone when ''LOADING'' then b.loading_at
      when ''EXPORT_CUSTOMS'' then b.export_at');
select pg_temp.change('public.fn_my_map(uuid, boolean, text[])', '''categories'', ops.fn_categories(),', '''categories'', ops.fn_categories(), ''statuses'', public.fn_shipment_statuses(),');

-- The dates of one shipment that lead to its status: the events of its flow, and always loading, customs and delivery. Departure and arrival are on the
-- card of its journey, with their planned dates.
create function public.fn_shipment_dates(p_shipment uuid) returns jsonb
 language sql stable set search_path to ''
as $function$
  select coalesce(jsonb_agg(jsonb_build_object('code', e.evt_code, 'name', e.evt_name, 'at', x.actual_at) order by e.evt_seq, e.evt_code), '[]')
  from public.shipments s join public.modules m on m.id = s.module_id
  cross join lateral (select case when m.scope::text = 'LOCAL' then 'local' when m.direction::text = 'INBOUND' then 'import' else 'export' end as flow) f
  join md.evt e on e.evt_code not in ('DEPARTURE', 'ARRIVAL') and (e.evt_code in ('LOADED', 'DELIVERED') or f.flow <> 'local' and e.evt_code in ('CUSTOMS_DECLARED', 'RELEASED')
    or exists (select 1 from jsonb_array_elements(public.fn_shipment_statuses()) r where r -> f.flow ? e.evt_code))
  left join ops.milestone x on x.shipment_id = s.id and x.event_code = e.evt_code
  where s.id = p_shipment and not s.is_request having count(*) > 0
$function$;
comment on function public.fn_shipment_dates(uuid) is 'The events of a shipment that lead to its status, with their actual date (ops.milestone); without departure and arrival. Null for a request';

create function public.fn_shipment_dates_save(p_shipment uuid, p_data jsonb) returns jsonb
 language plpgsql set search_path to ''
as $function$
declare
  ten uuid; v_import boolean; r record; d jsonb := '{}'; v_all jsonb;
begin
  select s.tenant_id, m.scope::text <> 'LOCAL' and m.direction::text = 'INBOUND' into ten, v_import
  from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment and not s.is_request;
  if ten is null then raise exception 'Shipment not found'; end if;
  -- what is not sent stays as it is
  for r in select k.key as code, nullif(k.value, '')::timestamptz as at, e.v from jsonb_each_text(p_data) k
    left join jsonb_array_elements(public.fn_shipment_dates(p_shipment)) e (v) on e.v ->> 'code' = k.key loop
    if r.v is null then raise exception 'This date does not belong to the shipment'; end if;
    if r.at > now() + interval '1 day' then raise exception 'An actual date cannot be in the future'; end if;
    if r.at is distinct from (r.v ->> 'at')::timestamptz then d := d || jsonb_build_object(r.code, r.at); end if;
  end loop;
  -- the order is checked for what changes, so an older mistake elsewhere does not stand in the way
  v_all := coalesce((select jsonb_object_agg(x.event_code, x.actual_at) from ops.milestone x where x.shipment_id = p_shipment), '{}') || d;
  if exists (select 1 from (values ('LOADED', 'DEPARTURE'), ('CUSTOMS_DECLARED', 'RELEASED'), ('DEPARTURE', 'DELIVERED'), ('ARRIVAL', 'DELIVERED'), ('RELEASED', 'DELIVERED'),
      ('DEPARTURE', 'RECEIVED'), ('ARRIVAL', 'RECEIVED'), ('DEPARTURE', 'ARRIVED_SITE'), ('ARRIVAL', 'ARRIVED_SITE')) p (before, after)
    where (d ? p.before or d ? p.after) and (v_import or p.before <> 'RELEASED') and (v_all ->> p.before)::timestamptz > (v_all ->> p.after)::timestamptz) then
    raise exception 'These dates are not in the right order';
  end if;
  insert into ops.milestone as x (shipment_id, tenant_id, event_code, actual_at, source) select p_shipment, ten, c.key, c.value::timestamptz, 'MANUAL' from jsonb_each_text(d) c
    on conflict (shipment_id, event_code) do update set actual_at = excluded.actual_at, source = excluded.source, updated_at = now();
  return public.fn_shipment_dates(p_shipment);
end $function$;
comment on function public.fn_shipment_dates_save(uuid, jsonb) is 'Corrects the actual dates of the events that lead to the status of a shipment ({"RELEASED": moment}); an empty one is taken away. The status on My MAP follows';

revoke all on function public.fn_shipment_statuses(), public.fn_shipment_events(), public.fn_shipment_statuses_save(jsonb), public.fn_shipment_dates(uuid), public.fn_shipment_dates_save(uuid, jsonb) from public, anon;
grant execute on function public.fn_shipment_statuses(), public.fn_shipment_events(), public.fn_shipment_statuses_save(jsonb), public.fn_shipment_dates(uuid), public.fn_shipment_dates_save(uuid, jsonb) to authenticated, service_role;

select public.fn_app_change_note('Settings', 'Settings (/settings), SHIPMENT STATUS SETTINGS: the Portal Super Admin sets for all organizations the name and colour of each shipment status on My MAP and which events lead to it. The event codes are a new list in Master Data, EVENT CODE, with names in 12 languages. The page of a shipment has a card DATES OF THE STATUS, where the dates of these events, such as loading, customs declaration, release and delivery, are corrected; the status on My MAP follows.');
