-- In-app documentation: a translation that came back in another language is refused and asked again (2 Jan 2027).
-- Found: 103 of 6,600 translations were in a wrong language or held a remark of the AI, 64 of them in Hindi.
-- fn_app_doc_translation_fits looks at the letters, the small words, the tags and the length. A text that fails five times stays in English.
-- Also: a changed section gets five new tries (the old ones counted against it), and long sections get room for the whole reply.
-- Undo: the two functions as they are in 20261223190100 and 20261223190200; drop function public.fn_app_doc_translation_fits.
set local lock_timeout = '3s';

create or replace function public.fn_app_doc_translation_fits(p_lang text, p_heading text, p_body text, p_src_heading text, p_src_body text)
returns boolean language plpgsql immutable set search_path to 'public' as $function$
declare
  tr text := lower(regexp_replace(regexp_replace(coalesce(p_body, ''), '<style.*?</style>|<[^>]*>', ' ', 'g'), '&[a-z#0-9]+;', ' ', 'g'));
  src text := lower(regexp_replace(regexp_replace(coalesce(p_src_body, ''), '<style.*?</style>|<[^>]*>', ' ', 'g'), '&[a-z#0-9]+;', ' ', 'g'));
  tags_src int := regexp_count(coalesce(p_src_body, ''), '<[a-z/]', 1, 'i');
  tags_tr int := regexp_count(coalesce(p_body, ''), '<[a-z/]', 1, 'i');
  -- the letters of each script; "other" holds the ones none of our languages uses
  scripts constant jsonb := '{"ar":"[\u0600-\u06ff]","hi":"[\u0900-\u097f]","ru":"[\u0400-\u04ff]","ko":"[\uac00-\ud7af]","kana":"[\u3040-\u30ff]","han":"[\u4e00-\u9fff]","other":"[\u0980-\u0fff\u10a0-\u10ff\u0590-\u05ff\u0370-\u03ff]"}';
  -- small words that stand in nearly every sentence of a language
  words constant jsonb := '{"en":"the|and|of|is|are|with|this|that|you|it","de":"der|die|das|und|ist|nicht|eine|mit|für|werden","fr":"les|des|une|est|dans|pour|avec|sur|du|et","es":"los|las|una|del|con|el|y|en|su|al","pt":"os|uma|do|da|com|não|em|ao|dos|no|na|um","tr":"ve|bir|için|ile|bu|olarak|veya|her|olan|sonra"}';
  own text[]; k text; native int := 0; head int := 0; strange int := 0; mine int := 0; rival int := 0; n int; h int; big int := length(src);
begin
  if length(btrim(src)) = 0 then return true; end if;
  if coalesce(p_heading, '') like '%<<<%' or p_body like '%<<<%' then return false; end if;
  if abs(tags_tr - tags_src) > greatest(2, tags_src * 0.15) then return false; end if;
  if length(tr) < length(src) * 0.3 then return false; end if;
  own := case p_lang when 'zh-CN' then array['han'] when 'ja' then array['kana','han'] else array[p_lang] end;
  for k in select jsonb_object_keys(scripts) loop
    n := regexp_count(tr, scripts ->> k);
    h := regexp_count(coalesce(p_heading, ''), scripts ->> k);
    if k = any(own) then native := native + n; head := head + h;
    elsif h > regexp_count(coalesce(p_src_heading, ''), scripts ->> k) and not (p_lang = 'ko' and k = 'han') then return false;
    else strange := strange + greatest(n - regexp_count(src, scripts ->> k), 0); end if;
  end loop;
  if p_lang = 'ru' then strange := strange + regexp_count(tr, '[іїєґ]'); end if;
  if p_lang = 'ja' and regexp_count(tr, scripts ->> 'kana') = 0 then return false; end if;
  if strange > greatest(10, length(tr) * 0.02) then return false; end if;
  for k in select jsonb_object_keys(words) loop
    n := regexp_count(tr, '\m(' || (words ->> k) || ')\M');
    if k = p_lang then mine := n; else rival := greatest(rival, n); end if;
  end loop;
  if words ? p_lang then
    return mine > rival or (big < 200 and mine = rival);
  end if;
  if head = 0 and nullif(btrim(p_heading), '') is not null and btrim(p_heading) <> btrim(coalesce(p_src_heading, '')) then return false; end if;
  return big < 40 or (native >= big * 0.03 and native >= rival * 6);
