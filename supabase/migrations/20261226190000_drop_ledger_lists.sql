-- Two Master Data lists are removed (owner, 26 Dec 2026): SERVICE GENERAL LEDGER (SGL, md.sgl, 782 rows) and ACCOUNTS (ACC, md.acc, 18 rows).
-- They held the ledger of one former organization; no screen, form or other list used them. Undo: the backup made before this change.
set local lock_timeout = '3s';

-- The trigger on public.mdx_tables builds the view public.mdx_rows again, without the two lists.
delete from public.mdx_tables where code in ('SGL', 'ACC');

-- A database built from the files has no rows in public.mdx_tables, so there the view is changed here.
do $do$
declare v text := pg_get_viewdef('public.mdx_rows'::regclass); t text;
begin
  if v !~ 'FROM md\.(sgl|acc)\M' then return; end if;
  foreach t in array array['sgl', 'acc'] loop
    v := regexp_replace(v, 'SELECT ''[0-9a-f-]{36}''::uuid AS table_id,\s+' || t || '\.tenant_id,.*?FROM md\.' || t || '\s+UNION ALL\s+', '');
  end loop;
  if v ~ 'md\.(sgl|acc)\M' then raise exception 'public.mdx_rows: a list was not removed'; end if;
  execute 'create or replace view public.mdx_rows as ' || v;
end $do$;

-- The register of the lists with names in 12 languages, and the register of the texts people type, without the two lists.
do $do$
declare d text;
begin
  d := pg_get_functiondef('md.name_lists()'::regprocedure);
  d := regexp_replace(d, '\n *\(''(ACC|SGL)'', [^\n]*,(?=\n)', '', 'g');
  if d ~ '''(ACC|SGL)''' then raise exception 'md.name_lists: a list was not removed'; end if;
  execute d;
  d := pg_get_functiondef('public.text_fields()'::regprocedure);
  d := regexp_replace(d, '\n *\(''md\.(acc|sgl)'', [^\n]*,(?=\n)', '', 'g');
  if d ~ 'md\.(acc|sgl)' then raise exception 'public.text_fields: a list was not removed'; end if;
  execute d;
end $do$;

-- Emptied first, so that the history keeps the old rows; then both tables go.
delete from md.sgl;
delete from md.acc;
delete from public.record_texts where tbl in ('md.sgl', 'md.acc');
set constraints all immediate;
drop table md.sgl, md.acc;

select public.fn_app_change_note('Master Data', 'Two lists are gone from Master Data: Service General Ledger (SGL, md.sgl) and Accounts (ACC, md.acc). They held the ledger of one former organization and nothing in the app used them.')
 where exists (select 1 from public.mdx_tables where code = 'UOM');
