set local lock_timeout = '3s';
-- Release 1 of the modules plan (docs/adr/0084): the places of both sides decide the flow, a purchase inside Egypt can go without an ACID when a
-- manager records why, and every transaction of a zone needs the permit of the zone authority before its declaration.

-- 1. Where an organization and each of its sites is ----------------------------------------------------------------------------------
alter table core.organization_partners add column zone_name text check (length(btrim(zone_name)) between 1 and 200);
comment on column core.organization_partners.zone_name is 'Which free zone or economic zone, when customs_area is one of them';
alter table core.org_locations add column customs_area text check (customs_area in ('DOMESTIC', 'FREE_ZONE', 'ECONOMIC_ZONE')), add column zone_name text check (length(btrim(zone_name)) between 1 and 200);
comment on column core.org_locations.customs_area is 'Only for a site that is somewhere else than its organization: DOMESTIC is the mainland';
alter table public.shipments add column own_site_id uuid, add column by_places boolean not null default false;
comment on column public.shipments.own_site_id is 'core.org_locations.site_id: the own site that was chosen, for an organization with sites in more than one area';
comment on column public.shipments.by_places is 'Made since the places of both sides decide the flow (docs/adr/0084). The booking checks the places again; older shipments keep their flow.';

/* Area and zone of an organization or of one of its sites, as p_tenant sees it. Its area is null while nobody has said it. */
create function ops.fn_area_of(p_tenant uuid, p_org uuid, p_site uuid default null) returns table (area text, zone text, country text)
language sql stable security definer set search_path to '' as $$
  select coalesce(l.customs_area, b.area), case when l.customs_area is not null then l.zone_name else b.zone end, coalesce(l.country_code::text, o.country_code::text)
  from core.organizations o
    left join core.org_locations l on l.site_id = p_site and l.org_uid = o.org_uid
    left join core.operating_regime r on r.code = o.operating_regime
    left join lateral (select min(z.regime) as regime, min(z.zone_name) as name from cst.zone_licence z where p_org = p_tenant and z.tenant_id = p_tenant and (z.valid_to is null or z.valid_to >= current_date) having count(distinct z.regime) = 1) z on true
    left join core.organizations t on t.organization_id = p_tenant
    left join core.organization_partners c on p_org <> p_tenant and c.organization_uid = t.org_uid and c.partner_uid = o.org_uid
    cross join lateral (select case when p_org <> p_tenant then c.customs_area when r.code is not null then replace(r.customs_side, 'MAINLAND', 'DOMESTIC') else z.regime end as area,
      case when p_org <> p_tenant then c.zone_name when r.code is not null then o.zone_name else z.name end as zone) b
  where o.organization_id = p_org
$$;

/* Do goods between these two cross the customs border? The correction of the Logistics team wins, then the country, then a zone on either side.
   An area that nobody has said counts as the mainland, for planning only: the booking waits for it. */
create function ops.fn_crosses(p_tenant uuid, p_party uuid, p_own_site uuid default null, p_party_site uuid default null) returns boolean
language sql stable security definer set search_path to '' as $$
  select coalesce((select c.is_foreign from core.organization_partners c join core.organizations t on t.org_uid = c.organization_uid join core.organizations p on p.org_uid = c.partner_uid where t.organization_id = p_tenant and p.organization_id = p_party and c.is_foreign is not null limit 1),
    a.country <> b.country or coalesce(a.area, 'DOMESTIC') <> 'DOMESTIC' or coalesce(b.area, 'DOMESTIC') <> 'DOMESTIC')
  from ops.fn_area_of(p_tenant, p_tenant, p_own_site) a, ops.fn_area_of(p_tenant, p_party, p_party_site) b
$$;
create or replace function ops.fn_foreign(p_tenant uuid, p_party uuid) returns boolean
language sql stable security definer set search_path to '' as $$ select ops.fn_crosses(p_tenant, p_party) $$;

/* The two sides of a shipment: the sites of its plan, or the site that was chosen on the request */
create function ops.fn_shipment_sides(p_shipment uuid) returns table (tenant uuid, party uuid, flow text, own_site uuid, party_site uuid, own_area text, own_zone text, own_country text, party_area text, party_zone text, party_country text, crosses boolean)
language sql stable security definer set search_path to '' as $$
  with s as (select h.tenant_id, h.counterparty_id, m.code::text as flow, coalesce(case when m.code::text in ('FIN', 'LIN') then p.destination_site else p.origin_site end, h.own_site_id) as own_site,
      case when m.code::text in ('FIN', 'LIN') then p.origin_site else p.destination_site end as party_site
    from public.shipments h join public.modules m on m.id = h.module_id left join ops.shipment_plan p on p.shipment_id = h.id where h.id = p_shipment)
  select s.tenant_id, s.counterparty_id, s.flow, s.own_site, s.party_site, a.area, a.zone, a.country, b.area, b.zone, b.country, ops.fn_crosses(s.tenant_id, s.counterparty_id, s.own_site, s.party_site)
  from s left join lateral ops.fn_area_of(s.tenant_id, s.tenant_id, s.own_site) a on true left join lateral ops.fn_area_of(s.tenant_id, s.counterparty_id, s.party_site) b on true
$$;

/* Before a booking: both places are known, and they still give this flow */
create function ops.fn_places_ok(p_shipment uuid) returns void
language plpgsql stable security definer set search_path to '' as $$
declare v record;
begin
  if not (select s.by_places and s.counterparty_id is not null from public.shipments s where s.id = p_shipment) then return; end if;
  select * into v from ops.fn_shipment_sides(p_shipment);
  if v.flow not in ('FIN', 'FOU', 'LIN', 'LOU') then return; end if;
  if v.own_country = 'EG' and v.party_country = 'EG' then
    if v.own_area is null then raise exception 'Say first where your organization is: choose its operating regime in ALL SETTINGS, card COMPANY PROFILE' using errcode = 'BKORD'; end if;
    if v.party_area is null then raise exception 'Say first where the external organization is: mainland, free zone or economic zone' using errcode = 'BKORD'; end if;
  end if;
  if v.crosses <> (v.flow in ('FIN', 'FOU')) then
    if v.crosses then raise exception 'One of the two places is in a zone or abroad now, so these goods cross the customs border. Make a new shipping request.' using errcode = 'BKORD'; end if;
    raise exception 'Both places are on the mainland now, so these goods do not cross the customs border. Make a new shipping request.' using errcode = 'BKORD';
  end if;
end $$;

/* The sites of the own organization, or of a vendor or customer, with the area of each */
create function public.fn_site_areas(p_rel uuid default null) returns jsonb
language sql stable security definer set search_path to '' as $$
  with w as (select public.current_tenant_id() as tenant, public.current_tenant_id() as org, public.fn_order_entry_can_edit(public.current_tenant_id()) as may where p_rel is null and public.fn_has_work()
    union all select v.tenant, v.party, v.may or public.fn_has_perm('partners.edit') from ops.fn_route_party(p_rel) v where p_rel is not null)
  select jsonb_build_object('may', w.may, 'sites', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'place', x.place, 'area', l.customs_area, 'zone', l.zone_name) order by lower(x.name), x.id)
    from ops.fn_plan_sites(w.org) x join core.org_locations l on l.site_id = x.id where l.country_code is null or l.country_code = 'EG'), '[]')) from w
$$;
create function public.fn_site_area_save(p_site uuid, p_area text, p_zone text default null, p_rel uuid default null) returns void
language plpgsql security definer set search_path to '' as $$
declare v jsonb := public.fn_site_areas(p_rel); v_area text := nullif(p_area, ''); v_zone text := nullif(btrim(p_zone), '');
begin
  if v is null or not (v -> 'sites') @> jsonb_build_array(jsonb_build_object('id', p_site)) then raise exception 'This site was not found'; end if;
  if not (v ->> 'may')::boolean then raise exception 'Only the Logistics Manager of this organization can change this' using errcode = '42501'; end if;
  if v_area not in ('DOMESTIC', 'FREE_ZONE', 'ECONOMIC_ZONE') then raise exception 'Choose mainland, free zone or economic zone' using errcode = 'BKORD'; end if;
  if v_area <> 'DOMESTIC' and v_zone is null then raise exception 'Enter the name of the zone' using errcode = 'BKORD'; end if;
  update core.org_locations l set customs_area = v_area, zone_name = case when v_area <> 'DOMESTIC' then v_zone end where l.site_id = p_site;
end $$;

/* Own sites to choose from on a new shipping request: only when one of them is in another area than the organization */
create function ops.fn_own_sites(p_tenant uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select case when bool_or(a.area <> coalesce((select o.area from ops.fn_area_of(p_tenant, p_tenant) o), 'DOMESTIC')) then jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'area', a.area) order by lower(x.name), x.id) else '[]'::jsonb end
  from ops.fn_plan_sites(p_tenant) x cross join lateral (select coalesce(y.area, 'DOMESTIC') as area from ops.fn_area_of(p_tenant, p_tenant, x.id) y) a
$$;

-- 2. A purchase inside Egypt without an ACID -------------------------------------------------------------------------------------------
create table cst.acid_exemption (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references core.organizations (organization_id),
  party_organization_id uuid not null references core.organizations (organization_id),
  own_site_id uuid, party_site_id uuid,
  own_area text not null, own_zone text, party_area text not null, party_zone text,
  reason text not null check (length(btrim(reason)) between 1 and 1000),
  document_ref text not null check (length(btrim(document_ref)) between 1 and 200),
  recorded_by uuid not null default auth.uid(),
  recorded_at timestamptz not null default now(),
  ended_by uuid, ended_at timestamptz
);
comment on table cst.acid_exemption is '[Purchases without an ACID|Customs|document_ref|reason,recorded_at,ended_at] ACID not required for purchases from one vendor between two places in Egypt, one of them in a zone: who said it, why and on which paper. It counts only while the places are the same.';
create index acid_exemption_party_idx on cst.acid_exemption (tenant_id, party_organization_id) where ended_at is null;
create index acid_exemption_party_org_idx on cst.acid_exemption (party_organization_id);
alter table cst.acid_exemption enable row level security;
create policy tenant_read on cst.acid_exemption for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()) and (select public.fn_has_work()));
revoke all on cst.acid_exemption from public, anon, authenticated;
grant select on cst.acid_exemption to authenticated;
create policy "modules of the person" on cst.acid_exemption as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));
select audit.fn_attach('cst.acid_exemption');

/* The exemption that counts for this shipment now */
create function cst.fn_acid_exempt(p_shipment uuid) returns uuid
language sql stable security definer set search_path to '' as $$
  select e.id from ops.fn_shipment_sides(p_shipment) s join cst.acid_exemption e on e.tenant_id = s.tenant and e.party_organization_id = s.party and e.ended_at is null
    and (e.own_site_id, e.party_site_id, e.own_area, e.own_zone, e.party_area, e.party_zone) is not distinct from (s.own_site, s.party_site, s.own_area, s.own_zone, s.party_area, s.party_zone)
  where s.flow = 'FIN' and s.own_country = 'EG' and s.party_country = 'EG' order by e.recorded_at desc limit 1
$$;
create function cst.fn_acid_exempt_may(p_tenant uuid) returns boolean
language sql stable security definer set search_path to '' as $$ select public.fn_order_entry_can_edit(p_tenant) or p_tenant = public.current_tenant_id() and (public.fn_is_manager() or public.fn_org_module_on(p_tenant, 'CST') and ops.fn_may('DUTY', 'APPROVE')) $$;

