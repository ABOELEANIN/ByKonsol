-- Panvaya in the list of outside services: port-to-port sailings of many ocean carriers (owner, 25 Dec 2026).
-- Switched OFF. Its key is not in the database: PANVAYA_API_KEY on the server. Not cleared for commercial use until
-- Panvaya allows in writing that customers see the data, so switching it on asks for a deliberate override.
with p as (
  insert into intel.api_providers (
    code, provider_name, provider_website, official_documentation_url, registration_url, openapi_documentation_url,
    description, industry, category, subcategory, api_type, authentication_type, api_key_required, free_access_status,
    free_requests_monthly, rate_limits, commercial_use_allowed, license, supported_formats, supported_protocols,
    historical_data_available, realtime_data_available, geographic_coverage, self_hostable, status, verification_status,
    verification_note, last_verified_at, connector_key, enabled)
  values (
    'PANVAYA', 'Panvaya sailing schedules', 'https://panvaya.com', 'https://panvaya.com/developers',
    'https://panvaya.com/register', 'https://api.panvaya.com/api/v1/openapi.json',
    'Port-to-port sailings of many ocean carriers: departure, arrival, vessel, voyage and transshipments.',
    'MARITIME', 'Sailing schedules', 'Port to port', 'REST', 'API key', true, 'FREE_LIMITED', 20,
    '5 searches a minute; 5 credits for each carrier with sailings; 100 free credits a month', 'UNCLEAR',
    'No terms for showing the data to customers found on 25 Dec 2026; written permission needed', array['JSON'], array['HTTPS'],
    false, true, 'Worldwide', false, 'ACTIVE', 'DOCS_VERIFIED', 'Read in the public guide, not called yet', now(), 'panvaya', false)
  returning id
), c as (
  insert into intel.api_credentials (provider_id, credential_name, credential_type, environment_variable_name)
  select id, 'Panvaya API key', 'API_KEY', 'PANVAYA_API_KEY' from p
)
insert into intel.api_endpoints (provider_id, endpoint_key, endpoint_name, endpoint_url, http_method, description, category,
  required_parameters, optional_parameters, authentication_required, response_format)
select p.id, e.key, e.name, 'https://api.panvaya.com/api/v1' || e.path, e.method, e.note, e.category, e.need::jsonb, e.may::jsonb, true, 'JSON'
from p, (values
  ('schedules_search', 'Search sailings', '/schedules/search', 'POST', 'Sailings between two UN/LOCODE ports. Costs credits.',
    'Sailing schedules', '["origin","destination"]', '["date","weeks","carriers"]'),
  ('usage', 'Credits left', '/usage', 'GET', 'Balance and enabled products. Free, used by TEST.', 'Account', '[]', '[]')
) e(key, name, path, method, note, category, need, may);

select public.fn_app_change_note('Integrations', 'The API integrations page lists a fourth outside service, switched off: Panvaya, for port-to-port sailings of ocean carriers. It works only after its key is on the server and a Portal Admin switches it on.');
