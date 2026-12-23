-- People type in their own language: the text stays in that language, the other 11 are translated, screens show the reader's language.
set client_min_messages = warning;
create function t.typing(who text, lang text) returns void language plpgsql as $$
begin perform t.as_person(who); perform set_config('request.headers', json_build_object('x-byk-lang', lang)::text, false); end $$;
-- the translation service answers every text that waits: "<text in English> <language>"
create function t.translated(p_src text, p_en text) returns int language plpgsql as $$
declare n int := (select coalesce(max(id), 0) + 995000 from net._http_response); r record; i int := 0; a jsonb := '[]';
begin
  for r in select distinct typed from public.record_texts where state = 'waiting' loop
    i := i + 1;
    update public.record_texts set state = 'asked', req_id = n, last_error = i::text where typed = r.typed and state = 'waiting';
    a := a || jsonb_build_array(t.langs(i, p_en) || jsonb_build_object('src', p_src, 'en', p_en));
  end loop;
  perform t.answer(n, 200, a);
  return public.fn_texts_collect();
end $$;
create function t.shown(p text, lang text) returns text language sql as $$ select v from public.fn_shown_texts(array[p], lang) $$;
delete from public.record_texts;
select org_uid::text as nile from core.organizations where organization_id = t.id('NILE') \gset

-- goods & services, typed in English and in Arabic
select t.typing('manager', 'en');
select goods_services.ensure_item_types(:'nile');
delete from public.record_texts;
select public.fn_item_save(t.id('NILE'), '{"item_code":"PEN1","description":"Pen"}', true);
select t.ok('language', 'English text waits as English', (select lang = 'en' and state = 'waiting' from public.record_texts where typed = 'Pen'));
select t.ok('language', 'one text is translated', t.translated('en', 'Pen') = 1);
select t.ok('language', 'the item has 12 languages', (select n ->> 'en' = 'Pen' and n ->> 'ar' = 'Pen ar' and n ->> 'zh-CN' = 'Pen zh' and n ->> 'ko' = 'Pen ko'
  from (select goods_services.names(organization_uid, item_code, name_i18n) n from goods_services.goods_services where organization_uid = :'nile' and item_code = 'PEN1') x));
select t.typing('manager', 'ar');
select public.fn_item_save(t.id('NILE'), '{"item_code":"PEN2","description":"قلم"}', true);
select t.ok('language', 'Arabic text waits as Arabic', (select lang = 'ar' from public.record_texts where typed = 'قلم'));
select t.translated('ar', 'Pencil');
select t.ok('language', 'Arabic stays exactly as typed, English is the description', (select description = 'Pencil' and n ->> 'ar' = 'قلم' and n ->> 'de' = 'Pencil de'
  from (select description, goods_services.names(organization_uid, item_code, name_i18n) n from goods_services.goods_services where organization_uid = :'nile' and item_code = 'PEN2') x));
select public.fn_item_save(t.id('NILE'), '{"item_code":"PEN2","description":"قلم","barcode":"X1"}');
select t.ok('language', 'saved unchanged from an Arabic screen: nothing is asked again', (select description = 'Pencil' and barcode = 'X1' and name_i18n ? 'en' from goods_services.goods_services where organization_uid = :'nile' and item_code = 'PEN2')
  and not exists (select 1 from public.record_texts where state = 'waiting'));
select public.fn_item_save(t.id('NILE'), '{"item_code":"PEN2","description":"قلم أزرق","description_ar":"قلم"}');
select t.ok('language', 'a new text drops the old names', (select not coalesce(name_i18n ? 'en', false) from goods_services.goods_services where organization_uid = :'nile' and item_code = 'PEN2'));
select t.translated('ar', 'Blue pen');
select t.ok('language', 'and gets new ones', (select description = 'Blue pen' and name_i18n ->> 'ar' = 'قلم أزرق' from goods_services.goods_services where organization_uid = :'nile' and item_code = 'PEN2'));

select public.fn_item_save(t.id('NILE'), '{"item_code":"PEN3","description":"مسطرة"}', true);
select t.translated('en', 'Ruler');
select t.ok('language', 'the letters win over the language the service reports', (select description = 'Ruler' and name_i18n ->> 'ar' = 'مسطرة' from goods_services.goods_services where organization_uid = :'nile' and item_code = 'PEN3'));

-- a category in French
select t.typing('manager', 'fr');
select public.fn_itemx_category_save(t.id('NILE'), '{"code":"STY","name":"Stylos"}', true);
select t.translated('fr', 'Pens');
select t.ok('language', 'a category typed in French', (select name_en = 'Pens' and name_ar = 'Pens ar' from goods_services.goods_services_category where organization_uid = :'nile' and category_code = 'STY'));
select t.ok('language', 'a French reader sees the typed word', t.shown('Pens', 'fr') = 'Stylos' and t.shown('PENS', 'zh-CN') = 'Pens zh' and t.shown('Pens', 'en') is null);
select public.fn_itemx_category_save(t.id('NILE'), '{"code":"STY","name":"Stylos","name_ar":"Pens ar","sort":"5"}');
select t.ok('language', 'saved unchanged from a French screen', (select name_en = 'Pens' and sort_order = 5 from goods_services.goods_services_category where category_code = 'STY') and not exists (select 1 from public.record_texts where state = 'waiting'));

