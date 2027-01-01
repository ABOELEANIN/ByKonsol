-- Only a vendor or a customer in Egypt must say whether it is on the mainland or in a zone (docs/adr/0084). A logistics provider, a customs broker or a bank
-- only gives a service, so its place decides nothing. When it becomes a vendor or customer later, the booking asks for it.
set local lock_timeout = '3s';
do $do$
declare d text := pg_get_functiondef('public.fn_pv2_save_partner(jsonb)'::regprocedure); a text := $a$if v_cnt = 'EG' and coalesce(p->>'via','') = ''$a$;
begin
  if (length(d) - length(replace(d, a, ''))) <> length(a) then raise exception 'fn_pv2_save_partner was changed'; end if;
  execute replace(d, a, $b$if v_cnt = 'EG' and (v_roles = '{}' or v_roles && array['VND', 'CUS']) and coalesce(p->>'via','') = ''$b$);
end $do$;
select public.fn_app_change_note('External Organizations', 'A new external organization in Egypt has to say whether it is on the mainland or in a zone only when it is a vendor or a customer. Logistics providers, customs brokers, banks and the other service roles are not asked. When one of them becomes a vendor or customer later, the booking asks for its place.');