/* What the ACID part of a booking shows: null when an exemption is not possible */
create function public.fn_acid_exemption(p_shipment uuid) returns jsonb
language sql stable security definer set search_path to '' as $$
  select jsonb_build_object('may', cst.fn_acid_exempt_may(s.tenant), 'now', (select jsonb_build_object('reason', e.reason, 'paper', e.document_ref, 'on', e.recorded_at::date, 'by', (select u.full_name from public.users u where u.id = e.recorded_by)) from cst.acid_exemption e where e.id = cst.fn_acid_exempt(p_shipment)))
  from ops.fn_shipment_sides(p_shipment) s where s.flow = 'FIN' and s.own_country = 'EG' and s.party_country = 'EG' and s.own_area is not null and s.party_area is not null
    and not (s.own_area = 'DOMESTIC' and s.party_area = 'DOMESTIC') and public.fn_has_work() and not public.fn_shipment_module_off(p_shipment) and (public.is_platform_admin() or s.tenant = public.current_tenant_id())
$$;
create function public.fn_acid_exemption_save(p_shipment uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare v jsonb := public.fn_acid_exemption(p_shipment); s record; v_reason text := nullif(btrim(p ->> 'reason'), ''); v_paper text := nullif(btrim(p ->> 'paper'), '');
begin
  if v is null then raise exception 'An ACID can be left out only for a purchase inside Egypt with a zone on one side, when both places are known' using errcode = 'BKORD'; end if;
  if not (v ->> 'may')::boolean then raise exception 'Only the Logistics Director, the Logistics Manager or a customs approver can say that no ACID is required' using errcode = '42501'; end if;
  select * into s from ops.fn_shipment_sides(p_shipment);
  if (p ->> 'end')::boolean then
    update cst.acid_exemption e set ended_at = now(), ended_by = auth.uid() where e.id = cst.fn_acid_exempt(p_shipment);
    return public.fn_acid_exemption(p_shipment);
  end if;
  if v_reason is null or v_paper is null then raise exception 'Enter the reason and the paper that proves it' using errcode = 'BKORD'; end if;
  update cst.acid_exemption e set ended_at = now(), ended_by = auth.uid() where e.id = cst.fn_acid_exempt(p_shipment);
  insert into cst.acid_exemption (tenant_id, party_organization_id, own_site_id, party_site_id, own_area, own_zone, party_area, party_zone, reason, document_ref)
    values (s.tenant, s.party, s.own_site, s.party_site, s.own_area, s.own_zone, s.party_area, s.party_zone, v_reason, v_paper);
  return public.fn_acid_exemption(p_shipment);
end $$;
alter table cst.declaration add column acid_exemption_id uuid references cst.acid_exemption (id);
create index declaration_acid_exemption_idx on cst.declaration (acid_exemption_id) where acid_exemption_id is not null;
alter table cst.declaration drop constraint declaration_link_when_lodged;
alter table cst.declaration add constraint declaration_link_when_lodged check (status in ('DRAFT', 'CANCELLED') or direction = 'IMPORT' and (acid_id is not null or acid_exemption_id is not null) or direction = 'EXPORT' and ucr_no is not null) not valid;
alter table cst.declaration validate constraint declaration_link_when_lodged;

-- 3. The permit of the zone authority ----------------------------------------------------------------------------------------------------
create table cst.zone_procedure (
  no smallint primary key,
  procedure text not null check (procedure in ('IMPORT', 'EXPORT', 'HANDLING', 'STORAGE', 'EXCHANGE')),
  process text not null, name text not null,
  declares text[] check (declares <@ array['ICD', 'ECD']),
  moves text[] not null, temporary boolean not null default false
);
comment on table cst.zone_procedure is '[Procedures of the zone authorities|Customs|no|procedure,process,name] The three linked lists of the zone authorities: customs procedure, customs process, declaration procedure. Names as in the SCZone Trade app, the same for all zones (owner, 31 December 2026).';
comment on column cst.zone_procedure.declares is 'Declarations that follow the permit: none for goods that are only stored, null while the customs broker has not said it';
comment on column cst.zone_procedure.moves is 'Seen from the zone: goods come IN or go OUT, and the other side';
insert into cst.zone_procedure (no, procedure, process, name, declares, moves, temporary) values
  (1, 'IMPORT', 'From Local Market', 'Import From Local Market - after Temp Release', '{ICD,ECD}', '{IN:MAINLAND}', false),
  (2, 'IMPORT', 'From Local Market', 'Import From Local Market - Customs Inspection', '{ICD,ECD}', '{IN:MAINLAND}', false),
  (3, 'IMPORT', 'From Local Market', 'Import From Local Market – Infrastructure Need', '{ICD,ECD}', '{IN:MAINLAND}', false),
  (4, 'IMPORT', 'From Local Market', 'Import from local market - ON Site Inspection', '{ICD,ECD}', '{IN:MAINLAND}', false),
  (5, 'IMPORT', 'From Local Market', 'Import Local Market – SCZone Need', '{ICD,ECD}', '{IN:MAINLAND}', false),
  (6, 'IMPORT', 'From Local Market', 'Keeping Goods After Repair or Operation and Completion of Manufacture - From Local Market', '{ICD,ECD}', '{IN:MAINLAND}', false),
  (7, 'IMPORT', 'From Local Market', 'Re-Import of Temporary Release Goods - for showrooms', '{ICD}', '{IN:MAINLAND}', false),
  (8, 'IMPORT', 'From Outside the Country', 'Final Import After Temp Admission : The Project Requested that the Goods Remain in the Zone Previously Entered for Repair, and that the Fees and Taxes due to be Paid', '{ICD}', '{IN:ABROAD}', false),
  (9, 'IMPORT', 'From Outside the Country', 'Import From Outside The Country - SCZone Needs', '{ICD}', '{IN:ABROAD}', false),
  (10, 'IMPORT', 'From Outside the Country', 'Import Through Attached Ports - From Worldwide', '{ICD}', '{IN:ABROAD}', false),
  (11, 'IMPORT', 'From Outside the Country', 'Import Through Non - Attached Ports - From Worldwide', '{ICD}', '{IN:ABROAD}', false),
  (12, 'IMPORT', 'From Outside the Country', 'Keeping Goods After Repair or Operation and Completion of Manufacture - From Outside the Country', '{ICD}', '{IN:ABROAD}', false),
  (13, 'IMPORT', 'From Outside the Country', 'Re-Import after Export', '{ICD}', '{IN:ABROAD}', false),
  (14, 'IMPORT', 'From Outside the Country', 'Re-Import of Temporary Release Goods – for Repair / Import Alternative / Showrooms / Testing', '{ICD}', '{IN:ABROAD}', false),
  (15, 'IMPORT', 'Temporary Import', 'Temp Import – For Manufacturing Operation Or Repair by importation system', '{ICD}', '{IN:ABROAD,IN:MAINLAND}', true),
  (16, 'IMPORT', 'Temporary Import', 'Temp Import for Work and Return', '{ICD}', '{IN:ABROAD,IN:MAINLAND}', true),
  (17, 'EXPORT', 'Export – After Manufacturing Operations', 'Re-export', '{ECD}', '{OUT:ABROAD,OUT:MAINLAND}', false),
  (18, 'EXPORT', 'Export From Logistics Areas', 'Export - Transit Storage in Logistic Area Warehouses', '{ECD}', '{OUT:ABROAD}', false),
  (19, 'EXPORT', 'Final Export', 'Sell Wastage or Defective', '{ECD}', '{OUT:ABROAD}', false),
  (20, 'EXPORT', 'To Local Market', 'Distribution Contract in the Sczone system', '{ICD,ECD}', '{OUT:MAINLAND}', false),
  (21, 'EXPORT', 'To Local Market', 'Export – To Sell Wastage And Damaged Items', '{ICD,ECD}', '{OUT:MAINLAND}', false),
  (22, 'EXPORT', 'To Local Market', 'Export - Withdraw the Wastes and Damaged goods – Destroy', '{ECD}', '{OUT:MAINLAND}', false),
  (23, 'EXPORT', 'To Local Market', 'Export After Repair Or Work', '{ICD,ECD}', '{OUT:MAINLAND}', false),
  (24, 'EXPORT', 'To Local Market', 'Export to Local Market-Final Import to Local Market', '{ICD,ECD}', '{OUT:MAINLAND}', false),
  (25, 'EXPORT', 'To Local Market', 'Export to Local Market-Spare parts to Local', '{ICD,ECD}', '{OUT:MAINLAND}', false),
  (26, 'EXPORT', 'To Local Market', 'Final Export to Local Market – HandiCap Vehicle', '{ICD,ECD}', '{OUT:MAINLAND}', false),
  (27, 'EXPORT', 'To Local Market', 'Temp Export - For Showroom and return', '{ICD,ECD}', '{OUT:MAINLAND}', true),
  (28, 'EXPORT', 'To Local Market', 'Temp Export - For Work By Others and Re-Import', '{ICD,ECD}', '{OUT:MAINLAND}', true),
  (29, 'EXPORT', 'To Local Market', 'Temp Release - For Repair By Others and Re-Import', '{ICD,ECD}', '{OUT:MAINLAND}', true),
  (30, 'EXPORT', 'To Outside the Country', 'Distribution Contract in the Sczone system', '{ECD}', '{OUT:ABROAD}', false),
  (31, 'EXPORT', 'To Outside the Country', 'Export After Repair Or Work', '{ECD}', '{OUT:ABROAD}', false),
  (32, 'EXPORT', 'To Outside the Country', 'Export to World – Final Export', '{ECD}', '{OUT:ABROAD}', false),
  (33, 'EXPORT', 'To Outside the Country', 'Final Export – Samples', '{ECD}', '{OUT:ABROAD}', false),
  (34, 'EXPORT', 'To Outside the Country', 'Re-export of Goods Not Confirming to Technical Specifications', '{ECD}', '{OUT:ABROAD}', false),
  (35, 'EXPORT', 'To Outside the Country', 'Temp Export – Defect and Re-import Alternative in Good Condition', '{ICD,ECD}', '{OUT:ABROAD}', true),
  (36, 'EXPORT', 'To Outside the Country', 'Temp Export - For Repair or Testing and Re-import', '{ICD,ECD}', '{OUT:ABROAD}', true),
  (37, 'EXPORT', 'To Outside the Country', 'Temp Export - For Showroom', '{ICD,ECD}', '{OUT:ABROAD}', true),
  (38, 'EXPORT', 'To Outside the Country', 'Temp Export - For Temp Admission Items Repair', '{ICD,ECD}', '{OUT:ABROAD}', true),
  (39, 'HANDLING', 'Other Zone', 'Export To Different Regions Of Pending Tax Regulations', '{ICD,ECD}', '{OUT:OTHER_ZONE}', false),
  (40, 'HANDLING', 'Other Zone', 'Import From Different Regions Of Pending Tax Regulations', '{ICD,ECD}', '{IN:OTHER_ZONE}', false),
  (41, 'HANDLING', 'Other Zone', 'Temp Import for manufacture or Repair and Return', '{ICD,ECD}', '{IN:OTHER_ZONE}', true),
  (42, 'HANDLING', 'Other Zone', 'Temporary Export', '{ICD,ECD}', '{OUT:OTHER_ZONE}', true),
  (43, 'HANDLING', 'Sczone Project', 'Handling Between Two Projects within the SCZone', '{ICD,ECD}', '{IN:SAME_ZONE,OUT:SAME_ZONE}', false),
  (44, 'HANDLING', 'Sczone Project', 'Handling Between Two Projects within the SCZone For Repair', '{ICD,ECD}', '{IN:SAME_ZONE,OUT:SAME_ZONE}', false),
  (45, 'HANDLING', 'Sczone Project', 'Handling Between Two Projects within the SCZone Temp Export', '{ICD,ECD}', '{IN:SAME_ZONE,OUT:SAME_ZONE}', true),
  (46, 'HANDLING', 'Sczone Project', 'Handling of Self-Owned Goods Between Two Projects Within SCZone', '{ICD,ECD}', '{IN:SAME_ZONE,OUT:SAME_ZONE}', false),
  (47, 'STORAGE', 'For Depositing in Private Customs Warehouses', 'Transit – Storage In Customs Private Warehouses', '{}', '{IN:ABROAD,IN:MAINLAND}', false),
  (48, 'STORAGE', 'For Depositing In Public Customs Warehouses', 'Transit – Storage In Customs Public Warehouses', '{}', '{IN:ABROAD,IN:MAINLAND}', false),
  (49, 'STORAGE', 'For Storage In Logistics Areas', 'Storage In Logistic Area Warehouses - From Outside The Country', '{}', '{IN:ABROAD}', false),
  (50, 'STORAGE', 'For Storage In Logistics Areas', 'Transit – Storage in Logistic Area Warehouses - Imported from Local Market', '{}', '{IN:MAINLAND}', false),
  (51, 'EXCHANGE', 'Exchange From Private Customs Warehouses', 'Exchange -Transit - Storage in Customs Private Warehouse', '{ICD}', '{IN:ABROAD,IN:MAINLAND}', false),
  (52, 'EXCHANGE', 'Exchange From Public Customs Warehouses', 'Exchange -Transit - Storage in Customs Public Warehouse', '{ICD}', '{IN:ABROAD,IN:MAINLAND}', false),
  (53, 'EXCHANGE', 'Exchange From Public Customs Warehouses', 'Re-Export - of Previously Deposited in Public Warehouses', '{ECD}', '{OUT:ABROAD}', false),
  (54, 'EXCHANGE', 'Exchange From Transit Customs Warehouses', 'Supply for Vessels, Rigs/Drilling, and Power Stations', null, '{OUT:MAINLAND}', false),
  (55, 'EXCHANGE', 'To SCZone Authority', 'for Infrastructure Projects', null, '{OUT:MAINLAND}', false);

create table cst.zone_permit (
  file_id uuid primary key references cst.customs_file (id) on delete cascade,
  tenant_id uuid not null references core.organizations (organization_id),
  procedure_no smallint not null references cst.zone_procedure (no),
  authority text not null check (length(btrim(authority)) between 1 and 200),
  permit_no text not null check (length(btrim(permit_no)) between 1 and 100),
  issued_on date not null, valid_until date check (valid_until >= issued_on),
  document_ref text check (length(document_ref) <= 200),
  saved_by uuid default auth.uid(), updated_at timestamptz not null default now()
);
comment on table cst.zone_permit is '[Permits of the zone authorities|Customs|permit_no|authority,issued_on,valid_until] The permit of the zone authority (GAFI, SCZONE and others) for the transaction of one customs file. The ECD or ICD starts from it.';
create index zone_permit_tenant_idx on cst.zone_permit (tenant_id);
create index zone_permit_procedure_idx on cst.zone_permit (procedure_no);
do $$
declare t text;
begin
  foreach t in array array['cst.zone_procedure', 'cst.zone_permit'] loop
    execute format('alter table %s enable row level security', t);
    execute format('revoke all on %s from public, anon, authenticated', t);
    execute format('grant select on %s to authenticated', t);
    perform audit.fn_attach(t);
  end loop;
end $$;
create policy read_all on cst.zone_procedure for select to authenticated using (true);
create policy tenant_read on cst.zone_permit for select to authenticated using ((select public.is_platform_admin()) or tenant_id = (select public.current_tenant_id()));
create policy "managers: read" on cst.zone_permit as restrictive for select to authenticated using ((select public.fn_is_manager()));
create policy "modules of the person" on cst.zone_permit as restrictive for select to authenticated using (not (select public.fn_my_module_off('CST')));

create function cst.fn_is_zone(p_place text) returns boolean language sql immutable set search_path to '' as $$ select p_place in ('FREE_ZONE', 'ECONOMIC_ZONE') $$;

/* The permit part of a customs file: null when no zone is on either side */
create function cst.fn_zone_permit_of(f cst.customs_file) returns jsonb
language sql stable set search_path to '' as $$
  select case when cst.fn_is_zone(f.from_place) or cst.fn_is_zone(f.to_place) then jsonb_build_object(
    'now', (select jsonb_build_object('procedure', p.procedure_no, 'authority', p.authority, 'no', p.permit_no, 'issued_on', p.issued_on, 'valid_until', p.valid_until, 'paper', p.document_ref, 'by', u.full_name, 'late', coalesce(p.valid_until < current_date, false)) from cst.zone_permit p left join public.users u on u.id = p.saved_by where p.file_id = f.id),
    'authority', case when 'ECONOMIC_ZONE' in (f.from_place, f.to_place) then 'SCZONE' else 'GAFI' end,
    'procedures', (select jsonb_agg(jsonb_build_object('no', z.no, 'procedure', z.procedure, 'process', z.process, 'name', z.name, 'declares', z.declares, 'temporary', z.temporary, 'fits', z.moves && w.moves) order by z.no) from cst.zone_procedure z,
      (select array_remove(array[
        case when cst.fn_is_zone(f.to_place) then case when f.from_place = 'MAINLAND' then 'IN:MAINLAND' when cst.fn_is_zone(f.from_place) then case when s.party_zone = s.own_zone and s.own_area = s.party_area then 'IN:SAME_ZONE' else 'IN:OTHER_ZONE' end else 'IN:ABROAD' end end,
        case when cst.fn_is_zone(f.from_place) then case when f.to_place = 'MAINLAND' then 'OUT:MAINLAND' when cst.fn_is_zone(f.to_place) then case when s.party_zone = s.own_zone and s.own_area = s.party_area then 'OUT:SAME_ZONE' else 'OUT:OTHER_ZONE' end else 'OUT:ABROAD' end end], null) as moves
        from ops.fn_shipment_sides(f.shipment_id) s) w)) end
$$;
create function public.fn_zone_permit_save(p jsonb) returns void
language plpgsql security definer set search_path to '' as $$
declare f cst.customs_file; v_no text := nullif(btrim(p ->> 'no'), ''); v_from date := nullif(p ->> 'issued_on', '')::date; v_to date := nullif(p ->> 'valid_until', '')::date; z cst.zone_procedure;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'id', 'PREPARE');
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  if not (cst.fn_is_zone(f.from_place) or cst.fn_is_zone(f.to_place)) then raise exception 'No zone is on either side of this movement'; end if;
  if (select x.submitted from cst.fn_file_facts(f.id) x) then raise exception 'The declaration was sent already. Its permit does not change any more.'; end if;
  select * into z from cst.zone_procedure x where x.no = nullif(p ->> 'procedure', '')::smallint;
  if z.no is null then raise exception 'Choose the declaration procedure'; end if;
  if nullif(btrim(p ->> 'authority'), '') is null then raise exception 'Enter the zone authority'; end if;
  if v_no is null or v_from is null then raise exception 'Enter the number and the day of the permit'; end if;
  if v_from > current_date then raise exception 'The permit cannot be issued in the future'; end if;
  if v_to < v_from then raise exception 'The last day is before the first day'; end if;
  insert into cst.zone_permit as c (file_id, tenant_id, procedure_no, authority, permit_no, issued_on, valid_until, document_ref) values (f.id, f.tenant_id, z.no, btrim(p ->> 'authority'), v_no, v_from, v_to, nullif(btrim(p ->> 'paper'), ''))
    on conflict (file_id) do update set procedure_no = excluded.procedure_no, authority = excluded.authority, permit_no = excluded.permit_no, issued_on = excluded.issued_on, valid_until = excluded.valid_until, document_ref = excluded.document_ref, saved_by = auth.uid(), updated_at = now();
  perform cst.fn_zone_permit_ticks(f.id);
  insert into cst.customs_file_event (file_id, tenant_id, kind, reference, note) values (f.id, f.tenant_id, 'PERMIT', v_no, left(z.name, 1000));
