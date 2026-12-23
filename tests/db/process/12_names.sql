-- Names of the Master Data lists in 12 languages: known ones are filled in, others wait for the job, what a person types stays.
set session_replication_role = replica;
insert into public.name_translations (en, kind, source, ar, tr, fr, es, zh_cn, de, hi, pt, ja, ru, ko)
values ('T known name', 'ui', 'ai', 'ar', 'tr', 'fr', 'es', 'zh', 'de', 'hi', 'pt', 'ja', 'ru', 'ko') on conflict do nothing;
reset session_replication_role;
create function t.answer(id bigint, status int, body jsonb) returns void language sql as $$
  insert into net._http_response (id, status_code, content) values (id, status, jsonb_build_object('content', jsonb_build_array(jsonb_build_object('type', 'text', 'text', 'Here: ' || body::text)))::text)
$$;
create function t.langs(i int, w text) returns jsonb language sql as $$
  select jsonb_object_agg(l, w || ' ' || l) || jsonb_build_object('i', i) from unnest(array['ar','tr','fr','es','zh','de','hi','pt','ja','ru','ko']) l
$$;
select organization_id as org from core.organizations where organization_id is not null limit 1 \gset
alter table md.mot disable trigger user;
alter table md.mot enable trigger trg_names;

insert into md.mot (tenant_id, row_key, mot_code, mot_name) values
  (:'org', 'T1', 'T1', 'T known name'), (:'org', 'T2', 'T2', 'T new name'),
  (:'org', 'T3', 'T3', 'T other name');
insert into md.mc4 (tenant_id, row_key, mc4_code, mc4_name) values (:'org', 'T1', 'T1', 'T secret name');
select t.ok('names', 'a known name is filled in', (select mot_name_ar = 'ar' and mot_name_zh = 'zh' and mot_name_ko = 'ko' from md.mot where row_key = 'T1'));
select t.ok('names', 'only the unknown names wait', (select array_agg(en order by en) from md.name_job where en like 'T %') = array['T new name', 'T other name', 'T secret name']);

update md.name_job set req_id = 990001, last_error = case en when 'T new name' then '1' when 'T secret name' then '2' else '3' end where en like 'T %';
select t.answer(990001, 200, jsonb_build_array(t.langs(1, 'new'), t.langs(2, 'secret'), jsonb_build_object('i', 3, 'ar', 'half')));
select t.ok('names', 'the job takes the complete answers', md.fn_names_collect() = 2);
select t.ok('names', 'they are in the list', (select mot_name_de = 'new de' and mot_name_ru = 'new ru' from md.mot where row_key = 'T2'));
select t.ok('names', 'a half answer is asked again', (select req_id is null and last_error = 'missing in the answer' from md.name_job where en = 'T other name'));
select t.ok('names', 'the app gets names of shared lists', (select de = 'new de' and zh_cn = 'new zh' from public.fn_name_translations_x() where en = 'T new name'));
select t.ok('names', 'an organization''s own names are translated', (select mc4_name_fr = 'secret fr' from md.mc4 where row_key = 'T1'));
select t.ok('names', 'but visitors do not see them', not exists (select 1 from public.name_translations where en = 'T secret name'));

update md.mot set mot_name_de = 'von Hand' where row_key = 'T2';
select t.ok('names', 'a corrected name reaches the app, the others stay', (select de = 'von Hand' and fr = 'new fr' from public.name_translations where en = 'T new name'));
update public.name_translations set fr = 'audité', edited_at = now() where en = 'T new name';
select t.ok('names', 'a correction on the audit page reaches the list', (select mot_name_fr = 'audité' and mot_name_de = 'von Hand' from md.mot where row_key = 'T2'));
update md.mot set mot_name = 'T third name' where row_key = 'T2';
select t.ok('names', 'another English name drops the old translations', (select num_nonnulls(mot_name_ar, mot_name_de, mot_name_ko) = 0 from md.mot where row_key = 'T2')
    and exists (select 1 from md.name_job where en = 'T third name'));
update md.mot set mot_name = 'T known name' where row_key = 'T2';
select t.ok('names', 'and takes the known ones', (select mot_name_de = 'de' from md.mot where row_key = 'T2'));
alter table md.mot enable trigger user;

-- the answer for a screen text may write a letter another way
insert into public.name_translations (en, kind, source, req_id, tries) values ('T Chișinău', 'ui', 'ai-pending', 990002, 1);
select t.answer(990002, 200, jsonb_build_object('T Chişinău', t.langs(1, 'c')));
select public.fn_name_translate_collect();
select t.ok('names', 'a text with another form of ș is recognized', (select ko = 'c ko' and last_error is null from public.name_translations where en = 'T Chișinău'));
select t.ok('names', 'every list shows its languages', not exists (
  select 1 from md.name_lists() n, unnest(array['AR', 'ZH', 'KO']) l
   where pg_get_viewdef('public.mdx_rows'::regclass) !~ format('''%s_%s'', %s\.', upper(n.pre), l, lower(n.code))));
