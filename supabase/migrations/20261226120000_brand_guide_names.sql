-- The brand guide of the owner (26 December 2026): the company is written ByKONSOL, the product MyLogistics, also between
-- capitals. Only words change. Names of repositories, files and addresses (ABOELEANIN/ByKonsol, ByKonsol_BackUp) stay.

create function pg_temp.brand(t text) returns text language sql immutable as $$
  select replace(regexp_replace(t, '(?<![/\w.@])(ByKonsol|BYKONSOL)(?!\w|\.\w)', 'ByKONSOL', 'g'), 'MYLOGISTICS', 'MyLogistics')
$$;

-- 1. What the database itself writes: refusals, and the instructions of the AI that writes and translates the documents
do $$
declare
  f regprocedure;
  was text;
begin
  foreach f in array array[
    'public.fn_signup_decide(uuid,text,text)',
    'public.fn_template_copy(uuid,text)',
    'public.fn_app_doc_translate_send(integer,integer)',
    'public.fn_app_doc_watch_send(integer)'
  ]::regprocedure[] loop
    was := pg_get_functiondef(f);
    if pg_temp.brand(was) = was then raise exception 'the old name is not in %', f; end if;
    execute pg_temp.brand(was);
  end loop;
end $$;

-- 2. The organization itself and its kind
update core.organizations
   set legal_name_en = pg_temp.brand(legal_name_en), legal_name_ar = pg_temp.brand(legal_name_ar)
 where legal_name_en = 'ByKonsol';
update core.org_role_type
   set label_en = pg_temp.brand(label_en), label_ar = pg_temp.brand(label_ar)
 where label_en like '%ByKonsol%';

-- 3. The saved sign-in page, and the colours of the website
update public.site_content
   set content = jsonb_set(content, '{footer}', '"ByKONSOL · LOGISTICS ORCHESTRATION"')
 where key = 'login' and content ->> 'footer' = 'MYLOGISTICS · LOGISTICS ORCHESTRATION';
update public.site_content
   set content = jsonb_set(content, '{theme}', '{"bg": "#04111A", "a1": "#129AF1", "a2": "#4754E8", "a3": "#8844F5"}')
 where key = 'landing' and content -> 'theme' = '{"bg": "#04101A", "a1": "#2DD4BF", "a2": "#0EA5E9", "a3": "#6366F1"}';

-- 4. Translations of the texts, found by their English text
update public.name_translations
   set en = pg_temp.brand(en), ar = pg_temp.brand(ar), tr = pg_temp.brand(tr), fr = pg_temp.brand(fr),
       es = pg_temp.brand(es), zh_cn = pg_temp.brand(zh_cn), de = pg_temp.brand(de), hi = pg_temp.brand(hi),
       pt = pg_temp.brand(pt), ja = pg_temp.brand(ja), ru = pg_temp.brand(ru), ko = pg_temp.brand(ko)
 where pg_temp.brand(en) <> en;

-- 5. The documents in the app. Their translations change with them, so nothing is translated again.
insert into public.app_doc_section_history (section_id, run_id, action, old_heading, old_body)
select id, '26122026-0000-4000-8000-000000000007', 'patch', heading, body
  from public.app_doc_sections
 where pg_temp.brand(concat(heading, body)) <> concat(heading, body);

create temp table brand_current on commit drop as
select t.section_id, t.lang
  from public.app_doc_section_i18n t
  join public.app_doc_sections s on s.id = t.section_id
 where t.src_md5 = md5(coalesce(s.heading, '') || coalesce(s.body, ''));

update public.app_doc_sections
   set heading = pg_temp.brand(heading), body = pg_temp.brand(body)
 where pg_temp.brand(concat(heading, body)) <> concat(heading, body);

update public.app_doc_section_i18n t
   set heading = pg_temp.brand(t.heading), body = pg_temp.brand(t.body),
       src_md5 = case when c.lang is null then t.src_md5 else md5(coalesce(s.heading, '') || coalesce(s.body, '')) end
  from public.app_doc_sections s, public.app_doc_section_i18n me
  left join brand_current c on c.section_id = me.section_id and c.lang = me.lang
 where s.id = t.section_id and me.section_id = t.section_id and me.lang = t.lang
   and (pg_temp.brand(concat(t.heading, t.body)) <> concat(t.heading, t.body)
        or (c.lang is not null and t.src_md5 <> md5(coalesce(s.heading, '') || coalesce(s.body, ''))));

drop function pg_temp.brand(text);
