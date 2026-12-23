-- The AI safety check of a process: without an AI key (or the address of the app, or the key between the two) nobody checks the
-- text. Until now the box said "safe". Now it takes the NO path and the Logistics Managers of the organization get a message.
-- A box whose AI check was switched off on purpose ("ai_check": false) is decided earlier in the function and stays as it is.
-- Undo: put public.fn_flow_enter_ext back as it is in baseline.sql.
set local lock_timeout = '3s';
do $patch$
declare
  src text := pg_get_functiondef('public.fn_flow_enter_ext(uuid,uuid)'::regprocedure);
  old_when text := 'if k is null or app is null then';
  old_guard text := $old$perform public.fn_flow_set_var(p_ship, outk, jsonb_build_object('safe', true, 'checked', 'built-in checks only'));
      perform public.fn_flow_finish(p_ship, p_node, 'YES');$old$;
  new_guard text := $new$hit := 'The AI could not check this text: no AI service is connected';
      perform public.fn_flow_set_var(p_ship, outk, jsonb_build_object('safe', false, 'reason', hit));
      update public.shipment_flow set data = data || jsonb_build_object('output', jsonb_build_object('safe', false, 'reason', hit, 'not_connected', true)) where shipment_id = p_ship and node_id = p_node;
      if not sh.is_test then
        insert into public.workflow_notifications(tenant_id, shipment_id, node_id, title, message, user_ids)
        values (sh.tenant_id, p_ship, p_node, 'Safety check not done · ' || sh.reference,
          hit || ', so the process took the NO path. Open the shipment and check the text yourself.',
          coalesce((select array_agg(id) from public.users where tenant_id = sh.tenant_id and portal_role = 'logistics_manager' and is_active and removed_at is null), '{}'));
      end if;
      perform public.fn_flow_finish(p_ship, p_node, 'NO');$new$;
begin
  if (length(src) - length(replace(src, old_when, ''))) / length(old_when) <> 1
    or (length(src) - length(replace(src, old_guard, ''))) / length(old_guard) <> 1 then
    raise exception 'public.fn_flow_enter_ext is not the version this change was written for';
  end if;
  execute replace(replace(src, old_when, 'if k is null or nullif(btrim(app), '''') is null or sec is null then'), old_guard, new_guard);
end $patch$;
