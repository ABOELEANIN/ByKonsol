-- dbstd21_04_foreign_keys: add the foreign keys that are safe today (0 orphan rows each), with indexes.
-- Added NOT VALID then VALIDATE, so the table is not locked for the full check.
alter table public.user_sessions add constraint user_sessions_user_id_fkey
  foreign key (user_id) references public.users(id) on delete cascade not valid;
alter table public.user_sessions validate constraint user_sessions_user_id_fkey;
create index if not exists user_sessions_user_id_idx on public.user_sessions(user_id);

alter table public.workflow_changes add constraint workflow_changes_user_id_fkey
  foreign key (user_id) references public.users(id) on delete set null not valid;
alter table public.workflow_changes validate constraint workflow_changes_user_id_fkey;
create index if not exists workflow_changes_user_id_idx on public.workflow_changes(user_id);

alter table public.aim_activity add constraint aim_activity_run_id_fkey
  foreign key (run_id) references public.aim_runs(id) on delete set null not valid;
alter table public.aim_activity validate constraint aim_activity_run_id_fkey;
create index if not exists aim_activity_run_id_idx on public.aim_activity(run_id);

alter table public.company_module_settings add constraint company_module_settings_company_id_fkey
  foreign key (company_id) references public.tenants(id) on delete cascade not valid;
alter table public.company_module_settings validate constraint company_module_settings_company_id_fkey;
create index if not exists company_module_settings_company_id_idx on public.company_module_settings(company_id);