end $$;
/* The checklist line of the zone follows its permit */
create function cst.fn_zone_permit_ticks(p_file uuid) returns void
language sql security definer set search_path to '' as $$
  update cst.customs_file_item i set status = 'DONE', reference = p.permit_no, valid_until = p.valid_until, done_by = p.saved_by, done_at = now(), updated_at = now() from cst.zone_permit p where p.file_id = p_file and i.file_id = p_file and i.step = 'ZONE'
$$;

/* The declaration of a zone transaction starts from its permit */
create function cst.trg_permit_first() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.shipment_id is not null and exists (select 1 from cst.customs_file f where f.shipment_id = new.shipment_id and (cst.fn_is_zone(f.from_place) or cst.fn_is_zone(f.to_place)))
    and not exists (select 1 from cst.customs_file f join cst.zone_permit p on p.file_id = f.id where f.shipment_id = new.shipment_id and (p.valid_until is null or p.valid_until >= coalesce((new.lodged_at at time zone 'Africa/Cairo')::date, current_date))) then
    raise exception 'The zone authority gives its permit first. Enter it in the customs file of this shipment, then the declaration can go on.';
  end if;
  return new;
end $$;
create trigger trg_12_permit_first before update of status on cst.declaration for each row when (old.status = 'DRAFT' and new.status not in ('DRAFT', 'CANCELLED')) execute function cst.trg_permit_first();
create trigger trg_12_permit_first_new before insert on cst.declaration for each row when (new.status not in ('DRAFT', 'CANCELLED')) execute function cst.trg_permit_first();
alter table cst.customs_file_event drop constraint customs_file_event_kind_check;
alter table cst.customs_file_event add constraint customs_file_event_kind_check check (kind = any (array['OPENED', 'ANSWERED', 'CHOSEN', 'REVIEW_ASKED', 'REVIEW_AGREED', 'REVIEW_REFUSED', 'READY', 'NOT_READY', 'SPLIT', 'CLOSED', 'REOPENED', 'TAKEN_BACK', 'SUBMITTED', 'REGISTERED', 'HOLD', 'HOLD_OVER', 'INSPECTED', 'ASSESSED', 'RELEASED', 'LEFT', 'CANCELLED', 'PERMIT']));

-- 4. Customs routes for both sides of a zone ---------------------------------------------------------------------------------------------
insert into cst.file_route (code, sort, direction, from_places, to_places, uses, regime, modules, built, sources)
  select n.code, (select max(r.sort) from cst.file_route r) + n.nr, n.direction, n.from_places, n.to_places, r.uses, r.regime, r.modules, r.built, r.sources
  from (values (1, 'IM15', 'IMPORT', '{MAINLAND,FREE_ZONE,ECONOMIC_ZONE}'::text[], '{FREE_ZONE}'::text[], 'IM09'), (2, 'IM16', 'IMPORT', '{MAINLAND,FREE_ZONE,ECONOMIC_ZONE}', '{ECONOMIC_ZONE}', 'IM11'),
    (3, 'EX16', 'EXPORT', '{FREE_ZONE}', '{MAINLAND,FREE_ZONE,ECONOMIC_ZONE}', 'EX10'), (4, 'EX17', 'EXPORT', '{ECONOMIC_ZONE}', '{MAINLAND,FREE_ZONE,ECONOMIC_ZONE}', 'EX12')) n (nr, code, direction, from_places, to_places, as_route) join cst.file_route r on r.code = n.as_route;
insert into cst.file_fit (purpose, route, verdict) select f.purpose, n.code, f.verdict from (values ('IM15', 'IM09'), ('IM16', 'IM11'), ('EX16', 'EX10'), ('EX17', 'EX12')) n (code, as_route) join cst.file_fit f on f.route = n.as_route;
-- the papers of a purchase from the mainland, and of a sale to it, are those of IM10 and EX11
update cst.file_step t set routes = t.routes || array['IM15', 'IM16'] where 'IM10' = any (t.routes) and t.code not in ('ORIGIN', 'PAY');
update cst.file_step t set routes = t.routes || array['EX16', 'EX17'] where 'EX11' = any (t.routes) or t.code = 'ORIGIN';
-- a purchase from a zone needs an ACID until somebody records that it does not, and every export from Egypt a UCRD
update cst.file_step t set routes = t.routes || array['IM10', 'IM12', 'IM15', 'IM16'] where t.code = 'ACID';
update cst.file_step t set routes = t.routes || array['EX11', 'EX13', 'EX16', 'EX17'] where t.code = 'UCRD';

