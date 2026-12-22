-- The helper functions of the registration form are called by other functions or by the app's server only.
set local lock_timeout = '3s';
revoke execute on function public.fn_phone_full(text, text), public.fn_signup_tax_problem(text, text),
  public.fn_signup_match(text, text, text, text), public.fn_signup_countries(text), public.fn_signup_extra_create(uuid) from public;
