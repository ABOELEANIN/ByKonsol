-- Courier and tracking number of a shipment, and 17TRACK in the list of outside services (owner, 26 Dec 2026:
-- "Yes, build it with 17TRACK", Portal Admins first). The number is kept in ops.shipment_reference (COURIER, COURIER_NO).
-- 17TRACK is switched OFF. Its key is not in the database: TRACK17_API_KEY on the server. Its terms allow internal use;
-- showing the data to customers needs its written consent, so switching it on asks for a deliberate override.
create function public.fn_shipment_courier(p_shipment uuid)
 returns jsonb language sql stable set search_path to '' as $$
  select jsonb_build_object(
    'courier', (select nullif(r.ref_value, '') from ops.shipment_reference r where r.shipment_id = s.id and r.ref_type = 'COURIER'),
    'number', (select nullif(r.ref_value, '') from ops.shipment_reference r where r.shipment_id = s.id and r.ref_type = 'COURIER_NO'))
  from public.shipments s where s.id = p_shipment
$$;
comment on function public.fn_shipment_courier(uuid) is 'Courier and tracking number of a shipment, from ops.shipment_reference.';

create function public.fn_shipment_courier_save(p_shipment uuid, p_data jsonb)
 returns jsonb language plpgsql set search_path to '' as $$
declare
  ten uuid;
  v_courier text := coalesce(upper(trim(p_data ->> 'courier')), '');
  v_no text := upper(regexp_replace(coalesce(p_data ->> 'number', ''), '\s', '', 'g'));
begin
  select s.tenant_id into ten from public.shipments s where s.id = p_shipment;
  if ten is null then raise exception 'Shipment not found'; end if;
  if (v_courier = '') <> (v_no = '') then raise exception 'Enter both the courier and the tracking number'; end if;
  if v_courier not in ('', 'DHL', 'FEDEX', 'UPS', 'ARAMEX', 'EGYPTPOST', 'BOSTA', 'SMSA', 'TNT', 'OTHER') then raise exception 'Choose a courier from the list'; end if;
  if v_no <> '' and v_no !~ '^[A-Z0-9-]{5,50}$' then raise exception 'A tracking number has 5 to 50 letters, digits or dashes'; end if;
  -- an emptied box keeps its row with an empty value: only managers may remove rows here
  insert into ops.shipment_reference as x (shipment_id, tenant_id, ref_type, ref_value, source)
  select p_shipment, ten, r.kind, r.value, 'MANUAL' from (values ('COURIER', v_courier), ('COURIER_NO', v_no)) r(kind, value)
  where r.value <> '' or exists (select 1 from ops.shipment_reference o where o.shipment_id = p_shipment and o.ref_type = r.kind)
  on conflict (shipment_id, ref_type) do update set ref_value = excluded.ref_value, source = excluded.source, updated_at = now();
  return public.fn_shipment_courier(p_shipment);
end $$;
comment on function public.fn_shipment_courier_save(uuid, jsonb) is 'Saves courier and tracking number of a shipment in ops.shipment_reference.';

revoke all on function public.fn_shipment_courier(uuid), public.fn_shipment_courier_save(uuid, jsonb) from public, anon;
grant execute on function public.fn_shipment_courier(uuid), public.fn_shipment_courier_save(uuid, jsonb) to authenticated, service_role;

with p as (
  insert into intel.api_providers (
    code, provider_name, provider_website, official_documentation_url, registration_url, openapi_documentation_url,
    description, industry, category, subcategory, api_type, authentication_type, api_key_required, free_access_status,
    free_requests_monthly, rate_limits, commercial_use_allowed, license, supported_formats, supported_protocols,
    historical_data_available, realtime_data_available, geographic_coverage, self_hostable, status, verification_status,
    verification_note, last_verified_at, connector_key, enabled)
  values (
    'TRACK17', '17TRACK courier tracking', 'https://www.17track.net', 'https://api.17track.net/en/doc?version=v2.4',
    'https://www.17track.net/en/api', null,
    'Where a parcel is, for DHL, FedEx, UPS, Aramex, Egypt Post, Bosta, SMSA and many other couriers.',
    'SHARED', 'Courier tracking', 'Parcels', 'REST', 'API key', true, 'FREE_LIMITED', null,
    '3 questions a second; 200 parcels free once, then paid in packs that last 12 months; a parcel is counted once', 'UNCLEAR',
    'Internal use only; showing the data to customers needs written consent of 17TRACK', array['JSON'], array['HTTPS'],
    false, true, 'Worldwide', false, 'ACTIVE', 'DOCS_VERIFIED', 'Read in the public guide, not called yet', now(), 'track17', false)
  returning id
), c as (
  insert into intel.api_credentials (provider_id, credential_name, credential_type, environment_variable_name)
  select id, '17TRACK security key', 'API_KEY', 'TRACK17_API_KEY' from p
)
insert into intel.api_endpoints (provider_id, endpoint_key, endpoint_name, endpoint_url, http_method, description, category,
  required_parameters, optional_parameters, authentication_required, response_format)
select p.id, e.key, e.name, 'https://api.17track.net/track/v2.4/' || e.key, 'POST', e.note, 'Courier tracking', e.need::jsonb, e.may::jsonb, true, 'JSON'
from p, (values
  ('register', 'Follow a parcel', 'Counts one parcel, the first time only.', '["number"]', '["carrier"]'),
  ('gettrackinfo', 'Where a parcel is', 'Status and events of a followed parcel. Free.', '["number"]', '["carrier"]'),
  ('getquota', 'Parcels left', 'How many parcels can still be followed. Free, used by TEST.', '[]', '[]')
) e(key, name, note, need, may);

select public.fn_app_change_note('Shipments', 'New card COURIER on the page of a shipment: choose the courier (DHL, FedEx, UPS, Aramex, Egypt Post, Bosta, SMSA, TNT or another), enter the tracking number and open the tracking page with TRACK. Portal Admins also see LIVE STATUS, which asks 17TRACK once its key is on the server and it is switched on in API INTEGRATIONS.');
