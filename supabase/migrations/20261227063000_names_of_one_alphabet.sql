-- A name such as "جenova" mixes two alphabets inside one word: the answer of the translation service is asked for again.
create or replace function md.fn_mixed_letters(p_text text) returns boolean
language sql immutable set search_path to 'pg_temp'
as $$ select coalesce(p_text ~ '[a-zA-Z][ء-يа-яА-Яऀ-ॿ가-힣ァ-ヶ]|[ء-يа-яА-Яऀ-ॿ가-힣ァ-ヶ][a-zA-Z]', false) $$;
revoke all on function md.fn_mixed_letters(text) from public;

create or replace function md.fn_places_collect() returns integer
language plpgsql security definer set search_path to 'public', 'extensions', 'pg_temp'
as $$
declare q record; a jsonb; n int := 0; c int;
begin
  for q in select distinct on (h.id) h.id, h.status_code, h.content, h.error_msg from net._http_response h join md.place_name p on p.req_id = h.id loop
    begin
      if q.status_code is distinct from 200 then raise exception '%', coalesce(q.error_msg, left(q.content, 300), 'no answer'); end if;
      select substring(x ->> 'text' from '\[.*\]')::jsonb into a from jsonb_array_elements(q.content::jsonb -> 'content') x where x ->> 'type' = 'text' limit 1;
      update md.place_name p set ar = e ->> 'ar', tr = e ->> 'tr', fr = e ->> 'fr', es = e ->> 'es', zh_cn = e ->> 'zh', de = e ->> 'de',
             hi = e ->> 'hi', pt = e ->> 'pt', ja = e ->> 'ja', ru = e ->> 'ru', ko = e ->> 'ko', req_id = null, pos = null, last_error = null, updated_at = now()
        from jsonb_array_elements(a) e
       where p.req_id = q.id and e ->> 'i' = p.pos::text
         and not exists (select 1 from unnest(array['ar','tr','fr','es','zh','de','hi','pt','ja','ru','ko']) l where coalesce(btrim(e ->> l), '') = '')
         and not md.fn_mixed_letters(concat_ws(' ', e ->> 'ar', e ->> 'hi', e ->> 'ja', e ->> 'ru', e ->> 'ko'));
      get diagnostics c = row_count;
      n := n + c;
      update md.place_name set req_id = null, last_error = 'missing in the answer', updated_at = now() where req_id = q.id;
    exception when others then
      update md.place_name set req_id = null, last_error = left(sqlerrm, 300), updated_at = now() where req_id = q.id;
    end;
  end loop;
  -- an answer that never came
  update md.place_name set req_id = null, last_error = 'no answer', updated_at = now() where req_id is not null and updated_at < now() - interval '10 minutes';
  return n;
end $$;
revoke all on function md.fn_places_collect() from public;

-- What came in that way before
update md.place_name set ar = 'جنوة', updated_at = now() where en = 'Genoa' and md.fn_mixed_letters(ar);
update md.place_name set ar = null, tries = 0, updated_at = now() where md.fn_mixed_letters(concat_ws(' ', ar, hi, ja, ru, ko));
update public.record_texts set ar = replace(replace(ar, 'الدekheila', 'الدخيلة'), 'نitrات', 'نترات') where ar like '%الدekheila%' or ar like '%نitrات%';
update public.record_texts set ru = replace(replace(ru, 'Аль-Ваhat', 'Аль-Вахат'), 'самофakturирования', 'самофактурирования') where ru like '%Аль-Ваhat%' or ru like '%самофakturирования%';
