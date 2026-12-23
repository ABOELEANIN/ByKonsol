-- Two-factor sign-in for Portal Super Admin and Portal Admins from now on (owner, 23 December 2026), no longer from 21 February 2027.
-- Without the code from the authenticator app the database gives them no admin rights. The app already sends them to /security to set it up.
create or replace function public.fn_aal2_ok() returns boolean
language sql stable security definer set search_path to 'public'
as $$ select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2' $$;
comment on function public.fn_aal2_ok() is 'Two-factor gate for admins: true only when this sign-in was confirmed with the code of an authenticator app. Used by is_platform_admin(), is_super_admin() and getMe in the app.';