select set_config('byk.text_job', 'on', false);
insert into goods_services.goods_services_category (organization_uid, category_code, name_en, name_ar) values (:'nile', 'OLD', 'Old name', 'اسم قديم');
delete from public.record_texts where typed = 'Old name';
select set_config('byk.text_job', '', false), t.typing('manager', 'ar');
select public.fn_itemx_category_save(t.id('NILE'), '{"code":"OLD","name":"اسم قديم","name_ar":"اسم قديم"}');
select t.ok('language', 'an older name saved unchanged from an Arabic screen', (select name_en = 'Old name' and name_ar = 'اسم قديم' from goods_services.goods_services_category where category_code = 'OLD') and not exists (select 1 from public.record_texts where state = 'waiting'));

-- a process step keeps the typed text; the person's profile gives the language when the app does not
insert into public.languages (code, name) values ('es', 'Spanish') on conflict do nothing;
select t.as_person('manager'), set_config('request.headers', '', false);
update public.users set language = 'es' where id = t.id('manager');
insert into public.departments (organization_id, name) values (t.id('NILE'), 'Compras del norte');
select t.ok('language', 'the language of the profile', (select lang = 'es' from public.record_texts where typed = 'Compras del norte'));
select t.translated('es', 'Northern purchasing');
select t.ok('language', 'a department keeps the typed name', exists (select 1 from public.departments where name = 'Compras del norte'));
select t.ok('language', 'others read it in their language', t.shown('Compras del norte', 'en') = 'Northern purchasing' and t.shown('Compras del norte', 'ja') = 'Northern purchasing ja' and t.shown('Compras del norte', 'es') is null);
select t.ok('language', 'the name is not shared with every organization', not exists (select 1 from public.name_translations where en = 'Compras del norte'));
update public.users set language = null where id = t.id('manager');

-- the same text again needs no question; deleting frees it
select t.typing('manager', 'es');
delete from public.departments where name = 'Compras del norte';
insert into public.departments (organization_id, name) values (t.id('OTHER'), 'Compras del norte');
select t.ok('language', 'the same text is not translated twice', (select state = 'done' and en = 'Northern purchasing' from public.record_texts where typed = 'Compras del norte' and gone_at is null));

-- Master Data: an Arabic name in the English column moves to the Arabic column
alter table md.mot disable trigger zz_audit;
insert into md.mot (tenant_id, row_key, mot_code, mot_name) values (t.id('NILE'), 'T9', 'T9', 'شاحنة مبردة');
select t.ok('language', 'it does not go to the job for English names', not exists (select 1 from md.name_job where en = 'شاحنة مبردة'));
select t.translated('ar', 'Reefer truck');
select t.ok('language', 'the list has all 12', (select mot_name = 'Reefer truck' and mot_name_ar = 'شاحنة مبردة' and mot_name_ko = 'Reefer truck ko' from md.mot where row_key = 'T9'));

-- letters decide, codes are left alone, a visitor gets nothing, a wrong answer is asked again
select t.ok('language', 'letters decide before the screen language', public.fn_text_script_lang('Кабель 5 mm', 'en') = 'ru' and public.fn_text_script_lang('箱', 'ja') = 'ja' and public.fn_text_script_lang('Box', 'ar') is null);
select t.ok('language', 'codes and numbers are not translated', not public.fn_text_wanted('AB-1200') and not public.fn_text_wanted('12.5') and not public.fn_text_wanted(null) and public.fn_text_wanted('قلم'));
update goods_services.goods_services_category set name_en = 'Bolts' where category_code = 'STY';
update public.record_texts set state = 'asked', req_id = 996000, last_error = '1' where typed = 'Bolts';
select t.answer(996000, 200, '[{"i":1,"src":"en","ar":"half"}]'), public.fn_texts_collect();
select t.ok('language', 'half an answer is asked again', (select state = 'waiting' and last_error = 'missing in the answer' from public.record_texts where typed = 'Bolts'));
update public.record_texts set updated_at = now() - interval '1 hour' where state = 'waiting';
select t.ok('language', 'without a key nothing is sent', public.fn_texts_send() = 0);
select vault.create_secret('made-up', 'anthropic_api_key');
select public.fn_texts_send();
select t.ok('language', 'the question holds the text and its language', (select convert_from(body, 'UTF8') like '%Bolts%' from net.http_request_queue order by id desc limit 1)
  and (select state = 'asked' from public.record_texts where typed = 'Bolts'));
delete from vault.secrets where name = 'anthropic_api_key';
select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false), set_config('request.headers', '', false), set_config('byk.ctx', '', false);
select t.ok('language', 'a visitor gets nothing', t.shown('Pens', 'fr') is null);
select t.ok('language', 'every field of the register has its trigger', not exists (
  select 1 from public.text_fields() f where not exists (select 1 from pg_trigger g where g.tgrelid = f.tbl::regclass and g.tgname = 'trg_80_text_typed'
     and encode(g.tgargs, 'escape') like '%' || f.fld || ':' || f.mode || ':%')), (select string_agg(f.tbl || '.' || f.fld, ', ') from public.text_fields() f where to_regclass(f.tbl) is null));
alter table md.mot enable trigger zz_audit;
