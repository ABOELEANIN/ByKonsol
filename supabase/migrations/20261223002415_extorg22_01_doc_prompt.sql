-- The nightly documentation writer calls people outside a client "External Admins and users of External Organizations".
do $$
declare d text := pg_get_functiondef('public.fn_app_doc_watch_send(integer)'::regprocedure);
begin
  d := replace(d, 'stakeholder admins and users',
    'External Admins and users of External Organizations; an External Organization is an organization that is not a client of the portal, never call it a stakeholder or a partner');
  execute d;
end $$;
