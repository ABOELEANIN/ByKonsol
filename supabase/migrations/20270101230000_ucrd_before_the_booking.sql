set local lock_timeout = '3s';
-- The UCRD of an export: the exporter's tax number on the booking request, a status, a new request after a change, and the papers that follow it at the port (docs/adr/0100).

create function pg_temp.patch(p_fn regproc, p_old text, p_new text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_fn);
begin
  if strpos(v, p_old) = 0 then raise exception 'The part to change is not in %', p_fn; end if;
  execute replace(v, p_old, p_new);
end $$;

-- 1. The status of the number ----------------------------------------------------------------------------------------------------------

create table ops.shipment_ucrd (shipment_id uuid primary key references public.shipments (id) on delete cascade, tenant_id uuid not null references core.organizations (organization_id), status text not null check (status in ('REQUESTED', 'WAITS_APPROVAL', 'ISSUED', 'CANCELLED')),
  status_on date not null default public.fn_today(), last_no text check (last_no ~ '^[0-9]{19}$'), changed_by uuid, updated_at timestamptz not null default now());
comment on table ops.shipment_ucrd is '[Status of the UCRD|Logistics|shipment_id|status,status_on,last_no] How far the UCRD number of an export is: requested, waits for the approval of an authority, issued or cancelled. The number itself is in ops.shipment_reference.';
comment on column ops.shipment_ucrd.status_on is 'The day of this status';
comment on column ops.shipment_ucrd.last_no is 'The number that was issued last; it stays here when the number is cancelled';
create index ix_shipment_ucrd_tenant on ops.shipment_ucrd (tenant_id);
alter table ops.shipment_ucrd enable row level security;
revoke all on ops.shipment_ucrd from public, anon, authenticated;
grant select on ops.shipment_ucrd to authenticated;
create policy tenant_read on ops.shipment_ucrd for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) or tenant_id = any (coalesce((select public.fn_director_companies()), '{}'::uuid[])));
select audit.fn_attach('ops.shipment_ucrd'::regclass);

alter table ops.booking add column ucrd_sent text, add column tax_sent text;
comment on column ops.booking.ucrd_sent is 'The UCRD number that stood on the request';
comment on column ops.booking.tax_sent is 'The tax number of the exporter that stood on the request';

-- the nine digits of the Egyptian tax number; empty when the profile has none
create function core.fn_tax_digits(p_organization uuid) returns text language sql stable security definer set search_path to '' as $$
  select x.no from (select regexp_replace(coalesce(core.org_tax(p_organization), ''), '[^0-9]', '', 'g') as no) x where x.no ~ '^[0-9]{9}$'
$$;
revoke all on function core.fn_tax_digits(uuid) from public, anon, authenticated;

