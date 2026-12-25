-- The list of outside data services keeps only OURAIRPORTS, VALHALLA and OPENSKY (owner, 25 Dec 2026).
-- The other 19 were switched off and unused. Their endpoints, credential names, jobs and call counts go with them
-- (on delete cascade). Rows already fetched, such as intel.aviation_weather, stay without a source.
do $$
begin
  if exists (
    select 1 from intel.api_providers
    where enabled and code not in ('OURAIRPORTS', 'VALHALLA', 'OPENSKY')
  ) then
    raise exception 'A service on the delete list is switched on';
  end if;
end $$;

delete from intel.api_providers
where code in (
  'ADSB_FI', 'ADSB_LOL', 'ADSBDB', 'ADSBX', 'AIRLABS', 'AIRPLANES_LIVE', 'AISSTREAM', 'AVIATIONSTACK',
  'BARENTSWATCH_AIS', 'GFW', 'NOAA_AWC', 'NOAA_COOPS', 'OAG', 'OPEN_METEO', 'OPENROUTESERVICE', 'PELYR',
  'UNLOCODE', 'VESSELAPI', 'WITS_TRAINS'
);

select public.fn_app_change_note('Integrations', 'The API integrations page lists only three outside services: OurAirports (airports), Valhalla (truck routes) and OpenSky (live flights). The 19 services that nothing used are removed.');
