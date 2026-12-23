-- Three screens read a table that nobody signed in had the right to read, so they stayed empty: COMPARE with a saved version
-- of a workflow, the questions to the website assistant, and the session limits. The rules for the rows exist and stay as
-- they are; only the right itself was missing. The rule of the session limits let everyone read them: with the right in
-- place it is narrowed to the Portal Super Admin, the only one who sees that screen.
set local lock_timeout = '3s';
alter policy "read limits" on public.session_limits using ((select public.is_super_admin()));
grant select on public.workflow_snapshots to authenticated;
grant select on public.session_limits to authenticated;
grant select, update (reviewed) on public.site_assistant_log to authenticated;
