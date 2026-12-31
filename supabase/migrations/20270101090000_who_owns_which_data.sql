set local lock_timeout = '3s';
-- Release 20 (docs/adr/0087): who owns which data. Logistics owns the shipment and its papers, Customs owns the declaration and
-- decides on the numbers and the tariff codes. A manager does both. An organization switches the lock on when it has its people.

alter table cst.compliance_setting add column customs_only boolean not null default false, add column customs_only_since timestamptz;

create table cst.data_check (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references core.organizations (organization_id),
  kind text not null check (kind in ('INVOICE', 'PACKING', 'TRANSPORT', 'ACID', 'UCRD', 'HS')),
  subject text not null check (length(subject) between 1 and 300),
  ok boolean not null, why text check (length(why) <= 1000), print text not null,
  checked_by uuid default auth.uid(), checked_at timestamptz not null default now(),
  check (ok or why is not null), unique (tenant_id, kind, subject)
);
comment on table cst.data_check is '[Data checked by Customs|Customs|kind,subject|ok,why,checked_at] What the customs team confirmed or sent back: invoices, packing lists, transport documents, ACID and UCRD numbers and HS codes. A confirmation ends when the data changes.';
alter table cst.data_check enable row level security;
revoke all on cst.data_check from public, anon, authenticated;
grant select on cst.data_check to authenticated;
select audit.fn_attach('cst.data_check');
create policy tenant_read on cst.data_check for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()));
create policy "managers: read" on cst.data_check as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on cst.data_check as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));

