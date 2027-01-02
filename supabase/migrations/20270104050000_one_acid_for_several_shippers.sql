set local lock_timeout = '3s';
-- One ACID number may count for all shippers of an import (docs/adr/0136): mode OCNS, one consignee, and all shippers in the same country of origin.
alter table cst.acid add column if not exists all_shippers boolean not null default false;
comment on column cst.acid.all_shippers is 'This ACID number counts for every shipper of the shipment (docs/adr/0136)';

-- The shipper of the shipment itself counts too when no request names it. Empty: each shipper needs a number of its own. MAY: one for all is possible. ON: one for all was entered.
create function ops.fn_acid_shared(p_shipment uuid) returns text language sql stable security definer set search_path to '' as $$
  with s as (select x.id, x.counterparty_id as shipper, x.consignee_organization_id as named from public.shipments x join public.modules m on m.id = x.module_id where x.id = p_shipment and m.code::text = 'FIN' and x.mot_code = 'OCNS'),
    r as (select coalesce(s.named, q.consignee_organization_id, q.tenant_id) as consignee, ops.fn_request_country(q.id) as country from s join public.shipments q on q.loaded_on = s.id
      or (q.id = s.id and s.shipper is not null and not exists (select 1 from public.shipments l where l.loaded_on = s.id and l.counterparty_id = s.shipper)))
  select case when exists (select 1 from cst.acid a where a.shipment_id = s.id and a.all_shippers and a.status not in ('REJECTED', 'CANCELLED', 'EXPIRED')) then 'ON' else 'MAY' end
  from s where (select count(*) from ops.fn_booking_parties(s.id)) > 1 and (select count(distinct r.consignee) = 1 and count(distinct r.country) = 1 and count(*) = count(r.country) from r)
$$;
revoke all on function ops.fn_acid_shared(uuid) from public, anon, authenticated;

create or replace function ops.fn_booking_acids(p_shipment uuid) returns jsonb language sql stable security definer set search_path to '' as $$
  with s as (select x.id, ops.fn_acid_shared(x.id) = 'ON' as shared from public.shipments x join public.modules m on m.id = x.module_id join core.organizations t on t.organization_id = x.tenant_id where x.id = p_shipment and m.code::text = 'FIN' and coalesce(left(x.port_of_discharge, 2), t.country_code::text) = 'EG' and cst.fn_acid_exempt(x.id) is null),
    p as (select y.id, y.name, y.org, count(*) over () as n from s cross join lateral (select * from ops.fn_booking_parties(s.id) where s.shared is not true union all select null, null, null where s.shared or not exists (select 1 from ops.fn_booking_parties(s.id))) y)
  select jsonb_agg(jsonb_build_object('party', p.id, 'name', p.name, 'no', coalesce(
    (select a.acid_no from cst.acid a where a.shipment_id = p_shipment and a.status not in ('REJECTED', 'CANCELLED', 'EXPIRED') and (a.exporter_org_uid = p.org or p.n = 1) order by a.all_shippers desc, a.exporter_org_uid = p.org desc nulls last, a.created_at desc limit 1),
    (select r.ref_value from ops.shipment_reference r where p.n = 1 and r.shipment_id = p_shipment and r.ref_type = 'ACID' and r.ref_value ~ '^[0-9]{19}$'))) order by p.name) from p
$$;

