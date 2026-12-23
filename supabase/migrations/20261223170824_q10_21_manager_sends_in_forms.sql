-- A Logistics Manager may send in the form of every step of the own organization, also of one that is assigned to no department there
-- (owner's decision, 23 Dec 2026). The page of a step already offers it, and public.fn_set_my_step_status has the same rule.
-- The files of such a form can be added, and what was sent in can be read (public.can_act_on_shipment_step).
-- Only the one condition is replaced, so the rest of the function stays exactly as it is.
set local lock_timeout = '3s';

do $do$
declare
  f constant regprocedure := 'public.fn_submit_record(uuid,jsonb)';
  def constant text := pg_get_functiondef(f);
  old constant text := 'or public.fn_step_routed_to(ss.id, public.fn_me())) then';
  new constant text := 'or public.fn_step_routed_to(ss.id, public.fn_me())
          or (ss.tenant_id = public.current_tenant_id() and public.me_role() = ''logistics_manager'')) then';
begin
  if position('me_role()' in def) > 0 then return; end if;
  if (length(def) - length(replace(def, old, ''))) / length(old) <> 1 then
    raise exception 'public.fn_submit_record is not the version this change was written for';
  end if;
  execute replace(def, old, new);
end $do$;

create or replace function public.can_act_on_shipment_step(p_ss uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists (select 1 from public.shipment_steps ss where ss.id = p_ss
                 and (public.can_act_on_step(ss.step_id) or ss.assigned_to = public.fn_me() or public.fn_step_routed_to(ss.id, public.fn_me())
                      or (ss.tenant_id = public.current_tenant_id() and public.me_role() = 'logistics_manager')))
$function$;