/* A route for the side this organization is on: between two places in Egypt with a zone, the seller exports and the buyer imports */
create function cst.fn_route_for(f cst.customs_file, r cst.file_route) returns boolean
language sql stable set search_path to '' as $$
  select f.from_place = any (r.from_places) and f.to_place = any (r.to_places) and f.use_code = any (r.uses)
    and (not (cst.fn_is_zone(f.from_place) and (f.to_place = 'MAINLAND' or cst.fn_is_zone(f.to_place)) or f.from_place = 'MAINLAND' and cst.fn_is_zone(f.to_place))
      or r.direction = 'TRANSIT' and f.use_code <> 'SELL' or r.direction = (select case m.code::text when 'FIN' then 'IMPORT' else 'EXPORT' end from public.shipments s join public.modules m on m.id = s.module_id where s.id = f.shipment_id))
$$;

-- 5. Functions that take the new facts into account --------------------------------------------------------------------------------------
drop function public.fn_party_area_save(uuid, text);
drop function public.fn_shipment_start_choices();
drop function public.fn_request_stakeholder(text, text, text, text, text, text, uuid);

create function core.fn_area_given(p_area text, p_zone text) returns void
language plpgsql immutable set search_path to '' as $$
begin
  if coalesce(p_area, '') not in ('DOMESTIC', 'FREE_ZONE', 'ECONOMIC_ZONE') then raise exception 'Choose mainland, free zone or economic zone' using errcode = 'BKORD'; end if;
  if p_area <> 'DOMESTIC' and nullif(btrim(p_zone), '') is null then raise exception 'Enter the name of the zone' using errcode = 'BKORD'; end if;
end $$;
/* Where a new external organization is, when it was said and it belongs to the own country */
create function core.fn_area_start(p_rel uuid, p_country text, p_area text, p_zone text) returns void
language sql security definer set search_path to '' as $$
  update core.organization_partners c set customs_area = p_area, zone_name = case when p_area <> 'DOMESTIC' then nullif(btrim(p_zone), '') end from core.organizations t
  where c.id = p_rel and t.org_uid = c.organization_uid and t.country_code = p_country and p_area in ('DOMESTIC', 'FREE_ZONE', 'ECONOMIC_ZONE')
$$;