create or replace function ops.fn_booking_ucrd(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('no', n.no, 'tax', core.fn_tax_digits(s.tenant_id), 'status', u.status, 'status_on', u.status_on,
    -- the carrier cannot change these two on a request that it has
    'again', coalesce((select b.ucrd_sent is distinct from n.no or b.tax_sent is distinct from core.fn_tax_digits(s.tenant_id) from ops.booking b where b.shipment_id = s.id and b.ucrd_sent is not null), false))
  from public.shipments s join public.modules m on m.id = s.module_id join core.organizations t on t.organization_id = s.tenant_id left join ops.shipment_ucrd u on u.shipment_id = s.id
    cross join lateral (select coalesce((select r.ref_value from ops.shipment_reference r where r.shipment_id = s.id and r.ref_type = 'UCR' and r.ref_value ~ '^[0-9]{19}$'),
      (select d.ucr_no from cst.declaration d where d.shipment_id = s.id and d.status <> 'CANCELLED' and d.ucr_no ~ '^[0-9]{19}$' order by d.created_at desc limit 1)) as no) n
  where s.id = p_shipment and m.code::text = 'FOU' and coalesce(left(s.port_of_loading, 2), t.country_code::text) = 'EG'
$$;

select pg_temp.patch('public.fn_booking_send', $a$'Fill in the UCRD number before the booking is requested' using errcode = 'BKORD'; end if;$a$, $b$'Fill in the UCRD number before the booking is requested' using errcode = 'BKORD'; end if;
  if ops.fn_booking_ucrd(s.id) @> '{"tax": null}' then raise exception 'The carrier asks for the tax number of the exporter, 9 digits. Enter it in the profile of the organization first.' using errcode = 'BKORD'; end if;$b$);
select pg_temp.patch('public.fn_booking_send', $a$  -- a new request has a new answer$a$, $b$  update ops.booking b set ucrd_sent = u.v ->> 'no', tax_sent = case when u.v ->> 'no' is not null then u.v ->> 'tax' end from (select ops.fn_booking_ucrd(s.id) as v) u where b.shipment_id = s.id;
  -- a new request has a new answer$b$);

-- the number arrived: it is issued
select pg_temp.patch('public.fn_booking_ucrd_save', $a$  -- a declaration that was not sent$a$, $b$  insert into ops.shipment_ucrd as u (shipment_id, tenant_id, status, last_no, changed_by) values (s.id, s.tenant_id, 'ISSUED', v_no, auth.uid())
    on conflict (shipment_id) do update set status = 'ISSUED', status_on = public.fn_today(), last_no = excluded.last_no, changed_by = excluded.changed_by, updated_at = now() where (u.status, u.last_no) is distinct from ('ISSUED', excluded.last_no);
  -- a declaration that was not sent$b$);

create function public.fn_booking_ucrd_status(p_shipment uuid, p_status text) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_booking_mine(p_shipment); v jsonb := ops.fn_booking_ucrd(p_shipment); v_no text := v ->> 'no';
begin
  if v is null then raise exception 'This shipment has no UCRD number' using errcode = 'BKORD'; end if;
  if p_status is null or p_status not in ('REQUESTED', 'WAITS_APPROVAL', 'CANCELLED') then raise exception 'Choose a status of the list' using errcode = 'BKORD'; end if;
  if p_status = 'CANCELLED' then
    if v_no is null then raise exception 'There is no UCRD number to cancel' using errcode = 'BKORD'; end if;
    if exists (select 1 from cst.declaration d where d.shipment_id = s.id and d.ucr_no = v_no and d.status not in ('DRAFT', 'CANCELLED')) then raise exception 'This number is on a declaration that customs has already. The declaration is cancelled first.' using errcode = 'BKORD'; end if;
    delete from ops.shipment_reference r where r.shipment_id = s.id and r.ref_type = 'UCR';
    update cst.declaration d set ucr_no = null where d.shipment_id = s.id and d.status = 'DRAFT' and d.ucr_no = v_no;
  elsif v_no is not null then raise exception 'This shipment has its UCRD number already' using errcode = 'BKORD'; end if;
  insert into ops.shipment_ucrd as u (shipment_id, tenant_id, status, last_no, changed_by) values (s.id, s.tenant_id, p_status, v_no, auth.uid())
    on conflict (shipment_id) do update set status = excluded.status, status_on = excluded.status_on, last_no = coalesce(excluded.last_no, u.last_no), changed_by = excluded.changed_by, updated_at = now() where u.status <> excluded.status;
  return public.fn_shipment_booking(s.id);
end $$;
revoke all on function public.fn_booking_ucrd_status(uuid, text) from public, anon;
grant execute on function public.fn_booking_ucrd_status(uuid, text) to authenticated;

-- 2. What follows the number at the port ------------------------------------------------------------------------------------------------

create table cst.export_system_port (unl_code text primary key check (unl_code ~ '^[A-Z]{2}[A-Z0-9]{3}$'), since date not null);
comment on table cst.export_system_port is '[Ports of the new export system|Customs|unl_code|since] The ports where the full export cycle of Nafeza runs. Only there the customs file of an export asks for the papers that follow the UCRD.';
comment on column cst.export_system_port.since is 'The day since the system runs there';
insert into cst.export_system_port (unl_code, since) values ('EGAIS', '2026-07-18'), ('EGSOK', '2026-07-18');
alter table cst.export_system_port enable row level security;
revoke all on cst.export_system_port from public, anon, authenticated;
grant select on cst.export_system_port to authenticated;
create policy "everyone reads" on cst.export_system_port for select to authenticated using (true);
select audit.fn_attach('cst.export_system_port'::regclass);

alter table cst.file_step add column at_ports boolean not null default false;
comment on column cst.file_step.at_ports is 'Asked only where the new export system runs (cst.export_system_port)';
insert into cst.file_step (code, sort, kind, stage, routes, only_when, who, source, at_ports)
  select v.code, v.sort, 'DOC', 'DECLARE', (select t.routes from cst.file_step t where t.code = 'SHIP_PERMIT'), true, 'LOGISTICS', 'EG-EXPORT-SYSTEM', true from (values ('EMPTY_PERMIT', 23), ('STOWAGE', 23), ('NUMBER_FORTY_SIX', 23)) v (code, sort);

-- the lines that belong to the port of loading: they come with the port and go with it, unless somebody wrote on them
create function cst.fn_port_steps(p_file uuid) returns void language plpgsql security definer set search_path to '' as $$
declare f cst.customs_file; v_runs boolean;
begin
  select * into f from cst.customs_file c where c.id = p_file;
  v_runs := exists (select 1 from public.shipments s join public.modules m on m.id = s.module_id join cst.export_system_port p on p.unl_code = left(s.port_of_loading, 5) where s.id = f.shipment_id and m.code::text = 'FOU' and p.since <= public.fn_today());
  if f.closed_at is not null or f.route is null then return; end if;
  if v_runs then
    insert into cst.customs_file_item (file_id, tenant_id, step) select f.id, f.tenant_id, t.code from cst.file_step t where t.at_ports and f.route = any (t.routes) on conflict (file_id, step) do nothing;
  else
    delete from cst.customs_file_item i using cst.file_step t where i.file_id = f.id and t.code = i.step and t.at_ports and i.status = 'OPEN' and i.reference is null and i.note is null;
  end if;
end $$;
create function cst.trg_port_steps() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  perform cst.fn_port_steps(f.id) from cst.customs_file f where f.shipment_id = new.id;
  return null;
end $$;
revoke all on function cst.fn_port_steps(uuid), cst.trg_port_steps() from public, anon, authenticated;
create trigger trg_92_port_steps after update of port_of_loading on public.shipments for each row when (new.port_of_loading is distinct from old.port_of_loading) execute function cst.trg_port_steps();
select pg_temp.patch('public.fn_file_choose', $a$from cst.file_step t where r.code = any (t.routes) on conflict$a$, $b$from cst.file_step t where r.code = any (t.routes) and not t.at_ports on conflict$b$);
select pg_temp.patch('public.fn_file_choose', $a$  perform cst.fn_zone_permit_ticks(f.id);$a$, $b$  perform cst.fn_port_steps(f.id);
  perform cst.fn_zone_permit_ticks(f.id);$b$);

select public.fn_app_change_note('logistics', 'The UCRD number of an export has a status on the page of the shipment, STEP 4: requested, waits for an approval, issued or cancelled. The booking request carries the 9-digit tax number of the exporter; without it the request is not sent. When the UCRD number or the tax number changes after the request, the app warns and asks for a new booking request. At ports where the new export system runs, so far Ain Sokhna, the customs file also asks for the empty container permit, the stowage list and number 46.');
