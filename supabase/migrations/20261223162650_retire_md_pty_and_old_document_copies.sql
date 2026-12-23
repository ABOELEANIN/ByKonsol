-- Owner's choice of 23 Dec 2026.
-- md.pty: the External Organization Type list reads and writes core.org_type (public.mdx_tables.core_sql, md.apply_upsert),
-- nothing used this old copy any more.
-- public.app_doc_section_history: older wordings of the in-app documents. The 'enrich' rows stay, because
-- public.fn_app_doc_enrich_start looks at them.
set local lock_timeout = '3s';

drop table if exists md.pty;

delete from public.app_doc_section_history
 where action <> 'enrich' and changed_at < timestamptz '2026-12-23 15:48:00+00';
