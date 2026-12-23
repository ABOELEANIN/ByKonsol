-- The second copy of the uploaded files on the owner's computer: only its key opens the list, and a copy that stays away is told.
set client_min_messages = warning;
create function t.key(k text) returns text language sql as $$ select repeat(k, 32) $$;
insert into storage.buckets (id, name) values ('copy-test', 'copy-test');
insert into storage.objects (bucket_id, name, metadata) values
  ('copy-test', 'a/one.pdf', '{"size": 7, "mimetype": "application/pdf", "eTag": "\"0123456789abcdef0123456789abcdef\""}'),
  ('copy-test', 'big.zip', '{"size": 9, "mimetype": "application/zip", "eTag": "\"0123456789abcdef0123456789abcdef-2\""}');

select t.ok('files copy', 'without a computer the door is closed', public.fn_files_copy_list(t.key('ab')) is null and not public.fn_files_copy_done(t.key('ab'), 1, 1));
select t.ok('files copy', 'and nobody is told about a copy that nobody set up', not audit.fn_files_copy_late());
insert into audit.files_copy (key_hash) values (encode(sha256(convert_to(t.key('ab'), 'UTF8')), 'hex'));
select t.ok('files copy', 'another key opens nothing', public.fn_files_copy_list(t.key('cd')) is null and public.fn_files_copy_list(null) is null
  and not public.fn_files_copy_done(t.key('cd'), 1, 1) and (select asked_at is null and done_at is null from audit.files_copy));
create temp table listed as select f from jsonb_array_elements(public.fn_files_copy_list(t.key('ab'))) f where f ->> 'bucket' = 'copy-test';
select t.ok('files copy', 'the right key gets every file with its size and mark', count(*) = 2
  and bool_or(f @> '{"path": "a/one.pdf", "size": 7, "type": "application/pdf", "md5": "0123456789abcdef0123456789abcdef"}')
  and bool_or(f @> '{"path": "big.zip", "md5": null}'), string_agg(f::text, ' ')) from listed;
select t.ok('files copy', 'a finished copy is written down', public.fn_files_copy_done(t.key('ab'), 2, 16));
select t.ok('files copy', 'with the time and the number of files', done_at is not null and files = 2 and bytes = 16) from audit.files_copy;
select t.ok('files copy', 'nobody is told while it works', not audit.fn_files_copy_late());
update audit.files_copy set done_at = now() - interval '73 hours';
select t.ok('files copy', 'after three days the portal admins are told', audit.fn_files_copy_late());
select t.ok('files copy', 'once', not audit.fn_files_copy_late()
  and (select count(*) > 0 and bool_and(t.id('platform') = any (user_ids)) from public.workflow_notifications where title ~ '^No copy of the uploaded files'));
select t.ok('files copy', 'and again only after a copy that worked', public.fn_files_copy_done(t.key('ab'), 2, 16));
select t.ok('files copy', 'which clears the message', warned_at is null) from audit.files_copy;
select t.ok('files copy', 'no person reaches it, signed in or not', not exists (
  select 1 from unnest(array['anon', 'authenticated']) r,
    unnest(array['public.fn_files_copy_list(text)', 'public.fn_files_copy_done(text, integer, bigint)', 'audit.fn_files_copy_known(text)', 'audit.fn_files_copy_late()']) f
  where has_function_privilege(r, f, 'execute') or has_table_privilege(r, 'audit.files_copy', 'select')));
-- Supabase refuses these from outside (extension safeupdate), this database does not have that extension
select t.ok('files copy', 'every change names its row', not exists (select 1 from pg_proc p cross join lateral regexp_split_to_table(p.prosrc, ';') s
  where p.proname ~ '^fn_files_copy' and s ~* '\m(update\s+[\w.]+\s+set|delete\s+from)\s' and s !~* '\mwhere\M'));
