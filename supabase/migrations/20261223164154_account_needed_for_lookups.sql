-- People without an active account in the app get no answer from functions about organizations and shipments.
-- me_role() is null for them, and "null not in (...)" is neither true nor false, so a refusal can be skipped.
-- Two functions answered them, two others of the same form are made safe too. Only the check changes, in place, and the
-- migration stops when it does not find it.
-- Undo: replace the coalesce(...) forms below by the originals beside them, with the same loop.
do $$
declare c record; src text; changed text;
begin
  for c in select * from (values
    ('fn_stakeholder_lookup', 'if public.me_role() not in (', 'if coalesce(public.me_role()::text, '''') not in ('),
    ('fn_stakeholder_create_or_link_for', 'if public.me_role() not in (', 'if coalesce(public.me_role()::text, '''') not in ('),
    ('fn_shipment_party_candidates', 'public.me_role() = ''logistics_manager''', 'coalesce(public.me_role() = ''logistics_manager'', false)'),
    ('fn_shipment_add_party', 'public.me_role() = ''logistics_manager''', 'coalesce(public.me_role() = ''logistics_manager'', false)')
  ) v (fn, old, new) loop
    select pg_get_functiondef(p.oid) into strict src from pg_proc p
      where p.pronamespace = 'public'::regnamespace and p.proname = c.fn;
    changed := replace(src, c.old, c.new);
    if changed = src or position(c.new in src) > 0 then raise exception 'The check of % is not as expected', c.fn; end if;
    execute changed;
  end loop;
end $$;