/* Whether only customs people change customs data in this organization */
create function ops.fn_customs_only(p_tenant uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select public.fn_module_on(p_tenant, 'CST') and exists (select 1 from cst.compliance_setting c where c.tenant_id = p_tenant and c.customs_only)
$$;
/* One person who prepares customs work, and somebody else who can approve it: a customs manager, the LM or the LD */
create function ops.fn_customs_people(p_tenant uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select exists (select 1 from (select distinct g.user_id from ops.work_role_grant g where g.tenant_id = p_tenant and g.ended_at is null) a
    where ops.fn_work_level(p_tenant, a.user_id, 'DUTY') >= 2 and (
      exists (select 1 from ops.fn_role_approvers(p_tenant) b where b.area = 'DUTY' and b.user_id <> a.user_id)
      or exists (select 1 from public.users u where u.is_active and u.removed_at is null and u.id <> a.user_id and (u.tenant_id = p_tenant and u.portal_role = 'logistics_manager'
        or u.portal_role = 'logistics_director' and exists (select 1 from public.director_organizations d where d.user_id = u.id and d.tenant_id = p_tenant and d.ended_at is null)))))
$$;
create function public.fn_customs_only_save(p_on boolean) returns void language plpgsql security definer set search_path to '' as $$
declare v_t uuid := ops.fn_roles_tenant();
begin
  if p_on is null then raise exception 'Choose yes or no'; end if;
  if p_on and not public.fn_module_on(v_t, 'CST') then raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.'; end if;
  if p_on and not ops.fn_customs_people(v_t) then raise exception 'First give one person a work role that prepares customs work. Another person has to be able to approve it.'; end if;
  insert into cst.compliance_setting as c (tenant_id, customs_only, customs_only_since) values (v_t, p_on, case when p_on then now() end)
    on conflict (tenant_id) do update set customs_only = excluded.customs_only, customs_only_since = excluded.customs_only_since, updated_at = now() where c.customs_only is distinct from excluded.customs_only;
end $$;

/* What Customs checks of one shipment, as it is now. The print changes with the data, so an old confirmation does not count any more. */
create function cst.fn_checkable(p_shipment uuid) returns table (kind text, subject text, title text, detail text, print text)
language sql stable security definer set search_path to '' as $$
  select 'INVOICE', i.id::text, i.invoice_no, nullif(concat_ws(' · ', ops.fn_invoice_org_name(i.tenant_id, case i.direction when 'SALE' then i.buyer_org_uid else i.seller_org_uid end), i.invoice_date, trim_scale(l.value) || ' ' || i.currency), ''),
      md5(concat_ws('|', i.direction, i.invoice_no, i.invoice_date, i.seller_org_uid, i.buyer_org_uid, i.currency, i.incoterm, l.lines))
    from ops.commercial_invoice i cross join lateral (select sum(x.line_value) as value, string_agg(concat_ws('~', x.line_no, x.item_code, x.description, x.hs_code, x.origin_country, trim_scale(x.quantity), x.uom, trim_scale(x.unit_price), trim_scale(x.line_value), trim_scale(x.net_kg), trim_scale(x.gross_kg)), '|' order by x.line_no, x.id) as lines
      from ops.commercial_invoice_line x where x.invoice_id = i.id) l where i.shipment_id = p_shipment
  union all
  select 'PACKING', p_shipment::text, null, string_agg(trim_scale(x.quantity) || ' ' || coalesce(x.uom, ''), ', ' order by x.created_at, x.id), md5(string_agg(concat_ws('~', x.id, trim_scale(x.quantity), x.uom, trim_scale(x.gross_kg), trim_scale(x.volume_m3)), '|' order by x.created_at, x.id))
    from ops.shipment_line x where x.shipment_id = p_shipment having count(*) > 0
  union all
  select 'TRANSPORT', b.id::text, b.draft_name, b.type, md5(concat_ws('|', b.type, b.level, b.draft_path, b.draft_no)) from ops.booking_bill b where b.shipment_id = p_shipment and b.draft_path is not null
  union all
  select 'ACID', a.id::text, a.acid_no, null, md5(a.acid_no) from cst.acid a where a.shipment_id = p_shipment
  union all
  select 'UCRD', r.shipment_id::text, r.ref_value, null, md5(r.ref_value) from ops.shipment_reference r where r.shipment_id = p_shipment and r.ref_type = 'UCR'
  union all
  select 'HS', g.organization_uid::text || ' ' || g.item_code, g.item_code, g.hs_code, md5(coalesce(g.hs_code, '')) from goods_services.goods_services g
    where not g.is_service and (g.organization_uid, g.item_code) in (select core.tenant_org(s.tenant_id), l.item_code from public.shipments s join ops.shipment_line x on x.shipment_id = s.id cross join lateral ops.fn_order_lines(array[ops.fn_line_order(x)]) l where s.id = p_shipment)
$$;
create function cst.fn_checks_of(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('kind', c.kind, 'subject', c.subject, 'title', c.title, 'detail', c.detail, 'print', c.print, 'why', case when d.print = c.print then d.why end, 'by', u.full_name, 'on', d.checked_at::date,
      'state', case when d.id is null then 'OPEN' when d.print <> c.print then 'CHANGED' when d.ok then 'OK' else 'BACK' end)
    order by array_position(array['INVOICE', 'PACKING', 'TRANSPORT', 'ACID', 'UCRD', 'HS'], c.kind), c.title, c.subject), '[]')
  from public.shipments s cross join lateral cst.fn_checkable(s.id) c left join cst.data_check d on d.tenant_id = s.tenant_id and d.kind = c.kind and d.subject = c.subject left join public.users u on u.id = d.checked_by
  where s.id = p_shipment
$$;

/* Customs confirms, or sends back with a reason. For an HS code Customs can also decide another one. */
create function public.fn_data_check_save(p jsonb) returns void language plpgsql security definer set search_path to '' as $$
declare f cst.customs_file; c record; v_ok boolean := (p ->> 'ok')::boolean; v_why text := nullif(btrim(p ->> 'why'), ''); v_hs text := nullif(regexp_replace(coalesce(p ->> 'hs', ''), '[^0-9]', '', 'g'), ''); v_ref text; v_who uuid[];
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'id', 'PREPARE');
  if v_ok is null then raise exception 'Choose yes or no'; end if;
  if not v_ok and v_why is null then raise exception 'Enter the reason'; end if;
  select * into c from cst.fn_checkable(f.shipment_id) x where x.kind = p ->> 'kind' and x.subject = p ->> 'subject';
  if c.kind is null then raise exception 'This was not found on the shipment any more. Open the file again.'; end if;
  if c.kind = 'HS' and v_ok and v_hs is distinct from nullif(c.detail, '') and v_hs is not null then
    if not exists (select 1 from md.hsc h where regexp_replace(h.hsc_code, '[^0-9]', '', 'g') = v_hs) then raise exception 'This HS code is not in the list of HS codes'; end if;
    perform set_config('cst.hs_decided', 'yes', true);
    update goods_services.goods_services g set hs_code = v_hs, updated_at = now() where g.organization_uid::text || ' ' || g.item_code = c.subject and g.organization_uid = core.tenant_org(f.tenant_id);
    perform set_config('cst.hs_decided', '', true);
    select * into c from cst.fn_checkable(f.shipment_id) x where x.kind = 'HS' and x.subject = p ->> 'subject';
  end if;
  if v_ok and c.kind = 'HS' and coalesce(c.detail, '') = '' then raise exception 'Enter the HS code'; end if;
  if p ? 'print' and p ->> 'print' <> c.print and c.kind <> 'HS' then raise exception 'Somebody changed this in the meantime. Open the file again.'; end if;
  insert into cst.data_check as d (tenant_id, kind, subject, ok, why, print) values (f.tenant_id, c.kind, c.subject, v_ok, case when v_ok then null else left(v_why, 1000) end, c.print)
    on conflict (tenant_id, kind, subject) do update set ok = excluded.ok, why = excluded.why, print = excluded.print, checked_by = auth.uid(), checked_at = now();
  if not v_ok then
    select s.reference into v_ref from public.shipments s where s.id = f.shipment_id;
    if c.kind = 'INVOICE' then select array[i.created_by] into v_who from ops.commercial_invoice i where i.id = c.subject::uuid and i.created_by is not null; end if;
    perform cst.fn_tell(f.tenant_id, v_who, 'Customs sent data of a shipment back', concat_ws(' · ', v_ref, c.title, v_why), '/shipments/' || f.shipment_id);
  end if;
