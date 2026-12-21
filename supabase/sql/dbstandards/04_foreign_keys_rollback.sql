alter table public.user_sessions drop constraint if exists user_sessions_user_id_fkey;
alter table public.workflow_changes drop constraint if exists workflow_changes_user_id_fkey;
alter table public.aim_activity drop constraint if exists aim_activity_run_id_fkey;
alter table public.company_module_settings drop constraint if exists company_module_settings_company_id_fkey;
