-- Supabase refuses an UPDATE without WHERE that comes from outside the database (its extension safeupdate), also inside a
-- function. The list for the copy of the uploaded files and its answer "done" stopped there. The table has one row.
-- Undo: the two functions as in 20261223221500_files_copy_local.sql.
set local lock_timeout = '3s';

create or replace function public.fn_files_copy_list(p_key text) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not audit.fn_files_copy_known(p_key) then return null; end if;
  update audit.files_copy set asked_at = now() where only_one;
  return (select coalesce(jsonb_agg(jsonb_build_object('bucket', o.bucket_id, 'path', o.name, 'version', o.id || ' ' || o.updated_at,
      'size', (o.metadata ->> 'size')::bigint, 'type', o.metadata ->> 'mimetype',
      -- a file that was sent in parts has another kind of mark
      'md5', substring(o.metadata ->> 'eTag' from '^"?([0-9a-f]{32})"?$')) order by o.bucket_id, o.name), '[]')
    from storage.objects o where o.metadata is not null);
end $$;

create or replace function public.fn_files_copy_done(p_key text, p_files integer, p_bytes bigint) returns boolean
language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  if not audit.fn_files_copy_known(p_key) then return false; end if;
  update audit.files_copy set done_at = now(), files = p_files, bytes = p_bytes, warned_at = null where only_one;
  return true;
end $$;
