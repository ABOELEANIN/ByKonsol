-- The summary that the nightly update of the documentation reads: on a busy day every change note is in it, the newest first.
set client_min_messages = warning;
reset role;
select set_config('request.jwt.claims', '', false), set_config('request.jwt.claim.sub', '', false);
create function t.noted(from_note bigint) returns text language sql stable as $$ select public.fn_app_doc_change_summary('{"t": {}, "f": []}',
  jsonb_build_object('t', jsonb_build_object('md.new_list', '["a"]'::jsonb), 'f', (select jsonb_agg('public.fn_new_' || i) from generate_series(1, 2000) i)), null, from_note) $$;
select coalesce(max(id), 0) as was from public.app_change_notes \gset
select t.ok('documentation', 'nothing changed: there is no summary', public.fn_app_doc_change_summary('{"t": {}, "f": []}', '{"t": {}, "f": []}', null, :was) is null);
do $$ begin perform public.fn_app_change_note('Quiet', 'Note one of two.'); perform public.fn_app_change_note('Quiet', 'Note two of two. ' || repeat('long ', 200)); end $$;
select t.ok('documentation', 'a quiet day: both notes are whole, the newest first, and the lists of the database follow',
  t.noted(:was) ~ '^App change notes[^\n]*\n[^\n]*Note two of two\. (long ){200}\n[^\n]*Note one of two\.\n' and t.noted(:was) like '%New tables/views: md.new_list%', left(t.noted(:was), 200));
select t.ok('documentation', 'only notes after the last one read are told', t.noted(:was + 1) not like '%Note one of two%');
do $$ begin perform public.fn_app_change_note('Busy', 'Busy note ' || i || '. ' || repeat('word ', 80)) from generate_series(1, 150) i; perform public.fn_app_change_note('Busy', 'A short last one.'); end $$;
select t.ok('documentation', 'a busy day: all 153 notes are in it, long ones shortened, short ones whole, and it keeps its size',
  (select count(*) from regexp_matches(t.noted(:was), '\[(Quiet|Busy)\]', 'g')) = 153 and t.noted(:was) like '%Busy note 1. word%…%' and t.noted(:was) ~ '^[^\n]*\n[^\n]*A short last one\.\n'
  and length(t.noted(:was)) <= 24000 and t.noted(:was) like '%New tables/views: md.new_list%', length(t.noted(:was))::text);
do $$ begin perform public.fn_app_change_note('Flood', 'Flood note ' || i || '. ' || repeat('word ', 80)) from generate_series(1, 400) i; end $$;
select t.ok('documentation', 'more notes than fit even when short: the newest are there and the oldest give way', t.noted(:was) like '%Flood note 400.%' and t.noted(:was) not like '%Note one of two%' and length(t.noted(:was)) = 24000);
delete from public.app_change_notes where id > :was;
-- New sections: every note reaches the AI whole, in packs of ten
update public.app_doc_watch_job set status = 'done' where status in ('queued', 'sent');
update public.app_doc_watch_state set last_note_id = :was where id = 1;
insert into public.app_doc_watch_state (id, last_note_id) select 1, :was where not exists (select 1 from public.app_doc_watch_state);
do $$ begin perform public.fn_app_change_note('Area ' || (i % 5), 'Pack note ' || i || '. ' || repeat('word ', 60)) from generate_series(1, 83) i; end $$;
select public.fn_app_doc_watch_start() > 0 as started \gset
select t.ok('documentation', 'the nightly update starts', :'started');
select t.ok('documentation', 'all 83 notes of a busy day are in the questions for new sections, each once and whole',
  (select count(*) from public.app_doc_watch_job w, regexp_matches(w.notes, 'Pack note \d+\. (?:word ){60}', 'g') where w.kind = 'add' and w.status = 'queued') = 83);
select t.ok('documentation', 'no question holds more than ten notes or 6,000 characters of them',
  (select max((select count(*) from regexp_matches(w.notes, 'Pack note', 'g'))) <= 10 and max(length(w.notes)) filter (where w.notes like '%Pack note%') <= 6010
     from public.app_doc_watch_job w where w.kind = 'add' and w.status = 'queued'));
delete from public.app_doc_watch_job where status = 'queued';
delete from public.app_change_notes where id > :was;