end $$;

/* For the page of the shipment: what Customs sent back and nobody corrected yet */
create function public.fn_shipment_sent_back(p_shipment uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
declare s public.shipments;
begin
  select * into s from public.shipments x where x.id = p_shipment;
  if s.id is null or not (public.is_platform_admin() or s.tenant_id = public.current_tenant_id() or s.tenant_id = any (coalesce(public.fn_director_companies(), '{}'))) or public.fn_shipment_module_off(p_shipment) or not public.fn_has_work() or not public.fn_module_on(s.tenant_id, 'CST') then return '[]'; end if;
  return coalesce((select jsonb_agg(c) from jsonb_array_elements(cst.fn_checks_of(s.id)) c where c ->> 'state' = 'BACK'), '[]');
end $$;

create function cst.fn_confirmed(p_tenant uuid, p_kind text, p_subject text, p_value text) returns boolean language sql stable security definer set search_path to '' as $$
  select public.fn_module_on(p_tenant, 'CST') and exists (select 1 from cst.data_check d where d.tenant_id = p_tenant and d.kind = p_kind and d.subject = p_subject and d.ok and d.print = md5(coalesce(p_value, '')))
$$;
/* A number or a code that Customs confirmed: from then on only Customs changes it. Work of the program itself has no person. */
create function cst.trg_confirmed_stays() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_hit boolean := false;
begin
  if auth.uid() is null or ops.fn_may('DUTY', 'PREPARE') then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_table_name = 'acid' then
    if tg_op = 'DELETE' or new.acid_no is distinct from old.acid_no or new.shipment_id is distinct from old.shipment_id then v_hit := cst.fn_confirmed(old.tenant_id, 'ACID', old.id::text, old.acid_no); end if;
  elsif old.ref_type = 'UCR' then
    if tg_op = 'DELETE' or new.ref_value is distinct from old.ref_value then v_hit := cst.fn_confirmed(old.tenant_id, 'UCRD', old.shipment_id::text, old.ref_value); end if;
  end if;
  if v_hit then raise exception 'Customs confirmed this number. Only the customs team can change it now.' using errcode = 'BKORD'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger trg_05_confirmed_stays before update or delete on cst.acid for each row execute function cst.trg_confirmed_stays();
create trigger trg_05_confirmed_stays before update or delete on ops.shipment_reference for each row execute function cst.trg_confirmed_stays();
create function cst.trg_confirmed_hs_stays() returns trigger language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is not null and coalesce(current_setting('cst.hs_decided', true), '') = '' and not ops.fn_may('DUTY', 'PREPARE')
    and exists (select 1 from cst.data_check d where d.kind = 'HS' and d.subject = old.organization_uid::text || ' ' || old.item_code and core.tenant_org(d.tenant_id) = old.organization_uid and cst.fn_confirmed(d.tenant_id, 'HS', d.subject, old.hs_code)) then
    raise exception 'Customs confirmed this HS code. Only the customs team can change it now.' using errcode = 'BKORD'; end if;
  return new;
end $$;
create trigger trg_06_confirmed_hs_stays before update of hs_code on goods_services.goods_services for each row when (old.hs_code is distinct from new.hs_code) execute function cst.trg_confirmed_hs_stays();

/* May this person write customs data here, and may this person write the papers of Logistics? */
create function ops.fn_customs_write(p_tenant uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select not ops.fn_customs_only(p_tenant) or ops.fn_may('DUTY', 'PREPARE')
$$;
create function ops.fn_papers_write(p_tenant uuid) returns boolean language sql stable security definer set search_path to '' as $$
  select not ops.fn_customs_only(p_tenant) or public.fn_is_manager() or not ops.fn_may('DUTY', 'PREPARE') or ops.fn_may('SHIPMENTS|ORDERS|COST', 'PREPARE')
$$;
/* The lock. It asks a person who writes; the program itself goes on with its own work. */
create function cst.trg_customs_people() returns trigger language plpgsql set search_path to '' as $$
declare v_t uuid := case when tg_op = 'DELETE' then old.tenant_id else new.tenant_id end;
begin
  if current_user = 'authenticated' and not ops.fn_customs_write(v_t) then
    raise exception 'Only the customs team can change a declaration. Your Logistics Manager gives the work roles.' using errcode = '42501'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger trg_01_customs_people before insert or update or delete on cst.declaration for each row execute function cst.trg_customs_people();
create trigger trg_01_customs_people before insert or update or delete on cst.declaration_line for each row execute function cst.trg_customs_people();
/* An invoice belongs to Logistics: Customs confirms it or sends it back. Who has a role for both sides, or is a manager, may do both. */
create function ops.trg_logistics_papers() returns trigger language plpgsql set search_path to '' as $$
declare v_t uuid := case when tg_op = 'DELETE' then old.tenant_id else new.tenant_id end;
begin
  if current_user = 'authenticated' and not ops.fn_papers_write(v_t) then
    raise exception 'The invoice belongs to Logistics. Confirm it or send it back in the customs file.' using errcode = '42501'; end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger trg_02_logistics_papers before insert or update or delete on ops.commercial_invoice for each row execute function ops.trg_logistics_papers();
create trigger trg_02_logistics_papers before insert or update or delete on ops.commercial_invoice_line for each row execute function ops.trg_logistics_papers();

/* Before the declaration goes to customs: nothing is sent back, and with the lock on Customs confirmed the numbers */
create function cst.trg_checked_first() returns trigger language plpgsql security definer set search_path to '' as $$
declare v_kinds jsonb;
begin
  if new.shipment_id is null or new.status in ('DRAFT', 'CANCELLED') or (tg_op = 'UPDATE' and old.status not in ('DRAFT', 'CANCELLED')) then return new; end if;
  v_kinds := cst.fn_checks_of(new.shipment_id);
  if exists (select 1 from jsonb_array_elements(v_kinds) c where c ->> 'state' = 'BACK') then raise exception 'Customs sent data of this shipment back. It has to be corrected or confirmed before the declaration goes on.'; end if;
  if ops.fn_customs_only(new.tenant_id) and exists (select 1 from jsonb_array_elements(v_kinds) c where c ->> 'kind' in ('ACID', 'UCRD') and c ->> 'state' <> 'OK') then raise exception 'Confirm the ACID or UCRD number in the customs file of this shipment first. Then the declaration can go on.'; end if;
  return new;
end $$;
create trigger trg_13_checked_first before insert or update of status on cst.declaration for each row execute function cst.trg_checked_first();

/* The costs of a shipment also come from Logistics */
insert into ops.work_right (role_code, area, level) values ('SHIPPING_COORDINATOR', 'COST', 'SEE');

CREATE OR REPLACE FUNCTION public.fn_file_get(p_file uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid; f cst.customs_file; r cst.file_route; x record;
begin
  perform public.fn_need_module('CST');
  v_t := cst.fn_work_tenant('DUTY', 'SEE');
  select * into f from cst.customs_file c where c.id = p_file and c.tenant_id = v_t;
  if f.id is null then raise exception 'This customs file was not found'; end if;
  select * into r from cst.file_route where code = f.route;
  select * into x from cst.fn_file_facts(f.id);
  return jsonb_build_object('state', cst.fn_file_state(f), 'capacity', (select jsonb_build_object('code', c.code, 'purposes', (select coalesce(jsonb_agg(u order by n), '[]') from unnest(c.purposes) with ordinality a (u, n) where left(u, 2) = case m.code::text when 'FIN' then 'IP' else 'EP' end))
      from public.shipments s join public.modules m on m.id = s.module_id join core.trade_capacity c on c.code = s.trade_capacity where s.id = f.shipment_id), 'facts', to_jsonb(x), 'routes', cst.fn_file_routes(f),
    'file', to_jsonb(f) - 'tenant_id' - 'chosen_by' - 'ready_by' - 'closed_by' || jsonb_build_object('reference', (select s.reference from public.shipments s where s.id = f.shipment_id), 'regime', r.regime, 'built', r.built),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'step', i.step, 'kind', t.kind, 'stage', t.stage, 'only_when', t.only_when, 'who', t.who, 'status', i.status, 'reference', i.reference, 'valid_until', i.valid_until,
        'note', i.note, 'by', u.full_name, 'on', i.done_at::date) order by t.sort), '[]') from cst.customs_file_item i join cst.file_step t on t.code = i.step left join public.users u on u.id = i.done_by where i.file_id = f.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'on', e.happened_on, 'reference', e.reference, 'packages', e.packages, 'note', e.note, 'takes_back', e.takes_back, 'by', u.full_name,
        'back', exists (select 1 from cst.customs_file_event b where b.takes_back = e.id)) order by e.id desc), '[]') from cst.customs_file_event e left join public.users u on u.id = e.created_by where e.file_id = f.id),
    'declarations', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'no', d.declaration_no, 'type', d.decl_type, 'regime', d.regime, 'status', d.status, 'fits', r.regime is null or d.regime = r.regime) order by d.created_at, d.id), '[]')
      from cst.declaration d where d.shipment_id = f.shipment_id and d.status <> 'CANCELLED'),
    'rules_changed', f.rules is not null and f.rules -> 'sources' is distinct from cst.fn_file_sources(r.sources),
    'modules', (select jsonb_agg(jsonb_build_object('code', c, 'on', public.fn_module_on(v_t, c), 'applies', c = any (r.modules)) order by n)
      from unnest(array['LCM', 'EDF', 'QIZ', 'COO', 'DRW', 'TAD', 'FZN', 'EZN', 'TMP', 'ICA', 'IDA', 'FNL']) with ordinality m (c, n)),
    'reports', cst.fn_broker_reports(f.shipment_id), 'papers', cst.fn_papers(f.id), 'permit', cst.fn_zone_permit_of(f), 'checks', cst.fn_checks_of(f.shipment_id));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_work_roles()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := ops.fn_roles_tenant();
