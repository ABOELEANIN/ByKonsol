-- One person at a time edits an order (owner, 22 Dec 2026): who opens it first holds it, everybody else can only read it until
-- that person saves, closes, or has been away for 3 minutes. The screen says every 30 seconds that it is still open.
-- The trigger is the rule: it refuses saving, cancelling and importing over an order that another person holds.
set local lock_timeout = '3s';

create table public.order_edit_locks (
  order_id uuid primary key,
  order_kind text not null check (order_kind in ('PO', 'SO')),
  tenant_id uuid not null,
  user_id uuid not null,
  token uuid not null,
  opened_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  closed_at timestamptz
);
comment on table public.order_edit_locks is 'Who has a purchase or sales order open for editing: one row per order, the last person who opened it. Held while closed_at is empty and seen_at is less than 3 minutes ago. Used by public.fn_order_edit_*';
comment on column public.order_edit_locks.order_id is 'public.purchase_orders.id or public.sales_orders.id, depending on order_kind';
comment on column public.order_edit_locks.token is 'The screen that holds it: a new one each time the order is opened, so an older tab of the same person stops';
comment on column public.order_edit_locks.seen_at is 'Last time the screen said that the order is still open';
create index ix_order_edit_locks_tenant on public.order_edit_locks (tenant_id, order_kind) where closed_at is null;
alter table public.order_edit_locks enable row level security;
revoke all on public.order_edit_locks from public, anon, authenticated, service_role;

create function public.fn_order_edit_open(p_kind text, p_id uuid) returns jsonb language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_company uuid; v_status text; v_token uuid; v_by record;
begin
  -- the share lock waits for a save that is still being written, so the screen reads the finished order afterwards
  if p_kind = 'PO' then select o.tenant_id, o.status into v_company, v_status from public.purchase_orders o where o.id = p_id for share;
  elsif p_kind = 'SO' then select o.tenant_id, o.status into v_company, v_status from public.sales_orders o where o.id = p_id for share;
  end if;
  if v_company is null or not coalesce(public.fn_can_edit_orders(p_kind, v_company), false) then raise exception 'You cannot change this order'; end if;
  if v_status = 'cancelled' then raise exception 'This order is cancelled'; end if;
  insert into public.order_edit_locks as l (order_id, order_kind, tenant_id, user_id, token)
  values (p_id, p_kind, v_company, auth.uid(), gen_random_uuid())
  on conflict (order_id) do update set user_id = excluded.user_id, token = excluded.token, opened_at = now(), seen_at = now(), closed_at = null
    where l.user_id = excluded.user_id or l.closed_at is not null or l.seen_at < now() - interval '3 minutes'
  returning l.token into v_token;
  if v_token is not null then return jsonb_build_object('token', v_token); end if;
  select u.full_name, l.opened_at into v_by from public.order_edit_locks l left join public.users u on u.id = l.user_id where l.order_id = p_id;
  return jsonb_build_object('name', coalesce(v_by.full_name, ''), 'opened_at', v_by.opened_at);
end $$;
comment on function public.fn_order_edit_open(text, uuid) is 'Opens an order for editing: {token} for the first person, {name, opened_at} of the person who holds it for everybody else';

create function public.fn_order_edit_keep(p_id uuid, p_token uuid) returns boolean language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
begin
  update public.order_edit_locks set seen_at = now() where order_id = p_id and token = p_token and user_id = auth.uid() and closed_at is null;
  return found;
end $$;
comment on function public.fn_order_edit_keep(uuid, uuid) is 'The screen still has the order open. False when it lost it: another person opened or changed the order in the meantime';

create function public.fn_order_edit_close(p_id uuid, p_token uuid) returns void language sql security definer set search_path = pg_catalog, pg_temp as $$
  update public.order_edit_locks set closed_at = now() where order_id = p_id and token = p_token and user_id = auth.uid() and closed_at is null;
$$;
comment on function public.fn_order_edit_close(uuid, uuid) is 'The order is saved or closed without saving: the next person can edit it';

create function public.fn_order_editors(p_kind text, p_company uuid default null) returns table (order_id uuid, name text, opened_at timestamptz)
language sql stable security definer set search_path = pg_catalog, pg_temp as $$
  select l.order_id, coalesce(u.full_name, ''), l.opened_at from public.order_edit_locks l left join public.users u on u.id = l.user_id
  where l.tenant_id = coalesce(p_company, public.current_tenant_id()) and l.order_kind = p_kind and l.user_id <> auth.uid()
    and l.closed_at is null and l.seen_at >= now() - interval '3 minutes' and coalesce(public.fn_can_edit_orders(p_kind, p_company), false);
$$;
comment on function public.fn_order_editors(text, uuid) is 'The orders of an organization that another person is editing now, for people who may edit them too';

create function public.trg_order_edit_lock() returns trigger language plpgsql security definer set search_path = pg_catalog, pg_temp as $$
declare v_name text;
begin
  if auth.uid() is null then return new; end if;
  select coalesce(u.full_name, '') into v_name from public.order_edit_locks l left join public.users u on u.id = l.user_id
  where l.order_id = old.id and l.user_id <> auth.uid() and l.closed_at is null and l.seen_at >= now() - interval '3 minutes';
  if found then raise exception '% · % · Editing this order right now, try again later', old.order_no, v_name; end if;
  -- a person who was away too long does not come back over this change
  update public.order_edit_locks set closed_at = now() where order_id = old.id and user_id <> auth.uid() and closed_at is null;
  return new;
end $$;
comment on function public.trg_order_edit_lock() is 'Refuses a change by hand (updated_by is set) to an order that another person holds. Partner approval and other automatic changes go through';

-- "of updated_by": public.fn_save_orders and public.fn_set_order_cancelled set it, automatic changes do not
create trigger trg_00_edit_lock before update of updated_by on public.purchase_orders for each row execute function public.trg_order_edit_lock();
create trigger trg_00_edit_lock before update of updated_by on public.sales_orders for each row execute function public.trg_order_edit_lock();

revoke all on function public.fn_order_edit_open(text, uuid), public.fn_order_edit_keep(uuid, uuid), public.fn_order_edit_close(uuid, uuid),
  public.fn_order_editors(text, uuid), public.trg_order_edit_lock() from public, anon, authenticated;
grant execute on function public.fn_order_edit_open(text, uuid), public.fn_order_edit_keep(uuid, uuid), public.fn_order_edit_close(uuid, uuid),
  public.fn_order_editors(text, uuid) to authenticated;
