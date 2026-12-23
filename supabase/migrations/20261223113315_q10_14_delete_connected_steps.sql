-- A phase with two or more connected steps could not be deleted: "Both ends must be in the same template".
-- When several boxes of a workflow go in one change, the lines of a box that is already gone are cleared only at the
-- end. The gap must be closed with lines whose two boxes are both still there.
set local lock_timeout = '3s';
create or replace function public.trg_workflow_nodes_reconnect()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare nxt uuid;
begin
  if not exists (select 1 from public.templates where id = old.template_id) then return old; end if;
  select e.to_node into nxt from public.workflow_edges e join public.workflow_nodes n on n.id = e.to_node
   where e.from_node = old.id order by (e.branch = 'YES') desc nulls last, e.created_at limit 1;
  if old.kind not in ('CONDITION','DECISION') and (
       select count(*) from public.workflow_edges e join public.workflow_nodes n on n.id = e.to_node
        where e.from_node = old.id) <> 1 then
    nxt := null;
  end if;
  if nxt is not null then
    insert into public.workflow_edges(template_id, from_node, to_node, branch)
    select e.template_id, e.from_node, nxt, e.branch
      from public.workflow_edges e join public.workflow_nodes n on n.id = e.from_node
     where e.to_node = old.id and e.from_node <> nxt
       and not exists (select 1 from public.workflow_edges x where x.from_node = e.from_node
                          and coalesce(x.branch,'') = coalesce(e.branch,'') and x.to_node = nxt);
  end if;
  return old;
end $function$;
