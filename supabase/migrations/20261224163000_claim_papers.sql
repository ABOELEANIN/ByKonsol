-- The papers of a claim: declarations, receipts and letters are kept with the claim that stands on them.

-- 1. The list ----------------------------------------------------------------------------------------------------------------------------
create table cst.claim_file (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  claim_id uuid not null references cst.claim (id),
  kind text not null check (kind in ('APPLICATION', 'IMPORT', 'RECEIPT', 'EXPORT', 'EXIT', 'INVOICE', 'TRANSPORT', 'ORIGIN', 'CONSUMPTION', 'CHECK', 'LETTER', 'BANK', 'OTHER')),
  file_name text not null check (length(trim(file_name)) between 1 and 255),
  storage_path text not null unique,
  mime_type text,
  size_bytes bigint check (size_bytes >= 0),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid,
  removed_why text check (length(removed_why) <= 2000),
  check ((removed_at is null) = (removed_why is null))
);
comment on table cst.claim_file is 'Papers of a customs claim. The file is in the storage bucket documents. A paper that is taken out stays in the history with its file.';
comment on column cst.claim_file.size_bytes is 'As the storage says, not as the browser says';
create index ix_claim_file_claim on cst.claim_file (claim_id);
create index ix_claim_file_tenant on cst.claim_file (tenant_id);
alter table cst.claim_file enable row level security;
revoke all on cst.claim_file from public, anon, authenticated;
grant select on cst.claim_file to authenticated;
create policy tenant_read on cst.claim_file for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
create policy "managers: read" on cst.claim_file as restrictive for select to authenticated using ((select public.fn_is_manager()));
select audit.fn_attach('cst.claim_file'::regclass, '{}');

-- 2. The files: <organization>/claims/<claim>/... is for managers, and what is in the list cannot be deleted ---------------------------------
create policy "documents: claims read" on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'documents' or (storage.foldername(name))[2] is distinct from 'claims' or (select public.fn_is_manager()));
create policy "documents: claims upload" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'documents' or (storage.foldername(name))[2] is distinct from 'claims' or (select public.fn_is_manager()));
create policy "documents: claims kept" on storage.objects as restrictive for delete to authenticated
  using (bucket_id <> 'documents' or (storage.foldername(name))[2] is distinct from 'claims'
    or ((select public.fn_is_manager()) and not exists (select 1 from cst.claim_file f where f.storage_path = name)));

-- 3. Add and take out --------------------------------------------------------------------------------------------------------------------
create function public.fn_rcv_file_save(p jsonb)
returns bigint
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant(); c cst.claim; o record; v_path text := p ->> 'storage_path'; v_id bigint;
begin
  select * into c from cst.claim where id = nullif(p ->> 'claim_id', '')::uuid and tenant_id = v_t;
  if c.id is null then raise exception 'Claim not found'; end if;
  if c.status = 'CANCELLED' then raise exception 'A cancelled claim takes no more papers'; end if;
  if nullif(trim(p ->> 'file_name'), '') is null then raise exception 'The file has no name'; end if;
  if v_path is null or not starts_with(v_path, v_t || '/claims/' || c.id || '/') then raise exception 'The file is not in the folder of this claim' using errcode = '42501'; end if;
  select (s.metadata ->> 'size')::bigint as size, s.metadata ->> 'mimetype' as mime into o from storage.objects s where s.bucket_id = 'documents' and s.name = v_path;
  if not found then raise exception 'The file did not arrive. Send it again.'; end if;
  insert into cst.claim_file (tenant_id, claim_id, kind, file_name, storage_path, mime_type, size_bytes) values (v_t, c.id, p ->> 'kind', left(trim(p ->> 'file_name'), 255), v_path, o.mime, o.size) returning id into v_id;
  return v_id;
exception
  when unique_violation then raise exception 'This file is already with the claim';
  when check_violation or not_null_violation then raise exception 'Choose the kind of paper';
end $$;
comment on function public.fn_rcv_file_save(jsonb) is 'Puts a file that was sent to the storage into the papers of a claim';

create function public.fn_rcv_file_remove(p_id bigint, p_note text)
returns void
language plpgsql security definer set search_path to ''
as $$
declare v_t uuid := cst.fn_manager_tenant();
begin
  if nullif(trim(p_note), '') is null then raise exception 'Enter the reason'; end if;
  update cst.claim_file set removed_at = now(), removed_by = auth.uid(), removed_why = left(trim(p_note), 2000) where id = p_id and tenant_id = v_t and removed_at is null;
  if not found then raise exception 'This paper is not with the claim any more'; end if;
end $$;
comment on function public.fn_rcv_file_remove(bigint, text) is 'Takes a paper out of a claim; the file and the reason stay in the history';

-- 4. The page and the table screens ------------------------------------------------------------------------------------------------------
create function pg_temp.splice(f regprocedure, was text, becomes text) returns void language plpgsql as $$
declare d text := pg_get_functiondef(f);
begin
  if (length(d) - length(replace(d, was, ''))) <> length(was) then raise exception '% is not as expected: %', f, was; end if;
  execute replace(d, was, becomes);
end $$;
do $$ begin
  perform pg_temp.splice('public.fn_rcv_home()', '''events'', coalesce((select jsonb_agg(to_jsonb(e)', '''files'', coalesce((select jsonb_agg(jsonb_build_object(''id'', f.id, ''kind'', f.kind, ''file_name'', f.file_name, ''storage_path'', f.storage_path, ''size_bytes'', f.size_bytes, ''added_on'', f.created_at::date,
            ''by'', (select u.full_name from public.users u where u.id = f.created_by), ''removed_why'', f.removed_why) order by f.id) from cst.claim_file f where f.claim_id = c.id), ''[]''),
        ''events'', coalesce((select jsonb_agg(to_jsonb(e)');
  perform pg_temp.splice('public.fn_rcv_home()', '''me'', auth.uid()', '''organization'', v_t, ''me'', auth.uid()');
  perform pg_temp.splice('public.fn_app_tables(text)', '    (''cst.claim_line'',', '    (''cst.claim_file'', ''Papers of customs claims'', ''Customs'', ''file_name'', ''kind,created_at''),
    (''cst.claim_line'',');
end $$;
revoke all on function public.fn_rcv_file_save(jsonb), public.fn_rcv_file_remove(bigint, text) from public, anon, authenticated;
grant execute on function public.fn_rcv_file_save(jsonb), public.fn_rcv_file_remove(bigint, text) to authenticated, service_role;
