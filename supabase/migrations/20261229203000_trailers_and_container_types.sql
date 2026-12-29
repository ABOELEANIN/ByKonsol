-- Two trailers at home and seven more container types (owner, 29 December 2026; docs/adr/0064). DOM has TRO, an open trailer, and TRC, a closed one, in place of T45:
-- the 45 ft trailer was always drawn closed, so everything that says T45 says TRC from now on, and nothing is deleted with it. FCL has 20OT, 40OT, 20RF, 20FR and 20TK
-- beside 40RF and 40FR; CNS is a full container too and has the same list.
set local lock_timeout = '3s';

-- ---------- the equipment of the modes ----------
insert into ops.freight_type (mot_code, code, place, basis, usual)
  select 'DOM', x.code, x.place, 'TRUCK', false from (values ('TRO', 4), ('TRC', 5)) x (code, place)
  union all select m, x.code, x.place, 'CONTAINER', false from unnest(array['FCL', 'CNS']) m, (values ('20OT', 4), ('40OT', 5), ('20RF', 6), ('20FR', 8), ('20TK', 10)) x (code, place);
update ops.freight_type set place = case code when '40RF' then 7 else 9 end where mot_code in ('FCL', 'CNS') and code in ('40RF', '40FR');

update ops.tender_type set code = 'TRC' where code = 'T45';
update public.quotations set freight_code = 'TRC' where freight_code = 'T45';
update ops.contract_price set freight_code = 'TRC' where freight_code = 'T45';
update ops.load_equipment set code = 'TRC' where code = 'T45';
delete from ops.freight_type where code = 'T45';
comment on column ops.contract_price.freight_code is 'The truck (TMN, TRC) or the step of weight or volume (<10KGM) this price is for, as in ops.freight_type';

alter table public.shipments drop constraint shipments_truck_code_check;
alter table public.shipments add constraint shipments_truck_code_check check (truck_code in ('TMN', 'DBB', 'JMB', 'TRO', 'TRC')) not valid;
update public.shipments set truck_code = 'TRC' where truck_code = 'T45';

