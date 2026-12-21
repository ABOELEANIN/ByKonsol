-- Found by the customs test (review findings, step 5): an organization that became a portal client later, also one that
-- registered itself, had no row in public.tenants. It could not switch modules on, and a partner that wanted to connect was
-- told that it does not use the portal. The row is now made with the role, and the missing ones are added.
set local lock_timeout = '3s';

create function core.trg_org_role_tenant() returns trigger
language plpgsql security definer set search_path = '' as $fn$
begin
  if new.active and new.role in ('PCL', 'PLT') then
    insert into public.tenants (id) select o.company_id from core.organizations o where o.org_uid = new.org_uid
    on conflict (id) do nothing;
  end if;
  return null;
end $fn$;
revoke all on function core.trg_org_role_tenant() from public, anon, authenticated;

create trigger trg_30_tenant_row after insert or update of role, active on core.org_role
  for each row execute function core.trg_org_role_tenant();

insert into public.tenants (id)
select o.company_id from core.organizations o
where exists (select 1 from core.org_role r where r.org_uid = o.org_uid and r.role in ('PCL', 'PLT') and r.active)
on conflict (id) do nothing;

select public.fn_app_change_note('Organizations', 'Every organization that uses the portal, also a newly registered one, can switch modules on and receive connection requests.');
