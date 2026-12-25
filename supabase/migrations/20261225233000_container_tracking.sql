-- Container tracking joins the calls of Panvaya (owner, 25 Dec 2026: "Yes, build it and run the trial"). Portal Admins only.
insert into intel.api_endpoints (provider_id, endpoint_key, endpoint_name, endpoint_url, http_method, description, category,
  required_parameters, optional_parameters, authentication_required, response_format)
select id, 'track_ocean', 'Track a container', 'https://api.panvaya.com/api/v1/track/ocean', 'POST',
  'Journey, events and last known position of a container. Every answer costs 2 credits.', 'Container tracking',
  '["container"]'::jsonb, '["shipping_line_scac","include_route_data"]'::jsonb, true, 'JSON'
from intel.api_providers where code = 'PANVAYA';

select public.fn_app_change_note('Operations', 'New page CONTAINER TRACKING for Portal Admins: type a container number and see its ports, arrival and departure times, every event the shipping line reported and the last known position. It asks Panvaya, and every answer costs 2 credits.');