begin
  return jsonb_build_object(
    'customs_only', (select jsonb_build_object('on', coalesce(max(c.customs_only::int), 0) = 1, 'since', max(c.customs_only_since)::date, 'ready', ops.fn_customs_people(v_t), 'module', public.fn_module_on(v_t, 'CST')) from cst.compliance_setting c where c.tenant_id = v_t),
    'roles', (select jsonb_agg(jsonb_build_object('code', r.code, 'looks_only', r.looks_only, 'needs_last_day', r.needs_last_day,
        'rights', (select coalesce(jsonb_object_agg(s.area, jsonb_build_object('level', coalesce(s.own, s.std, 'NONE'), 'standard', coalesce(s.std, 'NONE'))), '{}') from (select w.area, max(w.level) filter (where w.tenant_id is null) as std, max(w.level) filter (where w.tenant_id = v_t) as own
            from ops.work_right w where w.role_code = r.code and (w.tenant_id is null or w.tenant_id = v_t) group by w.area) s)) order by r.sort) from ops.work_role r),
    'people', (select coalesce(jsonb_agg(jsonb_build_object('id', u.id, 'name', u.full_name) order by u.full_name, u.id), '[]') from public.users u where u.tenant_id = v_t and u.portal_role = 'stakeholder_user' and u.is_active and u.removed_at is null and u.role <> 'EXTERNAL'),
    'grants', (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'role', g.role_code, 'name', u.full_name, 'first_day', g.first_day, 'last_day', g.last_day, 'note', g.note, 'by', (select b.full_name from public.users b where b.id = g.created_by), 'ended_on', g.ended_at::date, 'ended_why', g.ended_why,
        'state', case when g.ended_at is not null then 'ENDED' when g.last_day < current_date then 'OVER' when g.first_day > current_date then 'COMING' when not (u.is_active and u.removed_at is null and u.portal_role = 'stakeholder_user' and u.tenant_id = v_t) then 'OFF' else 'NOW' end)
        order by g.ended_at is not null, u.full_name, g.first_day desc, g.id), '[]') from ops.work_role_grant g join public.users u on u.id = g.user_id where g.tenant_id = v_t));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_lcm_charge_save(p jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$ begin return goods_services.fn_lcm_add(core.tenant_org(cst.fn_work_tenant('COST|SHIPMENTS', 'PREPARE', 'LCM')), p); end $function$;

revoke all on function ops.fn_customs_only(uuid), ops.fn_customs_people(uuid), cst.fn_checkable(uuid), cst.fn_checks_of(uuid), cst.fn_confirmed(uuid, text, text, text), cst.trg_confirmed_stays(), cst.trg_confirmed_hs_stays(), cst.trg_customs_people(), ops.trg_logistics_papers(), cst.trg_checked_first() from public, anon, authenticated;
revoke all on function ops.fn_customs_write(uuid), ops.fn_papers_write(uuid) from public, anon;
grant execute on function ops.fn_customs_write(uuid), ops.fn_papers_write(uuid) to authenticated;
revoke all on function public.fn_customs_only_save(boolean), public.fn_data_check_save(jsonb), public.fn_shipment_sent_back(uuid) from public, anon;
grant execute on function public.fn_customs_only_save(boolean), public.fn_data_check_save(jsonb), public.fn_shipment_sent_back(uuid) to authenticated;
select public.fn_app_change_note('Customs', 'The customs team confirms invoices, packing lists, transport documents, ACID and UCRD numbers and HS codes in the tab CHECKED BY CUSTOMS of a customs file, or sends them back with a reason. A confirmed number or HS code is changed only by the customs team. On the page APPROVALS, tab WORK ROLES, a manager switches on that only customs people change declarations.');
