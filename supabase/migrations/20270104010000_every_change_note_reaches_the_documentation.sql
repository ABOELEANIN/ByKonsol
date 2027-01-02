set local lock_timeout = '3s';
-- The nightly update of the in-app documentation asked the AI once for all new sections and got ten at most. On 1 January 2027 there were
-- 83 change notes, each shortened to about 200 characters, and most of the new pages were left out. Now every pack of ten notes is a
-- question of its own, with the notes whole. A reply that was cut off is asked again instead of being dropped.
alter table public.app_doc_watch_job add column if not exists notes text;
comment on column public.app_doc_watch_job.notes is 'The change notes this question is about (kind add)';
CREATE OR REPLACE FUNCTION public.fn_app_doc_watch_start(p_force boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare st record; fp jsonb; summ text; run uuid := gen_random_uuid(); mig text; newest bigint; n int; adds int := 0;
  one record; pack text := ''; held int := 0;  -- the notes of one question to the AI, whole, and how many they are
begin
  if exists (select 1 from public.app_doc_watch_job where status in ('queued','sent')) then return 0; end if;
  insert into public.app_doc_watch_state (id) values (1) on conflict (id) do nothing;
  select * into st from public.app_doc_watch_state where id = 1 for update;
  fp := public.fn_app_doc_fingerprint();
  select max(version) into mig from supabase_migrations.schema_migrations;
  select coalesce(max(id), 0) into newest from public.app_change_notes;
  summ := public.fn_app_doc_change_summary(st.fingerprint, fp, st.last_migration, st.last_note_id);
  update public.app_doc_watch_state set fingerprint = fp, last_migration = mig, last_note_id = newest, last_run_at = now(),
         last_summary = coalesce(summ, 'No changes found.'), last_changed = 0, last_added = 0 where id = 1;
  if summ is null and not p_force then return 0; end if;
  summ := coalesce(summ, 'No structural changes. Re-check every section against the current app.');
  update public.app_doc_watch_state set last_summary = summ where id = 1;
  insert into public.app_doc_watch_job (run_id, kind, section_id)
  select run, 'patch', s.id from public.app_doc_sections s join public.app_docs d on d.id = s.doc_id
   where d.kind in ('text','slides','page') order by d.group_no, d.sort_order, s.sort_order;
  get diagnostics n = row_count;
  -- New sections: the change notes go to the AI in packs of at most ten, each note whole, those of one area together. One question for
  -- the whole night was answered with ten sections at most, so on a busy day most of the new screens stayed without a word.
  for one in select c.area, to_char(c.created_at at time zone 'Africa/Cairo', 'YYYY-MM-DD') || ' [' || c.area || '] ' || left(c.note, 4000) as line
               from public.app_change_notes c where c.id > coalesce(st.last_note_id, 0) and c.id <= newest order by lower(c.area), c.id loop
    if held > 0 and (held >= 10 or length(pack) + length(one.line) > 6000) then
      insert into public.app_doc_watch_job (run_id, kind, notes) values (run, 'add', pack);
      adds := adds + 1; pack := ''; held := 0;
    end if;
    pack := pack || one.line || chr(10); held := held + 1;
  end loop;
  if held > 0 then
    insert into public.app_doc_watch_job (run_id, kind, notes) values (run, 'add', pack); adds := adds + 1;
  end if;
  -- What changed in the database without a note, or the whole check when nothing changed
  pack := public.fn_app_doc_change_summary(st.fingerprint, fp, st.last_migration, newest);
  if pack is not null or adds = 0 then
    insert into public.app_doc_watch_job (run_id, kind, notes) values (run, 'add', coalesce(pack, summ)); adds := adds + 1;
  end if;
  return n + adds;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_app_doc_watch_send(p_inflight integer DEFAULT 10)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare k text; j record; rid bigint; n int := 0; open_n int; summ text; sys text; usr text; cat text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'anthropic_api_key';
  if k is null then return 0; end if;
  update public.app_doc_watch_job w set status = 'queued', req_id = null, last_error = 'no response', updated_at = now()
   where status = 'sent' and updated_at < now() - interval '15 minutes'
     and not exists (select 1 from net._http_response x where x.id = w.req_id);
  update public.app_doc_watch_job set status = 'failed', updated_at = now() where status = 'queued' and tries >= 4;
  select count(*) into open_n from public.app_doc_watch_job where status = 'sent';
  select last_summary into summ from public.app_doc_watch_state where id = 1;
  for j in select w.* from public.app_doc_watch_job w where w.status = 'queued'
              and not (w.kind = 'enrich' and exists (select 1 from public.app_doc_watch_job p where p.section_id = w.section_id and p.kind = 'patch' and p.status in ('queued','sent')))
              -- one 'add' at a time: the next one reads in the catalogue what the one before wrote
              and not (w.kind = 'add' and exists (select 1 from public.app_doc_watch_job p where p.kind = 'add' and (p.status = 'sent' or (p.status = 'queued' and p.id < w.id))))
            order by w.kind desc, w.id
            limit greatest(p_inflight - open_n, 0) for update skip locked loop
    if j.kind = 'patch' then
      sys := 'You keep the MyLogistics documentation up to date (MyLogistics is a logistics orchestration web platform made by the company ByKONSOL). '
          || 'You get a summary of recent changes to the app and ONE documentation section (heading and HTML body). '
          || 'Find statements in the section that these changes make wrong or out of date (removed tables or columns, renamed screens, versions, counts such as number of languages or tables, features that now work differently), '
          || 'and, only where the section lists the features or tables of an area the changes extend, add the new item in the same style. Do not touch anything the changes do not affect. Do not restyle or reword. '
          || 'Reply with a JSON array only, no prose: [{"find":"...","replace":"..."}]. "find" must be an exact, unique piece of the section text as given (HTML included), long enough to be unique; "replace" is its new text. '
          || 'Use {"find":"<<HEADING>>","replace":"new heading"} to change the heading. Reply [] when nothing needs to change (this is the usual answer).';
      select '<<<CHANGES>>>' || chr(10) || summ || chr(10) || '<<<DOCUMENT>>> ' || d.title || chr(10) || '<<<HEADING>>>' || chr(10)
             || coalesce(s.heading, '') || chr(10) || '<<<BODY>>>' || chr(10) || coalesce(s.body, '')
        into usr from public.app_doc_sections s join public.app_docs d on d.id = s.doc_id where s.id = j.section_id;
      if usr is null then update public.app_doc_watch_job set status = 'done', updated_at = now() where id = j.id; continue; end if;
      select net.http_post(url := 'https://api.anthropic.com/v1/messages',
        headers := jsonb_build_object('x-api-key', k, 'anthropic-version', '2023-06-01', 'content-type', 'application/json'),
        body := jsonb_build_object('model', 'claude-haiku-5-5', 'max_tokens', 8000, 'system', sys,
          'messages', jsonb_build_array(jsonb_build_object('role', 'user', 'content', usr))),
        timeout_milliseconds := 170000) into rid;
    elsif j.kind = 'enrich' then
      sys := 'You are the documentation designer of MyLogistics, a logistics orchestration web platform (roles: Portal Super Admin, Portal Admin, Logistics Director (LD), Logistics Manager (LM), External Admins and users of External Organizations; an External Organization is an organization that is not a customer of the portal (such a customer is called a Portal Customer, never a client), never call it a stakeholder or a partner). '
          || 'Rewrite ONE documentation section so it is richer, clearer and more visual, ready to be shown as a presentation slide and printed as PDF. '
          || 'Keep every fact, name, number, step, table, link and code of the original; never drop content and never invent features, numbers or behaviour. '
          || 'Add explanation where it helps a reader understand: why it matters, who uses it, what happens next, a short example taken from the original facts. '
          || 'Use these visual blocks (plain HTML with these classes only, no style attributes except --v on bars, no scripts, no images): '
          || '<div class="ig-stats"><div class="ig-stat"><b>12</b><span>languages</span></div>...</div> for key numbers; '
          || '<ol class="ig-steps"><li><b>Step title</b> explanation</li>...</ol> for procedures; '
          || '<div class="ig-flow"><span>Order</span><span>Shipment</span><span>Delivery</span></div> for a sequence or data flow; '
          || '<div class="ig-cards"><div class="ig-card"><h5>Title</h5><p>text</p></div>...</div> for features, roles or options; '
          || '<div class="ig-callout ig-tip"><b>Tip:</b> text</div>, ig-warn for cautions, plain ig-callout for key points; '
          || '<div class="ig-bars"><div class="ig-bar" style="--v:70"><span>Label</span><i></i><b>70%</b></div></div> only for real proportions given in the text. '
          || 'Also allowed: <p>, <ul>/<ol>/<li>, <b>, <em>, <code>, <a>, <table> with <thead>/<tbody>, <h4>, <h5>. Use 1 to 3 visual blocks that fit the content; a short section may stay mostly text. Plain English, short sentences. '
          || 'Reply in exactly this form and nothing else:' || chr(10) || '<<<HEADING>>>' || chr(10) || '(heading, may stay the same)' || chr(10) || '<<<BODY>>>' || chr(10) || '(new HTML body)';
      select '<<<DOCUMENT>>> ' || d.title || chr(10) || '<<<HEADING>>>' || chr(10) || coalesce(s.heading, '') || chr(10) || '<<<BODY>>>' || chr(10) || coalesce(s.body, '')
        into usr from public.app_doc_sections s join public.app_docs d on d.id = s.doc_id where s.id = j.section_id;
      if usr is null then update public.app_doc_watch_job set status = 'done', updated_at = now() where id = j.id; continue; end if;
      select net.http_post(url := 'https://api.anthropic.com/v1/messages',
        headers := jsonb_build_object('x-api-key', k, 'anthropic-version', '2023-06-01', 'content-type', 'application/json'),
        body := jsonb_build_object('model', 'claude-sonnet-5-5', 'max_tokens', 16000, 'system', sys,
          'messages', jsonb_build_array(jsonb_build_object('role', 'user', 'content', usr))),
        timeout_milliseconds := 170000) into rid;
    else
      select string_agg(d.code || ' | ' || d.title || ' (' || d.kind || '): ' ||
               (select string_agg(s.sort_order || '=' || coalesce(s.heading, ''), '; ' order by s.sort_order) from public.app_doc_sections s where s.doc_id = d.id),
               chr(10) order by d.group_no, d.sort_order)
        into cat from public.app_docs d where d.kind = 'text';
      sys := 'You keep the MyLogistics documentation complete (MyLogistics is a logistics orchestration web platform made by the company ByKONSOL; roles: Portal Super Admin, Portal Admin, Logistics Director (LD), Logistics Manager (LM), External Admins and users of External Organizations; an External Organization is an organization that is not a customer of the portal (such a customer is called a Portal Customer, never a client), never call it a stakeholder or a partner). '
          || 'You get a summary of recent app changes and the catalogue of text documents (code | title: sort_order=heading; ...). '
          || 'For each new screen, feature or setting in the changes that NO existing section describes, write ONE new section for the best matching document: for user-facing features the matching user manual(s) (admins_detailed for Super Admin/Portal Admin screens, customers_detailed for LD/LM screens), for database changes db_architecture. '
          || 'Write like the existing manuals: short, plain English, what it is, who can use it, where it is in the side menu, steps. Body is simple HTML (<p>, <ul><li>, <ol><li>, <b>, <table>), no styles. Never invent behaviour the change summary does not state. '
          || 'Reply with a JSON array only, no prose: [{"doc":"code","after":sort_order,"level":2,"heading":"...","body":"<p>...</p>"}]. At most 10 items. Reply [] when everything is already covered.';
      usr := '<<<CHANGES>>>' || chr(10) || coalesce(j.notes, summ) || chr(10) || '<<<CATALOGUE>>>' || chr(10) || cat;
      select net.http_post(url := 'https://api.anthropic.com/v1/messages',
        headers := jsonb_build_object('x-api-key', k, 'anthropic-version', '2023-06-01', 'content-type', 'application/json'),
        body := jsonb_build_object('model', 'claude-sonnet-5-5', 'max_tokens', 16000, 'system', sys,
          'messages', jsonb_build_array(jsonb_build_object('role', 'user', 'content', usr))),
        timeout_milliseconds := 170000) into rid;
    end if;
    update public.app_doc_watch_job set status = 'sent', req_id = rid, tries = tries + 1, updated_at = now() where id = j.id;
    n := n + 1;
  end loop;
  return n;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_app_doc_watch_collect()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare j record; t text; arr jsonb; e jsonb; sec record; b text; h text; f text; r text; n int := 0; did boolean;
  dd record; prev record; newid uuid;
begin
  for j in select w.*, x.status_code, x.content, x.error_msg from public.app_doc_watch_job w
             join net._http_response x on x.id = w.req_id where w.status = 'sent' loop
    begin
      if j.status_code <> 200 then raise exception '%', coalesce(j.error_msg, left(j.content, 300)); end if;
      select e2 ->> 'text' into t from jsonb_array_elements((j.content::jsonb) -> 'content') e2 where e2 ->> 'type' = 'text' limit 1;
      -- a reply that was cut off is asked again; without this its sections were lost without a word
      if coalesce((j.content::jsonb) ->> 'stop_reason', '') = 'max_tokens' then raise exception 'reply cut off'; end if;
      if j.kind = 'enrich' then
        select * into sec from public.app_doc_sections where id = j.section_id for update;
        h := btrim(substring(t from '<<<HEADING>>>\s*(.*?)\s*<<<BODY>>>'));
        b := btrim(substring(t from '<<<BODY>>>\s*(.*)$'));
        if b is null or b = '' then raise exception 'reply without body'; end if;
        if length(regexp_replace(b, '<[^>]*>', '', 'g')) < 0.85 * length(regexp_replace(coalesce(sec.body, ''), '<[^>]*>', '', 'g')) then
          raise exception 'enriched text shorter than original'; end if;
        if b ~* '<script|<iframe|\son[a-z]+\s*=' then raise exception 'unsafe html'; end if;
        insert into public.app_doc_section_history (section_id, run_id, action, old_heading, old_body)
        values (sec.id, j.run_id, 'enrich', sec.heading, sec.body);
        update public.app_doc_sections set body = b, heading = coalesce(nullif(h, ''), sec.heading) where id = sec.id;
        update public.app_doc_watch_state set last_changed = last_changed + 1 where id = 1;
        n := n + 1;
        update public.app_doc_watch_job set status = 'done', updated_at = now() where id = j.id;
        continue;
      end if;
      arr := coalesce(substring(t from '\[.*\]')::jsonb, '[]'::jsonb);
      if j.kind = 'patch' then
        select * into sec from public.app_doc_sections where id = j.section_id for update;
        b := sec.body; h := sec.heading; did := false;
        for e in select * from jsonb_array_elements(arr) loop
          f := e ->> 'find'; r := e ->> 'replace';
          if f is null or r is null or f = '' then continue; end if;
          if f = '<<HEADING>>' then h := r; did := true;
          elsif position(f in b) > 0 and (length(b) - length(replace(b, f, ''))) / length(f) = 1 then
            b := replace(b, f, r); did := true;
          end if;
        end loop;
        if did and (b is distinct from sec.body or h is distinct from sec.heading) then
          insert into public.app_doc_section_history (section_id, run_id, action, old_heading, old_body)
          values (sec.id, j.run_id, 'patch', sec.heading, sec.body);
          update public.app_doc_sections set body = b, heading = h where id = sec.id;
          update public.app_doc_watch_state set last_changed = last_changed + 1 where id = 1;
          n := n + 1;
        end if;
      else
        for e in select * from jsonb_array_elements(arr) loop
          select * into dd from public.app_docs where code = e ->> 'doc' and kind = 'text';
          if dd.id is null or coalesce(e ->> 'heading', '') = '' or coalesce(e ->> 'body', '') = '' then continue; end if;
          select * into prev from public.app_doc_sections where doc_id = dd.id and sort_order <= coalesce((e ->> 'after')::int, 1000000)
           order by sort_order desc limit 1;
          update public.app_doc_sections set sort_order = -(sort_order + 1) where doc_id = dd.id and sort_order > coalesce(prev.sort_order, 0);
          update public.app_doc_sections set sort_order = -sort_order where doc_id = dd.id and sort_order < 0;
          insert into public.app_doc_sections (doc_id, sort_order, level, heading, body, to_customers, to_users, to_admins, published_at)
          values (dd.id, coalesce(prev.sort_order, 0) + 1, least(greatest(coalesce((e ->> 'level')::int, 2), 1), 3), e ->> 'heading', e ->> 'body',
                  coalesce(prev.to_customers, false), coalesce(prev.to_users, false), coalesce(prev.to_admins, false), case when prev.published_at is not null then now() end)
          returning id into newid;
          insert into public.app_doc_section_history (section_id, run_id, action) values (newid, j.run_id, 'add');
          update public.app_doc_watch_state set last_added = last_added + 1 where id = 1;
          n := n + 1;
        end loop;
      end if;
      update public.app_doc_watch_job set status = 'done', updated_at = now() where id = j.id;
    exception when others then
      update public.app_doc_watch_job set status = case when tries >= 4 then 'failed' else 'queued' end,
             req_id = null, last_error = sqlerrm, updated_at = now() where id = j.id;
    end;
  end loop;
  delete from public.app_doc_watch_job where status in ('done','failed') and updated_at < now() - interval '7 days';
  return n;
end $function$;

do $$ begin perform public.fn_app_change_note('Documentation', 'The nightly update of the documentation reads every change note whole, ten at a time. Before, a busy day gave ten new sections at most and the rest was left out.'); end $$;