-- ---------- the functions that name them ----------
do $do$
declare r record; v text; n int;
begin
  for r in select * from (values
    -- another system may still say T45: it is the closed trailer
    ('ops.trg_leg_load()', 1, 'v_said text := upper(trim(new.mode));', 'v_said text := case upper(trim(new.mode)) when ''T45'' then ''TRC'' else upper(trim(new.mode)) end;'),
    ('ops.trg_leg_load()', 2, '''JMB'', ''T45''', '''JMB'', ''TRO'', ''TRC'''),
    ('ops.trg_shipment_reference()', 1, 'new.mot_code := nullif(upper(trim(new.mot_code)), '''');', 'new.mot_code := nullif(upper(trim(new.mot_code)), '''');
  if new.mot_code = ''T45'' then new.mot_code := ''TRC''; end if;'),
    ('ops.trg_shipment_reference()', 1, '''JMB'', ''T45''', '''JMB'', ''TRO'', ''TRC'''),
    -- a price of a contract for each container counts for every type of the list
    ('ops.fn_request_offers(uuid)', 1, '(values (''20GP''), (''40GP''), (''40HC''), (''40FR''), (''40RF'')) z (code)', '(select f.code from ops.freight_type f where f.mot_code = ''FCL'') z')
  ) x (fn, times, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    n := (length(v) - length(replace(v, r.was, ''))) / length(r.was);
    if n <> r.times then raise exception '%: % was found % times', r.fn, r.was, n; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

-- what the size code of ISO 6346 says, such as 22G1, 45R1 or 22T6, as a type of the list
create or replace function ops.fn_size_said(p_size text) returns text language sql immutable set search_path to '' as $$
  select case when p_size in ('20GP', '40GP', '40HC', '20OT', '40OT', '20RF', '40RF', '20FR', '40FR', '20TK', '45HC') then p_size
    when p_size ~ '^2.P' then '20FR' when p_size ~ '^2.[RH]' then '20RF' when p_size ~ '^2.U' then '20OT' when p_size ~ '^2.[TK]' then '20TK' when p_size ~ '^2.' then '20GP'
    when p_size ~ '^4.P' then '40FR' when p_size ~ '^4.[RH]' then '40RF' when p_size ~ '^4.U' then '40OT' when p_size ~ '^45' then '40HC' when p_size ~ '^4.' then '40GP' when p_size ~ '^L' then '45HC' end
$$;

-- ---------- Master Data ----------
set constraints all deferred;
insert into public.name_translations (en, kind, source, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko) values
  ('One price per closed trailer.', 'ui', 'units', 'سعر واحد لكل تريلا مغلقة.', 'Kapalı tır başına tek fiyat.', 'Un prix par semi-remorque fermée.', 'Un precio por tráiler cerrado.', '每辆封闭式挂车一个价格。',
    'Ein Preis pro geschlossenem Sattelzug.', 'प्रति बंद ट्रेलर एक मूल्य।', 'Um preço por carreta fechada.', '箱型トレーラーごとに1つの価格。', 'Одна цена за закрытый прицеп.', '밀폐형 트레일러당 하나의 가격.'),
  ('One price per open trailer.', 'ui', 'units', 'سعر واحد لكل تريلا مفتوحة.', 'Açık tır başına tek fiyat.', 'Un prix par semi-remorque ouverte.', 'Un precio por tráiler abierto.', '每辆敞开式挂车一个价格。',
    'Ein Preis pro offenem Sattelzug.', 'प्रति खुले ट्रेलर एक मूल्य।', 'Um preço por carreta aberta.', 'オープントレーラーごとに1つの価格。', 'Одна цена за открытый прицеп.', '개방형 트레일러당 하나의 가격.')
on conflict do nothing;
update md.uom set row_key = 'TRC', uom_code = 'TRC', updated_at = now(), uom_name = 'Per closed trailer', description = 'One price per closed trailer.', uom_name_ar = 'لكل تريلا مغلقة', uom_name_de = 'Pro geschlossenem Sattelzug',
  uom_name_es = 'Por tráiler cerrado', uom_name_fr = 'Par semi-remorque fermée', uom_name_hi = 'प्रति बंद ट्रेलर', uom_name_ja = '箱型トレーラーごと', uom_name_ko = '밀폐형 트레일러당', uom_name_pt = 'Por carreta fechada',
  uom_name_ru = 'За закрытый прицеп', uom_name_tr = 'Kapalı tır başına', uom_name_zh = '每辆封闭式挂车' where uom_code = 'T45';
insert into md.uom select (jsonb_populate_record(u, jsonb_build_object('row_key', 'TRO', 'uom_code', 'TRO', 'updated_at', now(), 'uom_name', 'Per open trailer', 'description', 'One price per open trailer.',
    'uom_name_ar', 'لكل تريلا مفتوحة', 'uom_name_de', 'Pro offenem Sattelzug', 'uom_name_es', 'Por tráiler abierto', 'uom_name_fr', 'Par semi-remorque ouverte', 'uom_name_hi', 'प्रति खुला ट्रेलर', 'uom_name_ja', 'オープントレーラーごと',
    'uom_name_ko', '개방형 트레일러당', 'uom_name_pt', 'Por carreta aberta', 'uom_name_ru', 'За открытый прицеп', 'uom_name_tr', 'Açık tır başına', 'uom_name_zh', '每辆敞开式挂车'))).*
  from md.uom u where u.uom_code = 'TRC' on conflict do nothing;
update md.mot set default_equ = 'TRC', updated_at = now() where default_equ = 'T45';
update md.mot set row_key = regexp_replace(row_key, 'T45$', 'TRC'), mot_code = regexp_replace(mot_code, 'T45$', 'TRC'), equ_code = 'TRC', updated_at = now(), mot_name = 'Trailer, closed', mot_name_ar = 'تريلا مغلقة',
  mot_name_de = 'Sattelzug, geschlossen', mot_name_es = 'Tráiler, cerrado', mot_name_fr = 'Semi-remorque, fermée', mot_name_hi = 'ट्रेलर, बंद', mot_name_ja = 'トレーラー、箱型', mot_name_ko = '트레일러, 밀폐형', mot_name_pt = 'Carreta, fechada',
  mot_name_ru = 'Прицеп, закрытый', mot_name_tr = 'Tır, kapalı', mot_name_zh = '挂车，封闭式' where equ_code = 'T45';
-- an open trailer has the same bed, and no height or volume to fill
insert into md.mot select (jsonb_populate_record(m, jsonb_build_object('row_key', 'DOM-TRO', 'mot_code', 'DOM-TRO', 'equ_code', 'TRO', 'applies_to_mot', 'DOM', 'updated_at', now(), 'height_cm', null, 'volume_cbm', null, 'mot_name', 'Trailer, open',
    'mot_name_ar', 'تريلا مفتوحة', 'mot_name_de', 'Sattelzug, offen', 'mot_name_es', 'Tráiler, abierto', 'mot_name_fr', 'Semi-remorque, ouverte', 'mot_name_hi', 'ट्रेलर, खुला', 'mot_name_ja', 'トレーラー、オープン', 'mot_name_ko', '트레일러, 개방형',
    'mot_name_pt', 'Carreta, aberta', 'mot_name_ru', 'Прицеп, открытый', 'mot_name_tr', 'Tır, açık', 'mot_name_zh', '挂车，敞开式'))).*
  from md.mot m where m.row_key = 'DOM-TRC' on conflict do nothing;
set constraints all immediate;
alter table public.shipments validate constraint shipments_truck_code_check;

select public.fn_app_change_note('Shipments', 'DOM has the trailers TRO (open) and TRC (closed) in place of T45. Shipments, tenders, quotes and prices that said T45 say TRC now. FCL and CNS have five more container types: 20OT, 40OT, 20RF, 20FR and 20TK, beside 20GP, 40GP, 40HC, 40RF and 40FR. Master Data has the same trailers in the modes of transport and the units.');
