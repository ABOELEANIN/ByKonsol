-- Undo 01_company_signup.sql. Companies and people created by a registration stay.
drop trigger if exists trg_01_signup_role on public.users;
drop function if exists public.trg_signup_role(), public.fn_signup_decide(uuid,text,text), public.fn_signup_list(), public.fn_signup_submit(),
  public.fn_signup_activate(uuid,uuid), public.fn_signup_save(jsonb), public.fn_signup_me(), public.fn_signup_name_key(text),
  public.fn_auth_rate_ok(text,int,int), public.fn_recovery_target(text), public.fn_recovery_start(uuid,text,text,text),
  public.fn_recovery_verify(uuid,text), public.fn_recovery_mine();
drop table if exists public.company_signups, public.account_recovery, public.auth_rate_log;
