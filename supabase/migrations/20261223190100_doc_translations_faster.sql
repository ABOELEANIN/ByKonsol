-- In-app documentation: the translation job works faster (owner, 23 Dec 2026).
-- Before: 15 sections every 5 minutes. Now: up to 150 sections every minute. The AI key allows 4,000 requests and 400,000 output
-- tokens a minute; a section needs about 1,700, so about a third of the key stays free for the rest of the app.
-- Order: sections without any translation first, then the newest documents. A "too many requests" answer is not counted as a try.
-- Undo: the two functions as they are in supabase/schema/baseline.sql, and the schedule '*/5 * * * *' with (15, 15).
set local lock_timeout = '3s';

create or replace function public.fn_app_doc_translate_collect() RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $_$
declare r record; t text; h text; b text; n int := 0;
begin
  for r in select j.section_id, j.lang, j.src_md5, j.req_id, x.status_code, x.content, x.error_msg
             from public.app_doc_i18n_job j join net._http_response x on x.id = j.req_id loop
    begin
      if r.status_code = 200 and coalesce((r.content::jsonb) ->> 'stop_reason', '') <> 'max_tokens' then
        select e ->> 'text' into t from jsonb_array_elements((r.content::jsonb) -> 'content') e where e ->> 'type' = 'text' limit 1;
        h := btrim(substring(t from '<<<HEADING>>>\s*(.*?)\s*<<<BODY>>>'));
        b := btrim(substring(t from '<<<BODY>>>\s*(.*)$'));
        if b is null or b = '' then raise exception 'reply without body'; end if;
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
end $_$;

create or replace function public.fn_app_doc_translate_send(p_count integer DEFAULT 15, p_inflight integer DEFAULT 15) RETURNS integer
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
                         and (j.req_id is not null or j.tries >= 5))
     order by exists (select 1 from public.app_doc_section_i18n t where t.section_id = s.id and t.lang = l.lang),
              d.created_at desc, d.group_no, d.sort_order, s.sort_order, l.lang
     limit greatest(least(p_count, p_inflight - open_n), 0)
  loop
    sys := 'You translate one section of the ByKonsol user documentation (ByKonsol is a logistics orchestration web platform) from English into '
        || (names ->> r.lang) || '. The user message has two parts: the line after <<<HEADING>>> is the section heading, everything after <<<BODY>>> is the section body in HTML. '
        || 'Translate only the text people read. Keep every HTML tag, attribute, class, style, CSS, script, URL, link target and entity exactly as it is. '
        || 'Keep these unchanged: the product name ByKonsol, other company and product names, abbreviations and codes (LD, LM, PO, SO, BOM, HS, ISO, UN/LOCODE, Incoterms such as FOB or CIF, 2PL/3PL/4PL, API, SQL, table and column names written like schema.table), numbers, amounts, dates and email addresses. '
        || 'Use a clear, professional business tone. Do not add or drop content and do not add notes. '
        || 'Reply in exactly this form and nothing else:' || chr(10) || '<<<HEADING>>>' || chr(10) || '(translated heading)' || chr(10) || '<<<BODY>>>' || chr(10) || '(translated HTML body)';
    select net.http_post(url := 'https://api.anthropic.com/v1/messages',
      headers := jsonb_build_object('x-api-key', k, 'anthropic-version', '2023-06-01', 'content-type', 'application/json'),
      body := jsonb_build_object('model', 'claude-haiku-5-5', 'max_tokens', 16000, 'system', sys,
        'messages', jsonb_build_array(jsonb_build_object('role', 'user',
          'content', '<<<HEADING>>>' || chr(10) || r.heading || chr(10) || '<<<BODY>>>' || chr(10) || r.body))),
      timeout_milliseconds := 170000) into rid;
    insert into public.app_doc_i18n_job (section_id, lang, src_md5, req_id, tries, updated_at)
    values (r.id, r.lang, r.m, rid, 1, now())
    on conflict (section_id, lang) do update set src_md5 = excluded.src_md5, req_id = excluded.req_id,
      tries = public.app_doc_i18n_job.tries + 1, updated_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'doc-translations') then
    perform cron.schedule('doc-translations', '* * * * *',
      'select public.fn_app_doc_translate_collect(); select public.fn_app_doc_translate_send(150, 150);');
  end if;
end $$;