create or replace function public.fn_booking_acid_save(p_shipment uuid, p jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare s public.shipments := ops.fn_booking_mine(p_shipment); v jsonb := ops.fn_booking_acids(p_shipment); v_shared text := ops.fn_acid_shared(p_shipment); e record; v_no text; v_org text; v_row cst.acid; v_new text[];
begin
  if v is null then raise exception 'This shipment has no ACID number' using errcode = 'BKORD'; end if;
  -- the number without a shipper is the one for all of them
  v_no := regexp_replace(coalesce(p ->> '', ''), '\s', '', 'g');
  if v_no <> '' and v_shared is null and (select count(*) from ops.fn_booking_parties(s.id)) > 1 then
    raise exception 'One ACID for all shippers needs the mode OCNS, one consignee and the same country of origin for all shippers' using errcode = 'BKORD';
  end if;
  if not exists (select 1 from jsonb_each_text(p) x where btrim(x.value) <> '') then return public.fn_shipment_booking(s.id); end if;
  perform set_config('ops.acid_of_booking', s.id::text, true);
  -- from one number for all to one for each, or the other way round: a number that is not entered again leaves the shipment
  v_new := array(select regexp_replace(x.value, '\s', '', 'g') from jsonb_each_text(p) x);
  for v_row in select a.* from cst.acid a where a.shipment_id = s.id and case when v_no = '' then a.all_shippers else v_shared is not null and not a.all_shippers end loop
    update cst.acid a set exporter_org_uid = null, all_shippers = false, shipment_id = case when v_row.acid_no = any (v_new) then s.id end, status = case when v_row.acid_no = any (v_new) then a.status else 'CANCELLED' end where a.id = v_row.id;
  end loop;
  v := ops.fn_booking_acids(s.id);
  if v_no <> '' and v_shared is not null then
    v := jsonb_build_array(jsonb_build_object('party', null, 'no', (select a.acid_no from cst.acid a where a.shipment_id = s.id and a.all_shippers and a.status not in ('REJECTED', 'CANCELLED', 'EXPIRED') order by a.created_at desc limit 1)));
  end if;
  for e in select x ->> 'party' as party, x ->> 'no' as no from jsonb_array_elements(v) x loop
    v_no := regexp_replace(coalesce(p ->> coalesce(e.party, ''), ''), '\s', '', 'g');
    continue when v_no = '' or v_no is not distinct from e.no and exists (select 1 from cst.acid a where a.tenant_id = s.tenant_id and a.acid_no = v_no and a.shipment_id = s.id);
    if v_no !~ '^[0-9]{19}$' then raise exception 'The ACID number has 19 digits' using errcode = 'BKORD'; end if;
    v_org := (select o.org_uid::text from core.organizations o where o.organization_id = e.party::uuid);
    select * into v_row from cst.acid a where a.tenant_id = s.tenant_id and a.acid_no = v_no for update;
    if v_row.id is not null and (v_row.shipment_id is distinct from s.id and v_row.shipment_id is not null or v_row.exporter_org_uid is distinct from v_org and v_row.exporter_org_uid is not null) then raise exception 'This ACID number belongs to another shipment or shipper' using errcode = 'BKORD'; end if;
    if v_row.id is not null then
      -- it takes the place of the number that stood there
      update cst.acid a set shipment_id = null, exporter_org_uid = null, all_shippers = false, status = 'CANCELLED' where a.shipment_id = s.id and a.acid_no = e.no and a.id <> v_row.id;
      update cst.acid a set shipment_id = s.id, exporter_org_uid = v_org, all_shippers = v_shared is not null and e.party is null, status = case when a.status in ('USED', 'APPROVED') then a.status else 'APPROVED' end where a.id = v_row.id;
    elsif exists (select 1 from cst.acid a where a.shipment_id = s.id and a.acid_no = e.no) then update cst.acid a set acid_no = v_no, exporter_org_uid = v_org where a.shipment_id = s.id and a.acid_no = e.no; -- a number that was typed wrong
    else insert into cst.acid (tenant_id, shipment_id, acid_no, exporter_org_uid, all_shippers, status) values (s.tenant_id, s.id, v_no, v_org, v_shared is not null and e.party is null, 'APPROVED'); end if;
  end loop;
  perform set_config('ops.acid_of_booking', '', true);
  return public.fn_shipment_booking(s.id);
end $$;

-- STEP 4 says whether one number for all is possible, and the page LOAD A SHIPMENT knows the consignee of a request
do $do$
declare r record; v text; n int;
begin
  for r in select * from (values
    ('ops.fn_booking_papers(uuid)', '''acids'', ops.fn_booking_acids(p_shipment),', '''acids'', ops.fn_booking_acids(p_shipment), ''acid_shared'', ops.fn_acid_shared(p_shipment),'),
    ('ops.fn_request_facts(uuid)', '''country'', ops.fn_request_country(s.id),', '''country'', ops.fn_request_country(s.id), ''consignee'', coalesce(s.consignee_organization_id, s.tenant_id),')
  ) x (fn, was, now) loop
    v := pg_get_functiondef(r.fn::regprocedure);
    n := (length(v) - length(replace(v, r.was, ''))) / length(r.was);
    if n <> 1 then raise exception '% was found % times in %', r.was, n, r.fn; end if;
    execute replace(v, r.was, r.now);
  end loop;
end $do$;

select public.fn_app_change_note('Shipments', 'One ACID number can count for all shippers of a foreign inbound (FIN) shipment when the mode is OCNS, there is one consignee and all shippers are in the same country of origin. The Logistics team chooses one ACID for all shippers or one for each in STEP 4, THE JOURNEY. In every other case each shipper needs an ACID of its own. The page where shipping requests are loaded on a shipment says which of the two applies.');
