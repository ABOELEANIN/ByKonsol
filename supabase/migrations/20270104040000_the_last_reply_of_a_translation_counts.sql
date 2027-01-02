-- In-app documentation: when the AI corrects itself inside one reply, the last version is taken (2 Jan 2027).
-- Found: seven Hindi sections failed five times, although most of the replies held the right text after a wrong start.
-- Undo: public.fn_app_doc_translate_collect as it is in 20270104023000.
set local lock_timeout = '3s';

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
        -- the AI sometimes starts in a wrong language, notices it and writes the whole reply again: the last one counts
        t := '<<<HEADING>>>' || (string_to_array(t, '<<<HEADING>>>'))[array_upper(string_to_array(t, '<<<HEADING>>>'), 1)];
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

-- The sections that gave up are asked again
delete from public.app_doc_i18n_job where req_id is null;