CREATE OR REPLACE FUNCTION public.fn_party_area(p_rel uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('may', v.may or public.fn_has_perm('partners.edit'), 'area', c.customs_area, 'zone', c.zone_name)
  from ops.fn_route_party(p_rel) v
    join core.organization_partners c on c.id = p_rel
    join core.organizations t on t.organization_id = v.tenant
    join core.organizations p on p.organization_id = v.party and p.country_code = t.country_code
$function$;

CREATE OR REPLACE FUNCTION public.fn_party_area_save(p_rel uuid, p_area text, p_zone text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v jsonb := public.fn_party_area(p_rel);
begin
  if v is null then raise exception 'Not found'; end if;
  if not (v ->> 'may')::boolean then raise exception 'You can view external organizations but not change them' using errcode = '42501'; end if;
  if p_area is null or p_area not in ('DOMESTIC', 'FREE_ZONE', 'ECONOMIC_ZONE') then raise exception 'Choose mainland, free zone or economic zone' using errcode = 'BKORD'; end if;
  if p_area <> 'DOMESTIC' and nullif(btrim(p_zone), '') is null then raise exception 'Enter the name of the zone' using errcode = 'BKORD'; end if;
  update core.organization_partners c set customs_area = p_area, zone_name = case when p_area <> 'DOMESTIC' then btrim(p_zone) end where c.id = p_rel;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_party_foreign_save(p_rel uuid, p_foreign boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v record;
begin
  select * into v from ops.fn_route_party(p_rel);
  if v.tenant is null then raise exception 'Not found'; end if;
  if not v.may then raise exception 'Only the Logistics team says whether an organization is foreign or local' using errcode = '42501'; end if;
  if p_foreign is null then raise exception 'Choose foreign or local' using errcode = 'BKORD'; end if;
  update core.organization_partners c set is_foreign = null where c.id = p_rel;
  -- what the places say already is not kept a second time
  update core.organization_partners c set is_foreign = p_foreign where c.id = p_rel and p_foreign <> ops.fn_foreign(v.tenant, v.party);
end $function$;

CREATE OR REPLACE FUNCTION public.fn_shipment_start_choices(p_site uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_kind text; v_may boolean; v_lines uuid[]; v_out jsonb := '{}';
begin
  if v_t is null then raise exception 'No organization selected' using errcode = '42501'; end if;
  foreach v_kind in array array['PO', 'SO'] loop
    v_may := public.fn_can_create_shipments(v_kind);
    v_lines := case when not v_may then null when v_kind = 'PO' then (select array_agg(x.id) from public.purchase_order_lines x join public.purchase_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open')
      else (select array_agg(x.id) from public.sales_order_lines x join public.sales_orders o on o.id = x.order_id where o.tenant_id = v_t and o.status = 'open') end;
    v_out := v_out || jsonb_build_object(v_kind, jsonb_build_object('may', v_may, 'parties', coalesce((
      select jsonb_agg(jsonb_build_object('id', z.party, 'name', z.name, 'orders', z.orders, 'lines', z.lines, 'foreign', ops.fn_crosses(v_t, z.party, p_site), 'off', not ops.fn_flow_offered(v_t, ops.fn_crosses(v_t, z.party, p_site), case v_kind when 'PO' then 'IN' else 'OU' end)) order by lower(z.name), z.party) from (
        select o.party, coalesce(g.legal_name_en, g.legal_name_ar) as name, count(distinct l.order_id) as orders, count(*) as lines from ops.fn_order_lines(v_lines) l
          join lateral (select a.party_organization_id as party from public.purchase_orders a where a.id = l.order_id union all select a.party_organization_id from public.sales_orders a where a.id = l.order_id) o on true
          join core.organizations g on g.organization_id = o.party where l.block is null and l.allocated < l.approved group by 1, 2) z), '[]')));
  end loop;
  return v_out || jsonb_build_object('capacities', public.fn_capacities_of(v_t), 'sites', ops.fn_own_sites(v_t));
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_request_put(p_tenant uuid, p_template uuid, p_party uuid, p_by_party boolean, p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_id uuid; l record; v_site uuid := nullif(p ->> 'own_site', '')::uuid; v_crosses boolean;
begin
  if v_site is not null and not exists (select 1 from ops.fn_plan_sites(p_tenant) x where x.id = v_site) then raise exception 'Choose one of the sites of your organization' using errcode = 'BKORD'; end if;
  v_crosses := ops.fn_crosses(p_tenant, p_party, v_site);
  if v_crosses <> (select m.code::text in ('FIN', 'FOU') from public.templates t join public.modules m on m.id = t.module_id where t.id = p_template) then
    if v_crosses then raise exception 'These goods cross the customs border: the shipping request is a FIN or FOU' using errcode = 'BKORD'; end if;
    raise exception 'Both sides are on the mainland: the shipping request is a LIN or LOU' using errcode = 'BKORD';
  end if;
  insert into public.shipments (tenant_id, module_id, template_id, reference, is_request, asked_by_party, mot_code, description, counterparty_id, port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, trade_capacity, own_site_id, by_places, status, created_by)
    select p_tenant, t.module_id, t.id, coalesce(nullif(trim(p ->> 'reference'), ''), ops.fn_ref_next(p_tenant, 'SRQ', null)), true, p_by_party, nullif(p ->> 'mot_code', ''), nullif(trim(p ->> 'description'), ''), p_party, nullif(p ->> 'port_of_loading', ''), nullif(p ->> 'port_of_discharge', ''),
      nullif(p ->> 'incoterm', ''), nullif(p ->> 'bl_type', ''), nullif(p ->> 'bl_originals', '')::smallint, nullif(p ->> 'trade_capacity', ''), v_site, true, 'PENDING', auth.uid() from public.templates t where t.id = p_template returning id into v_id;
  for l in select (e ->> 'line_id')::uuid as line_id, sum((e ->> 'qty')::numeric) as qty from jsonb_array_elements(p -> 'lines') e group by 1 order by 1 loop
    if coalesce(l.qty, 0) <= 0 then raise exception 'Enter a quantity above 0 for every line'; end if;
    perform ops.fn_line_put(l.line_id, v_id, l.qty);
  end loop;
  perform ops.fn_request_cargo(v_id, p_tenant, p -> 'cargo');
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_load_make(p_load uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare l ops.load_plan; f public.shipments; v_ids uuid[]; v_id uuid; v_parties uuid[]; v_module text; v_eq jsonb := ops.fn_load_equipment_of(p_load); r uuid; v_offer jsonb;
begin
  select * into l from ops.load_plan x where x.id = p_load for update;
  select array_agg(s.id order by s.created_at, s.id), array_agg(distinct s.counterparty_id) into v_ids, v_parties from ops.load_request q join public.shipments s on s.id = q.request_id where q.load_id = p_load;
  perform 1 from public.shipments s where s.id = any (v_ids) order by s.id for update;
  if exists (select 1 from public.shipments s where s.id = any (v_ids) and (s.loaded_on is not null or s.status in ('COMPLETED', 'CANCELLED'))) then raise exception 'One of these shipping requests is closed or loaded already' using errcode = 'BKORD'; end if;
  select * into f from public.shipments s where s.id = v_ids[1];
  v_module := (select m.code::text from public.modules m where m.id = f.module_id);
  v_offer := (select to_jsonb(o) - 'provider' - 'key' from ops.fn_load_offers(v_ids, v_eq, true) o where o.key = l.provider_key);
  insert into public.shipments (tenant_id, module_id, template_id, reference, mot_code, truck_code, description, counterparty_id, port_of_loading, port_of_discharge, incoterm, bl_type, bl_originals, trade_capacity, own_site_id, by_places, lsp_forwarder_id, lsp_trucker_id, status, created_by)
    select l.tenant_id, f.module_id, f.template_id, '', f.mot_code, case when f.mot_code = 'DOM' then (select e.code from ops.load_equipment e where e.load_id = p_load order by e.quantity desc, e.place limit 1) end, case when cardinality(v_ids) = 1 then f.description end, case when cardinality(v_parties) = 1 then v_parties[1] end, f.port_of_loading, f.port_of_discharge,
      case when count(distinct coalesce(s.incoterm, '')) = 1 then min(s.incoterm) end, case when count(distinct coalesce(s.bl_type, '')) = 1 then min(s.bl_type) end, max(s.bl_originals), case when count(distinct coalesce(s.trade_capacity, '')) = 1 then min(s.trade_capacity) end, f.own_site_id, bool_and(s.by_places), case when v_module in ('FIN', 'FOU') then l.provider_organization_id end, case when v_module in ('LIN', 'LOU') then l.provider_organization_id end, 'PENDING', auth.uid()
    from public.shipments s where s.id = any (v_ids) returning id into v_id;
  -- before the goods come: a shipment made here may have goods of several vendors or customers
  update ops.load_plan x set shipment_id = v_id, status = 'DONE', offer = v_offer, finished_at = now(), finished_by = auth.uid() where x.id = p_load;
  insert into ops.shipment_plan (shipment_id, tenant_id, origin_site, filing_place, destination_site, planned_at, planned_by) select v_id, p.tenant_id, p.origin_site, p.filing_place, p.destination_site, p.planned_at, p.planned_by from ops.shipment_plan p where p.shipment_id = f.id;
  insert into ops.leg (shipment_id, tenant_id, seq, mode, load_type, from_code, to_code, carrier_name) select v_id, g.tenant_id, g.seq, g.mode, g.load_type, g.from_code, g.to_code, coalesce(g.carrier_name, v_offer ->> 'carrier') from ops.leg g where g.shipment_id = f.id
    on conflict (shipment_id, seq) do update set mode = excluded.mode, load_type = excluded.load_type, from_code = excluded.from_code, to_code = excluded.to_code, carrier_name = excluded.carrier_name;
  insert into ops.shipment_cargo as c (shipment_id, tenant_id, gross_kg, net_kg, volume_m3, packages, container_count, container_size)
    select v_id, l.tenant_id, coalesce((select e.quantity from ops.load_equipment e where e.load_id = p_load and e.code = 'KGM'), sum(g.gross_kg)), sum(g.net_kg), coalesce((select e.quantity from ops.load_equipment e where e.load_id = p_load and e.code = 'CBM'), sum(g.volume_m3)), sum(g.packages)::integer,
      (select sum(e.quantity)::integer from ops.load_equipment e where e.load_id = p_load and f.mot_code in ('FCL', 'CNS')), (select min(left(e.code, 2)) from ops.load_equipment e where e.load_id = p_load and f.mot_code in ('FCL', 'CNS') having count(distinct left(e.code, 2)) = 1)
    from unnest(v_ids) i (id) left join ops.shipment_cargo g on g.shipment_id = i.id
    on conflict (shipment_id) do update set gross_kg = excluded.gross_kg, net_kg = excluded.net_kg, volume_m3 = excluded.volume_m3, packages = excluded.packages, container_count = excluded.container_count, container_size = excluded.container_size;
  foreach r in array v_ids loop
    update ops.shipment_line x set shipment_id = v_id, request_id = r where x.shipment_id = r;
    delete from ops.shipment_order x where x.shipment_id = r;
    update ops.shipment_reference x set shipment_id = v_id where x.shipment_id = r and not exists (select 1 from ops.shipment_reference y where y.shipment_id = v_id and y.ref_type = x.ref_type);
    update ops.charge x set shipment_id = v_id where x.shipment_id = r;
    update ops.commercial_invoice x set shipment_id = v_id where x.shipment_id = r;
    update cst.acid x set shipment_id = v_id where x.shipment_id = r;
    update cst.declaration x set shipment_id = v_id where x.shipment_id = r;
    -- steps that began with the request go on with the shipment
    update public.shipments s set loaded_on = v_id, status = 'COMPLETED', completed_at = now(), flow_status = case when s.flow_status in ('RUNNING', 'PAUSED', 'FAILED') then 'CANCELLED' else s.flow_status end where s.id = r;
    update public.shipment_steps x set status = 'SKIPPED' where x.shipment_id = r and x.status::text in ('BLOCKED', 'PENDING', 'IN_PROGRESS');
    update public.shipment_flow x set status = 'SKIPPED' where x.shipment_id = r and x.status in ('ACTIVE', 'WAITING', 'RETRY', 'FAILED');
  end loop;
  -- organizations on a request come along when all goods are of one vendor or customer; several of them do not see each other
  if cardinality(v_parties) = 1 then
    insert into public.shipment_parties (shipment_id, organization_id, role, added_by) select distinct on (p.organization_id) v_id, p.organization_id, p.role, p.added_by from public.shipment_parties p where p.shipment_id = any (v_ids) and p.role <> 'owner' order by p.organization_id on conflict (shipment_id, organization_id) do nothing;
  end if;
  perform ops.fn_shipment_needs_order(v_id);
  perform public.fn_shipment_run(v_id);
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_booking_send(p_shipment uuid, p_blank boolean, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare s public.shipments := ops.fn_booking_mine(p_shipment); v record; v_asked jsonb; f jsonb := ops.fn_booking_fields(p_shipment);
begin
  if s.status = 'COMPLETED' or ops.fn_shipment_left(s.id) then raise exception 'The goods left already, a booking is not needed any more' using errcode = 'BKORD'; end if;
  select * into v from ops.fn_booking_provider(s.id);
  if v.name is null then raise exception 'This shipment has no service provider yet' using errcode = 'BKORD'; end if;
  perform ops.fn_places_ok(s.id);
  if exists (select 1 from jsonb_array_elements(ops.fn_booking_acids(s.id)) a where a ->> 'no' is null) then raise exception 'Fill in the ACID number before the booking is requested' using errcode = 'BKORD'; end if;
  if ops.fn_booking_ucrd(s.id) @> '{"no": null}' then raise exception 'Fill in the UCRD number before the booking is requested' using errcode = 'BKORD'; end if;
  if p_blank then
    update ops.consignment_unit u set container_no = null, loading_on = null, etd = null, eta = null, driver_name = null, driver_phone = null, seal_no = null, updated_at = now() where u.shipment_id = s.id and u.unit_type = 'TRAILER';
    -- the carrier may be the one of the agreed rate, it stays
    perform ops.fn_booking_write(s.id, (select jsonb_object_agg(k, null) from jsonb_array_elements_text(f -> 'show') k where k <> 'carrier'), 'MANUAL');
  else
    p := ops.fn_booking_of_trucks(s.id, p);
    if p ? 'units' and ops.fn_booking_units_lack(s.id) then raise exception 'Fill in the details of every truck' using errcode = 'BKORD'; end if;
    perform ops.fn_booking_write(s.id, p, 'MANUAL');
    v_asked := (select jsonb_object_agg(d.key, d.value) from jsonb_each(ops.fn_booking_details(s.id)) d where f -> 'show' ? d.key);
    if ops.fn_booking_lacks(s.id, v_asked) then raise exception 'Fill in every detail of the booking, or send it blank' using errcode = 'BKORD'; end if;
  end if;
  perform ops.fn_booking_bills_write(s.id, p -> 'bills');
  insert into ops.booking (shipment_id, tenant_id, provider_organization_id, provider_name, asked, note, sent_by) values (s.id, s.tenant_id, v.id, v.name, v_asked, nullif(btrim(p ->> 'note'), ''), auth.uid())
    on conflict (shipment_id) do update set provider_organization_id = excluded.provider_organization_id, provider_name = excluded.provider_name, asked = excluded.asked, note = excluded.note, sent_at = now(), sent_by = excluded.sent_by,
      mailed_at = null, answered_at = null, answered_by = null, answered_for = null, remark = null, confirmation_no = null;
  -- a new request has a new answer
  delete from ops.booking_loading l where l.shipment_id = s.id;
  update ops.milestone x set planned_at = null, updated_at = now() where x.shipment_id = s.id and x.event_code = 'SHIPPER_LOADED' and x.planned_at is not null;
  insert into public.workflow_notifications (tenant_id, title, message, user_ids, link_page)
    select v.id, 'A booking is requested from you', concat_ws(' · ', s.reference, (select coalesce(o.legal_name_en, o.legal_name_ar) from core.organizations o where o.organization_id = s.tenant_id)), u.ids, '/portal/bookings/' || s.id
    -- a message to nobody would be read by everyone
    from (select array_agg(x.id) as ids from public.users x where x.tenant_id = v.id and x.is_active and x.removed_at is null) u where u.ids is not null;
  return public.fn_shipment_booking(s.id);
end $function$;

CREATE OR REPLACE FUNCTION ops.fn_booking_acids(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with s as (select x.id from public.shipments x join public.modules m on m.id = x.module_id join core.organizations t on t.organization_id = x.tenant_id where x.id = p_shipment and m.code::text = 'FIN' and coalesce(left(x.port_of_discharge, 2), t.country_code::text) = 'EG' and cst.fn_acid_exempt(x.id) is null),
    p as (select y.id, y.name, y.org, count(*) over () as n from s cross join lateral (select * from ops.fn_booking_parties(s.id) union all select null, null, null where not exists (select 1 from ops.fn_booking_parties(s.id))) y)
  select jsonb_agg(jsonb_build_object('party', p.id, 'name', p.name, 'no', coalesce(
    (select a.acid_no from cst.acid a where a.shipment_id = p_shipment and a.status not in ('REJECTED', 'CANCELLED', 'EXPIRED') and (a.exporter_org_uid = p.org or p.n = 1) order by a.exporter_org_uid = p.org desc nulls last, a.created_at desc limit 1),
    (select r.ref_value from ops.shipment_reference r where p.n = 1 and r.shipment_id = p_shipment and r.ref_type = 'ACID' and r.ref_value ~ '^[0-9]{19}$'))) order by p.name) from p
$function$;

CREATE OR REPLACE FUNCTION ops.fn_booking_papers(p_shipment uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with f as (select ops.fn_booking_fields(p_shipment) as f), st as (select coalesce(ops.fn_booking_steps(p_shipment), '[]') as list),
    b as (select x.*, o.legal_name_en, o.legal_name_ar from ops.booking_bill x left join core.organizations o on o.organization_id = x.organization_id where x.shipment_id = p_shipment)
  select jsonb_build_object('units', ops.fn_booking_units(p_shipment), 'folder', public.current_tenant_id(), 'side', (select case when m.code::text in ('FIN', 'LIN') then 'SHIPPER' else 'CONSIGNEE' end from public.shipments s join public.modules m on m.id = s.module_id where s.id = p_shipment),
    'parties', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'loading', l.loading_on)) from ops.fn_booking_parties(p_shipment) p left join ops.booking_loading l on l.shipment_id = p_shipment and l.organization_id = p.id), '[]'),
    'acids', ops.fn_booking_acids(p_shipment), 'acid_exemption', public.fn_acid_exemption(p_shipment), 'ucrd', ops.fn_booking_ucrd(p_shipment), 'lcn', (select r.ref_value from ops.shipment_reference r where r.shipment_id = p_shipment and r.ref_type = 'LCND'), 'steps', st.list,
    'bills', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'party', b.organization_id, 'name', coalesce(b.legal_name_en, b.legal_name_ar), 'level', b.level, 'type', b.type, 'originals', b.originals, 'copies', b.copies,
      'draft', case when b.draft_path is not null then jsonb_build_object('path', b.draft_path, 'file', b.draft_name, 'at', b.draft_at, 'no', b.draft_no) end, 'approved', b.approved, 'decided', b.decided_at, 'note', b.note) order by coalesce(b.legal_name_en, b.legal_name_ar), b.id) from b), '[]'),
    -- what a bill of lading was before STEP 4 asked for it
    'bill_before', (select jsonb_build_object('type', s.bl_type, 'originals', s.bl_originals) from public.shipments s where s.id = p_shipment and s.bl_type is not null),
    'finished', exists (select 1 from ops.booking x where x.shipment_id = p_shipment and x.answered_at is not null) and not exists (select 1 from jsonb_array_elements(st.list) e where e ->> 'on' is null)
      and (f.f ->> 'bill' is null or exists (select 1 from b) and not exists (select 1 from b where b.approved is not true)))
  from f, st
$function$;

CREATE OR REPLACE FUNCTION public.fn_cst_declaration_save(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare v_t uuid := public.current_tenant_id(); v_id uuid := nullif(p->>'id','')::uuid; l jsonb; k jsonb; i int := 0; v_co text;
        v_dir text := case upper(coalesce(p->>'decl_type', p->>'direction', 'ICD')) when 'ECD' then 'EXPORT' when 'EXPORT' then 'EXPORT' else 'IMPORT' end;
        v_acid uuid := nullif(p->>'acid_id','')::uuid; v_acid_no text := regexp_replace(coalesce(p->>'acid_no',''), '\s', '', 'g');
        v_line uuid; v_exempt uuid; v_ucr text := nullif(regexp_replace(coalesce(p->>'ucr_no',''), '\s', '', 'g'), '');
begin
  perform public.fn_need_module('CST');
  if not public.fn_module_on(v_t, 'CST') then
    raise exception 'Customs is switched off for this organization. The Logistics Manager can switch it on in Settings.';
  end if;
  if nullif(p ->> 'request_key', '') is not null then
    v_line := cst.fn_request_seen(p ->> 'request_key', p);
    if v_line is not null then return public.fn_cst_declaration_get(v_line); end if;
  end if;
  select org_uid into v_co from core.org_tenant_link where tenant_id = v_t limit 1;
  if v_dir = 'IMPORT' and v_acid is null and v_acid_no <> '' then
    if v_acid_no !~ '^[0-9]{19}$' then raise exception 'The ACID number has 19 digits'; end if;
    select id into v_acid from cst.acid where tenant_id = v_t and acid_no = v_acid_no;
    if v_acid is null then
      insert into cst.acid(tenant_id, shipment_id, acid_no, status) values (v_t, nullif(p->>'shipment_id','')::uuid, v_acid_no, 'APPROVED')
      returning id into v_acid;
    end if;
  end if;
  if v_dir = 'EXPORT' then
    v_acid := null;
    if v_ucr !~ '^[0-9]{19}$' then raise exception 'The UCRD number has 19 digits'; end if;
    -- the number was already filled in on a step of the shipment
    if v_ucr is null then
      select r.ref_value into v_ucr from ops.shipment_reference r
        where r.shipment_id = nullif(p->>'shipment_id','')::uuid and r.tenant_id = v_t and r.ref_type = 'UCR' and r.ref_value ~ '^[0-9]{19}$';
    end if;
  else v_ucr := null; end if;
  if v_dir = 'IMPORT' and v_acid is null then v_exempt := cst.fn_acid_exempt(nullif(p->>'shipment_id','')::uuid); end if;
  if coalesce(nullif(p->>'status',''),'DRAFT') not in ('DRAFT','CANCELLED') then
    if v_dir = 'IMPORT' and v_acid is null and v_exempt is null then raise exception 'Enter the ACID number before the ICD moves on from DRAFT'; end if;
    if v_dir = 'EXPORT' and v_ucr is null then raise exception 'Enter the UCRD number before the ECD moves on from DRAFT'; end if;
  end if;
  if v_id is null then
    insert into cst.declaration(tenant_id, direction) values (v_t, v_dir) returning id into v_id;
  end if;
  -- places that the caller does not name stay as they are: an older upload does not empty them
  if p ? 'original_ids' then
    perform cst.fn_originals_set(v_id, array(select (e #>> '{}')::uuid from jsonb_array_elements(coalesce(nullif(p -> 'original_ids', 'null'::jsonb), '[]'::jsonb)) e));
  end if;
  perform set_config('cst.place_reason', coalesce(p ->> 'place_reason', ''), true);
  update cst.declaration set
    shipment_id = nullif(p->>'shipment_id','')::uuid, acid_id = v_acid, acid_exemption_id = v_exempt, ucr_no = v_ucr,
    direction = v_dir, regime = coalesce(nullif(p->>'regime',''), case v_dir when 'EXPORT' then 'EXPORT' else 'HOME_USE' end),
    declaration_no = nullif(trim(p->>'declaration_no'),''), customs_office = nullif(upper(p->>'customs_office'),''),
    loading_place = case when p ? 'loading_place' then nullif(upper(trim(p->>'loading_place')),'') else loading_place end,
    discharge_place = case when p ? 'discharge_place' then nullif(upper(trim(p->>'discharge_place')),'') else discharge_place end,
    filing_confirmed_at = case when p->>'filing_confirmed' = 'true' then case when customs_office is not distinct from nullif(upper(p->>'customs_office'),'') then coalesce(filing_confirmed_at, now()) else now() end
      when p ? 'filing_confirmed' then null else filing_confirmed_at end,
    filing_confirmed_by = case when p->>'filing_confirmed' = 'true' then auth.uid() when p ? 'filing_confirmed' then null else filing_confirmed_by end,
    currency = coalesce(nullif(upper(p->>'currency'),''),'USD'), fx_rate = nullif(p->>'fx_rate','')::numeric,
    channel = nullif(p->>'channel',''), status = coalesce(nullif(p->>'status',''),'DRAFT'),
    lodged_at = nullif(p->>'lodged_at','')::timestamptz, released_at = nullif(p->>'released_at','')::timestamptz,
    remark = nullif(p->>'remark','')
  where id = v_id;
  if not found then raise exception 'Declaration not found'; end if;
  perform set_config('cst.place_reason', '', true);
  if p ? 'lines' then
    -- a line keeps its id: customs custody, exports, paid duty and claims point to it
    begin
      delete from cst.declaration_line x where x.declaration_id = v_id
        and x.id not in (select (e->>'id')::uuid from jsonb_array_elements(p->'lines') e where coalesce(e->>'id','') <> '');
    exception when foreign_key_violation then
      raise exception 'A removed line is already in customs custody, in an export or in a claim. It has to stay in the declaration.';
    end;
    update cst.declaration_line x set line_no = -o.n
      from (select (e->>'id')::uuid as id, n from jsonb_array_elements(p->'lines') with ordinality q(e, n) where coalesce(e->>'id','') <> '') o
      where x.id = o.id and x.declaration_id = v_id and x.line_no <> o.n;
    for l in select * from jsonb_array_elements(p->'lines') loop
      i := i + 1;
      if coalesce(l->>'hs_code','') = '' then raise exception 'Line %: choose the HS code', i; end if;
      v_line := null;
      if coalesce(l->>'id','') <> '' then
        if exists (select 1 from cst.declaration_line x join goods_services.lot z on z.declaration_line_id = x.id
                   where x.id = (l->>'id')::uuid and x.declaration_id = v_id
                     and (x.item_code is distinct from nullif(l->>'item_code','') or x.quantity is distinct from round(nullif(l->>'quantity','')::numeric, 4)
                       or x.uom is distinct from nullif(upper(l->>'uom'),''))) then
          raise exception 'Line %: these goods are already in customs custody. Their code, quantity and unit cannot be changed.', i;
        end if;
        update cst.declaration_line set line_no = i, organization_uid = case when nullif(l->>'item_code','') is null then null else v_co end,
          item_code = nullif(l->>'item_code',''), description = nullif(l->>'description',''), hs_code = l->>'hs_code',
          origin_country = nullif(upper(l->>'origin_country'),''), quantity = nullif(l->>'quantity','')::numeric, uom = nullif(upper(l->>'uom'),''),
          gross_kg = nullif(l->>'gross_kg','')::numeric, net_kg = nullif(l->>'net_kg','')::numeric,
          customs_value = coalesce(nullif(l->>'customs_value','')::numeric, 0), preference = coalesce(nullif(l->>'preference',''),'NONE'),
          preference_ref = nullif(l->>'preference_ref','')
        where id = (l->>'id')::uuid and declaration_id = v_id returning id into v_line;
        delete from cst.declaration_line_invoice where declaration_line_id = v_line;
      end if;
      if v_line is null then
        insert into cst.declaration_line(declaration_id, tenant_id, line_no, organization_uid, item_code, description, hs_code, origin_country,
          quantity, uom, gross_kg, net_kg, customs_value, preference, preference_ref)
        values (v_id, v_t, i, case when nullif(l->>'item_code','') is null then null else v_co end, nullif(l->>'item_code',''),
          nullif(l->>'description',''), l->>'hs_code', nullif(upper(l->>'origin_country'),''),
          nullif(l->>'quantity','')::numeric, nullif(upper(l->>'uom'),''), nullif(l->>'gross_kg','')::numeric, nullif(l->>'net_kg','')::numeric,
          coalesce(nullif(l->>'customs_value','')::numeric, 0), coalesce(nullif(l->>'preference',''),'NONE'), nullif(l->>'preference_ref',''))
        returning id into v_line;
      end if;
      perform cst.fn_sources_put(v_line, nullif(l -> 'sources', 'null'::jsonb));
      for k in select * from jsonb_array_elements(coalesce(l->'invoice_links','[]'::jsonb)) loop
        if not exists (select 1 from ops.v_invoice_line_pick v where v.id = (k->>'invoice_line_id')::uuid and v.tenant_id = v_t
                       and v.direction = case v_dir when 'EXPORT' then 'SALE' else 'PURCHASE' end) then
          raise exception 'Line %: an % links only to % invoice lines', i, case v_dir when 'EXPORT' then 'ECD' else 'ICD' end,
            case v_dir when 'EXPORT' then 'sales' else 'purchase' end;
        end if;
        insert into cst.declaration_line_invoice(declaration_line_id, invoice_line_id, tenant_id, quantity, value)
        values (v_line, (k->>'invoice_line_id')::uuid, v_t, nullif(k->>'quantity','')::numeric, nullif(k->>'value','')::numeric)
        on conflict do nothing;
      end loop;
    end loop;
  end if;
  set constraints cst.trg_90_sources immediate;
  set constraints cst.trg_90_sources deferred;
  if nullif(p ->> 'request_key', '') is not null then perform cst.fn_request_keep(p ->> 'request_key', p, v_id); end if;
  perform cst.fn_estimate_taxes(v_id, coalesce(nullif(p->>'vat_pct','')::numeric, 14));
  return public.fn_cst_declaration_get(v_id);
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_file_open(p_shipment uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare s record; v_id uuid; v_own text; v_other text; b record;
begin
  select h.id, h.tenant_id, m.code::text as flow into s from public.shipments h join public.modules m on m.id = h.module_id where h.id = p_shipment;
  if s.flow is null or s.flow not in ('FIN', 'FOU') or not public.fn_org_module_on(s.tenant_id, 'CST') then return null; end if;
  -- the real places of both sides; the mainland is proposed while nobody has said where the organization is, and a person confirms it
  select * into b from ops.fn_shipment_sides(s.id);
  v_own := coalesce(replace(b.own_area, 'DOMESTIC', 'MAINLAND'), 'MAINLAND');
  v_other := case when b.party_country is distinct from b.own_country or b.party_area is null or b.party_area = 'DOMESTIC' and v_own = 'MAINLAND' then 'OVERSEAS' else replace(b.party_area, 'DOMESTIC', 'MAINLAND') end;
  insert into cst.customs_file (tenant_id, shipment_id, from_place, to_place) values (s.tenant_id, s.id, case when s.flow = 'FIN' then v_other else v_own end, case when s.flow = 'FIN' then v_own else v_other end)
    on conflict (shipment_id, part_no) do nothing returning id into v_id;
  if v_id is not null then insert into cst.customs_file_event (file_id, tenant_id, kind) values (v_id, s.tenant_id, 'OPENED'); end if;
  return v_id;
end $function$;

CREATE OR REPLACE FUNCTION cst.fn_file_routes(f cst.customs_file)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('code', r.code, 'needs_earlier', r.needs_earlier, 'regime', r.regime, 'built', r.built, 'fits', case when r.needs_earlier and f.earlier is false then '{}'::jsonb
      else coalesce((select jsonb_object_agg(x.purpose, x.verdict) from cst.file_fit x where x.route = r.code), '{}') end,
      'sources', cst.fn_file_sources(r.sources)) order by r.sort), '[]')
  from cst.file_route r where cst.fn_route_for(f, r)
$function$;

CREATE OR REPLACE FUNCTION public.fn_file_choose(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f cst.customs_file; r cst.file_route; v_verdict text;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'id', 'PREPARE');
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  if f.ready_at is not null then raise exception 'This file is ready for the declaration. Take that back before you change the route.'; end if;
  select * into r from cst.file_route x where x.code = p ->> 'route' and cst.fn_route_for(f, x);
  if r.code is null then raise exception 'This route does not cover the movement of the goods'; end if;
  if r.needs_earlier and f.earlier is not true then raise exception 'This route needs an earlier declaration. Enter its number first.'; end if;
  if nullif(p ->> 'purpose', '') is null then raise exception 'Choose the purpose'; end if;
  select x.verdict into v_verdict from cst.file_fit x where x.purpose = p ->> 'purpose' and x.route = r.code;
  -- what no rule covers waits for a review, it is never taken as allowed
  v_verdict := coalesce(v_verdict, 'PENDING');
  if v_verdict in ('OUT', 'PROHIBITED') then raise exception 'This route is not for this purpose. Choose another route or purpose.'; end if;
  update cst.customs_file set route = r.code, purpose = p ->> 'purpose', verdict = v_verdict, review = null, chosen_by = auth.uid(), chosen_at = now(), updated_at = now(),
    rules = jsonb_build_object('route', r.code, 'version', r.version, 'verdict', v_verdict, 'sources', cst.fn_file_sources(r.sources)) where id = f.id;
  -- papers and tasks that are done stay; what the new route does not need goes, unless somebody wrote on it
  delete from cst.customs_file_item i using cst.file_step t where i.file_id = f.id and t.code = i.step and not r.code = any (t.routes) and i.status = 'OPEN' and i.reference is null and i.note is null;
  insert into cst.customs_file_item (file_id, tenant_id, step) select f.id, f.tenant_id, t.code from cst.file_step t where r.code = any (t.routes) on conflict (file_id, step) do nothing;
  perform cst.fn_zone_permit_ticks(f.id);
  insert into cst.customs_file_event (file_id, tenant_id, kind, reference, note) values (f.id, f.tenant_id, 'CHOSEN', r.code || ' / ' || (p ->> 'purpose'), nullif(trim(p ->> 'note'), ''));
exception
  when check_violation then raise exception 'Choose the purpose';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_file_answer(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f cst.customs_file; v_moved boolean;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'id', 'PREPARE');
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  if nullif(p ->> 'from_place', '') is null or nullif(p ->> 'to_place', '') is null or nullif(p ->> 'use_code', '') is null then raise exception 'Say where the goods are now, where they go and what happens to them'; end if;
  if (p ->> 'earlier')::boolean and nullif(trim(p ->> 'earlier_ref'), '') is null then raise exception 'Enter the number of the earlier declaration'; end if;
  v_moved := (f.from_place, f.to_place, f.use_code, f.earlier) is distinct from (p ->> 'from_place', p ->> 'to_place', p ->> 'use_code', (p ->> 'earlier')::boolean);
  if v_moved and f.ready_at is not null then raise exception 'This file is ready for the declaration. Take that back before you change the movement.'; end if;
  update cst.customs_file set from_place = p ->> 'from_place', to_place = p ->> 'to_place', use_code = p ->> 'use_code', earlier = (p ->> 'earlier')::boolean, earlier_ref = nullif(trim(p ->> 'earlier_ref'), ''), covers = nullif(trim(p ->> 'covers'), ''),
    owner_id = (select u.id from public.users u where u.id = nullif(p ->> 'owner_id', '')::uuid and u.tenant_id = f.tenant_id), due_on = nullif(p ->> 'due_on', '')::date, updated_at = now() where id = f.id;
  -- a permit is for one movement
  if (f.from_place, f.to_place) is distinct from (p ->> 'from_place', p ->> 'to_place') then delete from cst.zone_permit z where z.file_id = f.id; end if;
  -- another movement needs its route chosen again
  if v_moved then
    update cst.customs_file set route = null, purpose = null, verdict = null, rules = null, chosen_by = null, chosen_at = null, review = null where id = f.id;
    insert into cst.customs_file_event (file_id, tenant_id, kind, note) values (f.id, f.tenant_id, 'ANSWERED', concat_ws(' > ', p ->> 'from_place', p ->> 'to_place', p ->> 'use_code'));
  end if;
exception
  when check_violation then raise exception 'Say where the goods are now, where they go and what happens to them';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_file_item_save(p jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f cst.customs_file; i cst.customs_file_item; t cst.file_step; v_status text := p ->> 'status'; v_ref text := nullif(trim(p ->> 'reference'), ''); v_until date := nullif(p ->> 'valid_until', '')::date; v_note text := nullif(trim(p ->> 'note'), '');
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change((select x.file_id::text from cst.customs_file_item x where x.id = (p ->> 'id')::bigint), 'PREPARE');
  if f.closed_at is not null then raise exception 'This customs file is closed. Open it again first.'; end if;
  select * into i from cst.customs_file_item x where x.id = (p ->> 'id')::bigint for update;
  select * into t from cst.file_step where code = i.step;
  if t.code = 'ZONE' and (cst.fn_is_zone(f.from_place) or cst.fn_is_zone(f.to_place)) then raise exception 'Enter the permit of the zone authority in the part PERMIT OF THE ZONE'; end if;
  if v_status = 'DONE' and t.kind = 'DOC' and v_ref is null then raise exception 'Enter the number or name of the paper'; end if;
  if v_status = 'DONE' and v_until < current_date then raise exception 'This paper is no longer valid. Enter the new one.'; end if;
  if v_status = 'NOT_NEEDED' and v_note is null then raise exception 'Say why this is not needed'; end if;
  if v_status = 'NOT_NEEDED' and not t.only_when then raise exception 'This route always needs it. It cannot be left out.'; end if;
  if v_status = 'OPEN' and i.status <> 'OPEN' and f.ready_at is not null and t.stage = 'PREPARE' then raise exception 'This file is ready for the declaration. Take that back first.'; end if;
  update cst.customs_file_item set status = v_status, reference = v_ref, valid_until = v_until, note = v_note, updated_at = now(), done_by = case when v_status <> 'OPEN' then auth.uid() end, done_at = case when v_status <> 'OPEN' then now() end where id = i.id;
exception
  when check_violation or not_null_violation then raise exception 'Choose open, done or not needed';
end $function$;

CREATE OR REPLACE FUNCTION public.fn_file_step(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f cst.customs_file; x record; e cst.customs_file_event; v_do text := p ->> 'action'; v_note text := nullif(trim(p ->> 'note'), ''); v_id uuid; v_state text;
begin
  perform public.fn_need_module('CST');
  f := cst.fn_file_for_change(p ->> 'id', case when v_do in ('REVIEW_AGREED', 'REVIEW_REFUSED', 'READY', 'CLOSED', 'REOPENED') then 'APPROVE' else 'PREPARE' end);
  v_state := cst.fn_file_state(f);
  select * into x from cst.fn_file_facts(f.id);
  if v_state = 'CLOSED' and v_do is distinct from 'REOPENED' then raise exception 'This customs file is closed. Open it again first.'; end if;
  if v_do = 'REVIEW_ASKED' then
    if v_note is null then raise exception 'Say what the reviewer has to decide'; end if;
    if f.route is not null or f.use_code is null then raise exception 'A review is asked for when no route fits the movement'; end if;
    update cst.customs_file set review = 'ASKED', chosen_by = auth.uid(), updated_at = now() where id = f.id;
  elsif v_do in ('REVIEW_AGREED', 'REVIEW_REFUSED') then
    if v_state <> 'REVIEW' then raise exception 'This file does not wait for a review'; end if;
    perform cst.fn_two_people(f.tenant_id, f.chosen_by);
    if v_note is null then raise exception 'Name the text or the person the decision stands on'; end if;
    if f.route is null and v_do = 'REVIEW_AGREED' then raise exception 'No route was chosen. Say in the refusal which movement or route is right.'; end if;
    if v_do = 'REVIEW_AGREED' then update cst.customs_file set review = 'AGREED', updated_at = now() where id = f.id;
    else update cst.customs_file set review = null, route = null, purpose = null, verdict = null, rules = null, updated_at = now() where id = f.id; end if;
  elsif v_do = 'READY' then
    if v_state <> 'PREPARE' then raise exception 'This file cannot be made ready now'; end if;
    perform cst.fn_two_people(f.tenant_id, f.chosen_by);
    if (cst.fn_is_zone(f.from_place) or cst.fn_is_zone(f.to_place)) and not exists (select 1 from cst.zone_permit z where z.file_id = f.id and (z.valid_until is null or z.valid_until >= current_date)) then raise exception 'The zone authority gives its permit first. Enter a permit that is still valid.'; end if;
    if exists (select 1 from cst.customs_file_item i join cst.file_step t on t.code = i.step where i.file_id = f.id and i.status = 'OPEN' and t.stage = 'PREPARE') then raise exception 'Papers or tasks before the declaration are still open'; end if;
    if exists (select 1 from cst.customs_file_item i where i.file_id = f.id and i.status = 'DONE' and i.valid_until < current_date) then raise exception 'A paper of this file is no longer valid'; end if;
    -- nobody has approved the rules as a lawyer yet: the approver says who checked them
    if v_note is null then raise exception 'Say who checked the rules of this route: the customs broker or a legal reviewer'; end if;
    update cst.customs_file set ready_at = now(), ready_by = auth.uid(), updated_at = now() where id = f.id;
  elsif v_do = 'NOT_READY' then
    if f.ready_at is null or x.submitted then raise exception 'The declaration was sent already, or the file is not ready'; end if;
    if v_note is null then raise exception 'Enter the reason'; end if;
    update cst.customs_file set ready_at = null, ready_by = null, updated_at = now() where id = f.id;
  elsif v_do = 'SPLIT' then
    if v_note is null then raise exception 'Say which goods go into the new part'; end if;
    if x.submitted then raise exception 'The declaration was sent already. It cannot be split here.'; end if;
    insert into cst.customs_file (tenant_id, shipment_id, part_no, covers, from_place, to_place, owner_id, due_on)
      select f.tenant_id, f.shipment_id, max(c.part_no) + 1, left(v_note, 500), f.from_place, f.to_place, f.owner_id, f.due_on from cst.customs_file c where c.shipment_id = f.shipment_id returning id into v_id;
    insert into cst.customs_file_event (file_id, tenant_id, kind, note) values (v_id, f.tenant_id, 'OPENED', left(v_note, 1000));
  elsif v_do = 'TAKEN_BACK' then
    select * into e from cst.customs_file_event h where h.id = (p ->> 'event')::bigint and h.file_id = f.id;
    if e.id is null or e.kind not in ('SUBMITTED', 'REGISTERED', 'HOLD', 'HOLD_OVER', 'INSPECTED', 'ASSESSED', 'RELEASED', 'LEFT') then raise exception 'Only what the authority did can be taken back'; end if;
    if exists (select 1 from cst.customs_file_event h where h.takes_back = e.id) then raise exception 'This line is taken back already'; end if;
    if exists (select 1 from cst.customs_file_event h where h.file_id = f.id and h.id > e.id and h.kind in ('SUBMITTED', 'REGISTERED', 'HOLD', 'HOLD_OVER', 'INSPECTED', 'ASSESSED', 'RELEASED', 'LEFT', 'CANCELLED')
        and not exists (select 1 from cst.customs_file_event b where b.takes_back = h.id)) then raise exception 'Take back the later lines first'; end if;
    if v_note is null then raise exception 'Enter the reason'; end if;
    insert into cst.customs_file_event (file_id, tenant_id, kind, takes_back, reference, note) values (f.id, f.tenant_id, 'TAKEN_BACK', e.id, e.reference, left(v_note, 1000));
    return f.id;
  elsif v_do = 'CLOSED' then
    if v_state <> 'LEFT' then raise exception 'A file is closed after the goods have left customs'; end if;
    perform cst.fn_two_people(f.tenant_id, f.chosen_by);
    if x.holds > 0 then raise exception 'An authority still holds these goods. Write down first that the hold is over.'; end if;
    if exists (select 1 from cst.customs_file_item i where i.file_id = f.id and i.status = 'OPEN') then raise exception 'Papers or tasks of this file are still open'; end if;
    if coalesce(x.left_packages, x.released_packages) is distinct from x.released_packages and v_note is null then raise exception 'Fewer packages left than customs released. Say what happened to the rest.'; end if;
    update cst.customs_file set closed_at = now(), closed_by = auth.uid(), updated_at = now() where id = f.id;
  elsif v_do = 'REOPENED' then
    if v_state <> 'CLOSED' then raise exception 'This file is open'; end if;
    if v_note is null then raise exception 'Enter the reason'; end if;
    update cst.customs_file set closed_at = null, closed_by = null, updated_at = now() where id = f.id;
  else raise exception 'Unknown step'; end if;
  insert into cst.customs_file_event (file_id, tenant_id, kind, note) values (f.id, f.tenant_id, v_do, left(v_note, 1000));
  return coalesce(v_id, f.id);
end $function$;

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
    'reports', cst.fn_broker_reports(f.shipment_id), 'papers', cst.fn_papers(f.id), 'permit', cst.fn_zone_permit_of(f));
end $function$;

CREATE OR REPLACE FUNCTION public.fn_pv2_save_partner(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_t uuid := fn_pv2_tenant(nullif(p->>'tenant_id','')::uuid);
  v_rel uuid := nullif(p->>'rel_id','')::uuid; v_org uuid; v_code text;
  v_tax text := regexp_replace(coalesce(p->>'tax',''),'[^0-9A-Za-z]','','g');
  v_cnt text := upper(nullif(p->>'country',''));
  v_can_edit boolean := fn_has_perm('partners.edit');
  v_roles text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p->'roles','[]'::jsonb)) x), '{}');
  v_type text := nullif(p->>'org_type','');
  r text;
begin
  if not (v_can_edit or fn_has_perm('partners.view')) then raise exception 'Not allowed'; end if;
  perform public.fn_data_entry_check(v_t, 'EXT', p->>'via');
  if not is_platform_admin() and exists (select 1 from unnest(v_roles) x join role_types rt on rt.code=x where rt.portal_only) then
    raise exception 'Bank, government, NGO and embassy organizations are managed by the Portal Team';
  end if;
  if v_cnt is not null and not exists (select 1 from countries where code=v_cnt) then raise exception 'Unknown country %', v_cnt; end if;

  if v_type is not null and not exists (select 1 from core.org_type where code=v_type) then raise exception 'Unknown organization type'; end if;

  if v_rel is null then
    if coalesce(trim(p->>'name'),'')='' then raise exception 'Name is required'; end if;
    -- a person says where it is; a list that is loaded may say it, and the booking asks for what is missing
    if v_cnt = 'EG' and coalesce(p->>'via','') = '' and v_cnt = (select o.country_code from core.organizations o where o.organization_id = v_t) then perform core.fn_area_given(p->>'area', p->>'zone'); end if;
    if v_tax <> '' and v_cnt is not null then
      select org_id into v_org from org_identifiers where id_type='TAX' and country_code=v_cnt and value=v_tax limit 1;
    end if;
    if v_org is null then
      v_org := core.org_create(trim(p->>'name'), case when v_cnt is not null then nullif(p->>'tax','') end, v_cnt, nullif(p->>'legal_name_local',''), v_t);
      -- an organization that already exists keeps its own type
      if v_type is not null then update core.organizations set org_type = v_type where organization_id = v_org; end if;
    end if;
    if exists (select 1 from partner_relationships where tenant_id=v_t and partner_org_id=v_org) then
      raise exception 'This organization is already an external organization (%)', (select partner_code from partner_relationships where tenant_id=v_t and partner_org_id=v_org);
    end if;
    v_code := coalesce(nullif(trim(p->>'partner_code'),''), fn_pv2_next_code(v_t, coalesce(v_roles[1],'VND')));
    insert into partner_relationships(tenant_id, entity_id, partner_org_id, partner_code, alias, approval_status, is_active)
    values (v_t, (select id from tenant_entities where tenant_id=v_t and is_main), v_org, v_code, nullif(p->>'alias',''),
            case when v_can_edit then 'approved' else 'pending' end, coalesce((p->>'is_active')::boolean, true))
    returning id into v_rel;
    perform core.fn_area_start(v_rel, v_cnt, p->>'area', p->>'zone');
  else
    select partner_org_id into v_org from partner_relationships where id=v_rel and (tenant_id=v_t or is_platform_admin());
    if v_org is null then raise exception 'Not found'; end if;
    if not v_can_edit then raise exception 'Not allowed'; end if;
    update partner_relationships set alias = coalesce(p->>'alias', alias), is_active = coalesce((p->>'is_active')::boolean, is_active),
      partner_code = coalesce(nullif(trim(p->>'partner_code'),''), partner_code), updated_at=now() where id=v_rel;
    if fn_can_edit_org(v_org) then
      perform core.org_set_country(v_org, v_cnt);
      update core.organization_partners cp set display_name = trim(p->>'name')
        from core.organizations o where o.organization_id = v_org and cp.partner_uid = o.org_uid and cp.display_name = o.legal_name_en
         and nullif(trim(p->>'name'),'') is not null;
      update core.organizations set legal_name_en = coalesce(nullif(trim(p->>'name'),''), legal_name_en),
        legal_name_ar = coalesce(nullif(p->>'legal_name_local',''), case when legal_name_ar = legal_name_en then coalesce(nullif(trim(p->>'name'),''), legal_name_en) else legal_name_ar end),
        org_type = case when p ? 'org_type' then v_type else org_type end,
        updated_at = now() where organization_id = v_org;
      if v_tax <> '' and coalesce(v_cnt,(select country_code::text from core.organizations where organization_id=v_org)) is not null then
        insert into org_identifiers(org_id,id_type,country_code,value) values (v_org,'TAX',coalesce(v_cnt,(select country_code::text from core.organizations where organization_id=v_org)),v_tax);
      end if;
    end if;
  end if;

  foreach r in array v_roles loop
    if r in (select code from role_types) and not exists (select 1 from relationship_roles where relationship_id=v_rel and role_type=r and is_active) then
      insert into relationship_roles(relationship_id, tenant_id, role_type) values (v_rel, v_t, r);
    end if;
  end loop;
  return v_rel;
end $function$;

CREATE OR REPLACE FUNCTION public.fn_request_stakeholder(p_name text, p_tax_id text, p_country text DEFAULT 'EG'::text, p_category text DEFAULT 'OTHER'::text, p_email text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_company uuid DEFAULT NULL::uuid, p_area text DEFAULT NULL::text, p_zone text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_company uuid := coalesce(p_company, current_tenant_id()); v_id uuid; v_mgr boolean; v_link record; v_status text; v_key text;
        v_country text := upper(coalesce(nullif(btrim(p_country),''),'EG')); v_temp boolean := coalesce(btrim(p_tax_id),'') = '';
        v_cat stakeholder_category := (case when upper(coalesce(p_category,'')) in ('VENDOR','CUSTOMER','BROKER','FREIGHT_2PL','FREIGHT_3PL','PORT_AUTHORITY','GOVERNMENT','OTHER') then upper(p_category) else 'OTHER' end)::stakeholder_category;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if not (is_platform_admin() or v_company = current_tenant_id()) then raise exception 'You can only add external organizations for your own organization'; end if;
  if coalesce(btrim(p_name),'') = '' and v_temp then raise exception 'An external organization needs at least a name or a tax ID'; end if;
  v_key := fn_partner_find(p_tax_id, p_name, p_country, v_company);
  if v_key is not null then
    v_id := fn_partner_stakeholder(v_key, v_company);
    return jsonb_build_object('id', v_id, 'partner', v_key,
      'status', (select approval_status from tenant_stakeholders where tenant_id = v_company and stakeholder_id = v_id),
      'temporary', not (select tax_id_verified from core.organizations where organization_id = v_id));
  end if;
  perform public.fn_data_entry_check(v_company, 'EXT', null);
  -- older callers send no area; the booking asks for it then
  if p_area is not null and v_country = 'EG' then perform core.fn_area_given(p_area, p_zone); end if;
  v_mgr := is_platform_admin() or coalesce(me_role() in ('logistics_manager','stakeholder_admin'), false);
  if not v_mgr then
    declare v_allowed text[] := fn_my_partner_types();
    begin
      if coalesce(array_length(v_allowed, 1), 0) = 0 then
        raise exception 'Only Sales, Purchasing and Logistics can request a new external organization; ask your Logistics Manager';
      end if;
      if not (v_cat::text = any(v_allowed)) then
        if array_length(v_allowed, 1) = 1 then v_cat := v_allowed[1]::stakeholder_category;
        else raise exception 'Your department can add % only', array_to_string(v_allowed, ', '); end if;
      end if;
    end;
  end if;

  if v_temp then
    select s.organization_id into v_id from core.organizations s join tenant_stakeholders ts on ts.stakeholder_id = s.organization_id and ts.tenant_id = v_company
     where lower(regexp_replace(btrim(s.legal_name_en), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(p_name), '\s+', ' ', 'g'))
     order by s.tax_id_verified desc limit 1;
    if v_id is null then
      v_id := core.org_create(btrim(p_name), null, v_country, null, null, p_email, p_phone, false);
    end if;
  else
    select x into v_id from core.orgs_by_tax(v_country, p_tax_id) x where core.portal_account(x) is distinct from 'platform' limit 1;
    if v_id is null then
      if coalesce(btrim(p_name),'') = '' then raise exception 'The external organization name is required for a new external organization (tax ID %)', p_tax_id; end if;
      v_id := core.org_create(btrim(p_name), btrim(p_tax_id), v_country, null, null, p_email, p_phone);
    end if;
  end if;

  select * into v_link from tenant_stakeholders where tenant_id = v_company and stakeholder_id = v_id;
  if not found then
    v_status := case when v_mgr then 'approved' else 'pending' end;
    insert into tenant_stakeholders (tenant_id, stakeholder_id, category, is_active, approval_status, requested_by, requested_at, decided_by, decided_at)
    values (v_company, v_id, v_cat, true, v_status, auth.uid(), now(), case when v_mgr then auth.uid() end, case when v_mgr then now() end);
    perform core.fn_area_start((select c.id from core.organization_partners c join core.organizations t on t.org_uid = c.organization_uid join core.organizations o on o.org_uid = c.partner_uid where t.organization_id = v_company and o.organization_id = v_id), v_country, p_area, p_zone);
  else
    v_status := v_link.approval_status;
    if v_status = 'rejected' and v_mgr then
      update tenant_stakeholders set approval_status = 'approved', decided_by = auth.uid(), decided_at = now() where tenant_id = v_company and stakeholder_id = v_id;
      v_status := 'approved';
    end if;
  end if;
  return jsonb_build_object('id', v_id, 'status', v_status, 'temporary', not (select tax_id_verified from core.organizations where organization_id = v_id));
end $function$;

-- 6. Rights ----------------------------------------------------------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['ops.fn_area_of(uuid, uuid, uuid)', 'ops.fn_crosses(uuid, uuid, uuid, uuid)', 'ops.fn_shipment_sides(uuid)', 'ops.fn_places_ok(uuid)', 'ops.fn_own_sites(uuid)', 'cst.fn_acid_exempt(uuid)', 'cst.fn_acid_exempt_may(uuid)', 'cst.fn_is_zone(text)',
    'cst.fn_zone_permit_of(cst.customs_file)', 'cst.fn_zone_permit_ticks(uuid)', 'cst.trg_permit_first()', 'cst.fn_route_for(cst.customs_file, cst.file_route)', 'core.fn_area_given(text, text)', 'core.fn_area_start(uuid, text, text, text)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['public.fn_site_areas(uuid)', 'public.fn_site_area_save(uuid, text, text, uuid)', 'public.fn_acid_exemption(uuid)', 'public.fn_acid_exemption_save(uuid, jsonb)', 'public.fn_zone_permit_save(jsonb)',
    'public.fn_party_area_save(uuid, text, text)', 'public.fn_shipment_start_choices(uuid)', 'public.fn_request_stakeholder(text, text, text, text, text, text, uuid, text, text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
-- the declaration is saved with the rights of the person
grant execute on function cst.fn_acid_exempt(uuid) to authenticated;

select public.fn_app_change_note('Shipments', 'The places of both sides decide the flow of a new shipping request: with a free zone or economic zone on either side, or another country, it is a FIN or FOU, and only mainland to mainland is a LIN or LOU. The Logistics team says where an external organization and its sites are, and which zone; for a new one in Egypt this is required. The booking checks both places again. Shipments from before keep their flow.');
select public.fn_app_change_note('Shipments', 'A purchase inside Egypt with a zone on one side can go without an ACID when the Logistics Director, the Logistics Manager or a customs approver records the reason and the paper (STEP 4). It counts for the same vendor and the same places, and ends when one of them changes.');
select public.fn_app_change_note('Customs', 'Every transaction of a free zone or economic zone starts with the permit of the zone authority. CUSTOMS FILES has the part PERMIT OF THE ZONE with the 55 declaration procedures of the zone authorities, and the ECD or ICD goes on only when the permit is there. A customs file opens with the real places, and the seller gets export routes and the buyer import routes.');