end $function$;
revoke all on function public.fn_app_doc_translation_fits(text, text, text, text, text) from public, anon, authenticated;
comment on function public.fn_app_doc_translation_fits(text, text, text, text, text) is 'Whether a translated documentation section is really in the language asked for, whole and without remarks.';

CREATE OR REPLACE FUNCTION public.fn_app_doc_translate_collect()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r record; t text; h text; b text; n int := 0; sh text; sb text;
begin
  for r in select j.section_id, j.lang, j.src_md5, j.req_id, x.status_code, x.content, x.error_msg
             from public.app_doc_i18n_job j join net._http_response x on x.id = j.req_id loop
    begin
      if r.status_code = 200 and coalesce((r.content::jsonb) ->> 'stop_reason', '') <> 'max_tokens' then
        select e ->> 'text' into t from jsonb_array_elements((r.content::jsonb) -> 'content') e where e ->> 'type' = 'text' limit 1;
        h := btrim(substring(t from '<<<HEADING>>>\s*(.*?)\s*<<<BODY>>>'));
        b := btrim(substring(t from '<<<BODY>>>\s*(.*)$'));
        if b is null or b = '' then raise exception 'reply without body'; end if;
        select heading, body into sh, sb from public.app_doc_sections where id = r.section_id;
        if md5(coalesce(sh, '') || coalesce(sb, '')) = r.src_md5
           and not public.fn_app_doc_translation_fits(r.lang, h, b, sh, sb) then raise exception 'reply not in the right language'; end if;
        insert into public.app_doc_section_i18n (section_id, lang, heading, body, src_md5, updated_at)
        values (r.section_id, r.lang, nullif(h, ''), b, r.src_md5, now())
        on conflict (section_id, lang) do update set heading = excluded.heading, body = excluded.body,
          src_md5 = excluded.src_md5, updated_at = now();
        delete from public.app_doc_i18n_job where section_id = r.section_id and lang = r.lang;
        n := n + 1;
      else
        update public.app_doc_i18n_job set req_id = null, updated_at = now(),
               tries = case when r.status_code in (429, 529) then greatest(tries - 1, 0) else tries end,
               last_error = coalesce(r.error_msg, left(r.content, 300))
         where section_id = r.section_id and lang = r.lang;
      end if;
    exception when others then
      update public.app_doc_i18n_job set req_id = null, last_error = sqlerrm, updated_at = now()
       where section_id = r.section_id and lang = r.lang;
    end;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_app_doc_translate_send(p_count integer DEFAULT 15, p_inflight integer DEFAULT 15)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k text; r record; rid bigint; sys text; n int := 0; open_n int;
  names jsonb := '{"ar":"Arabic","tr":"Turkish","fr":"French","es":"Spanish","zh-CN":"Simplified Chinese","de":"German","hi":"Hindi","pt":"Brazilian Portuguese","ja":"Japanese","ru":"Russian","ko":"Korean"}';
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'anthropic_api_key';
  if k is null then return 0; end if;
  if exists (select 1 from public.app_doc_watch_job where status in ('queued','sent')) then return 0; end if;
  update public.app_doc_i18n_job j set req_id = null, last_error = 'no response', updated_at = now()
   where req_id is not null and updated_at < now() - interval '15 minutes'
     and not exists (select 1 from net._http_response x where x.id = j.req_id);
  select count(*) into open_n from public.app_doc_i18n_job where req_id is not null;
  for r in
    select s.id, l.lang, coalesce(s.heading,'') heading, coalesce(s.body,'') body,
           md5(coalesce(s.heading,'') || coalesce(s.body,'')) m
      from public.app_doc_sections s join public.app_docs d on d.id = s.doc_id
      cross join unnest(array['ar','tr','fr','es','zh-CN','de','hi','pt','ja','ru','ko']) l(lang)
     where d.kind in ('text','slides')
       and not exists (select 1 from public.app_doc_section_i18n t where t.section_id = s.id and t.lang = l.lang
                         and t.src_md5 = md5(coalesce(s.heading,'') || coalesce(s.body,'')))
       and not exists (select 1 from public.app_doc_i18n_job j where j.section_id = s.id and j.lang = l.lang
                         and (j.req_id is not null or (j.tries >= 5
                           and j.src_md5 = md5(coalesce(s.heading,'') || coalesce(s.body,'')))))
     order by exists (select 1 from public.app_doc_section_i18n t where t.section_id = s.id and t.lang = l.lang),
              d.created_at desc, d.group_no, d.sort_order, s.sort_order, l.lang
     limit greatest(least(p_count, p_inflight - open_n), 0)
  loop
    sys := 'You translate one section of the MyLogistics user documentation (MyLogistics is a logistics orchestration web platform made by the company ByKONSOL) from English into '
        || (names ->> r.lang) || '. The user message has two parts: the line after <<<HEADING>>> is the section heading, everything after <<<BODY>>> is the section body in HTML. '
        || 'Translate only the text people read. Keep every HTML tag, attribute, class, style, CSS, script, URL, link target and entity exactly as it is. '
        || 'Keep these unchanged: the product name MyLogistics, the company name ByKONSOL, other company and product names, abbreviations and codes (LD, LM, PO, SO, BOM, HS, ISO, UN/LOCODE, Incoterms such as FOB or CIF, 2PL/3PL/4PL, API, SQL, table and column names written like schema.table), numbers, amounts, dates and email addresses. '
        || 'Use a clear, professional business tone. Do not add or drop content and do not add notes. '
        || 'The heading and every sentence of the body must be in ' || (names ->> r.lang) || ', in no other language; write only the final translation, never a remark or a correction. '
        || 'Reply in exactly this form and nothing else:' || chr(10) || '<<<HEADING>>>' || chr(10) || '(heading in ' || (names ->> r.lang) || ')' || chr(10) || '<<<BODY>>>' || chr(10) || '(HTML body in ' || (names ->> r.lang) || ')';
    select net.http_post(url := 'https://api.anthropic.com/v1/messages',
      headers := jsonb_build_object('x-api-key', k, 'anthropic-version', '2023-06-01', 'content-type', 'application/json'),
      body := jsonb_build_object('model', 'claude-haiku-5-5', 'max_tokens', 32000, 'system', sys,
        'messages', jsonb_build_array(jsonb_build_object('role', 'user',
          'content', '<<<HEADING>>>' || chr(10) || r.heading || chr(10) || '<<<BODY>>>' || chr(10) || r.body))),
      timeout_milliseconds := 290000) into rid;
    insert into public.app_doc_i18n_job (section_id, lang, src_md5, req_id, tries, updated_at)
    values (r.id, r.lang, r.m, rid, 1, now())
    on conflict (section_id, lang) do update set src_md5 = excluded.src_md5, req_id = excluded.req_id,
      
      tries = case when public.app_doc_i18n_job.src_md5 = excluded.src_md5 then public.app_doc_i18n_job.tries + 1 else 1 end, updated_at = now();
    n := n + 1;
  end loop;
  return n;
end $function$;

-- The wrong ones go; the job translates them again within minutes, and English is shown until then
delete from public.app_doc_section_i18n t using public.app_doc_sections s
 where s.id = t.section_id and t.src_md5 = md5(coalesce(s.heading, '') || coalesce(s.body, ''))
   and not public.fn_app_doc_translation_fits(t.lang, t.heading, t.body, s.heading, s.body);
delete from public.app_doc_i18n_job where req_id is null;

do $$ begin perform public.fn_app_change_note('Documentation', 'A translation of a documentation section that comes back in a wrong language is refused and asked again; until then the section is shown in English.'); end $$;
