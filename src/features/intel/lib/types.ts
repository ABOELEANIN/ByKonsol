import type { Logger } from './http'

/** A normalized aviation row, as accepted by public.fn_intel_upsert_aviation. */
export type AviationRow = {
  record_key: string
  record_kind: 'AIRCRAFT_STATE' | 'FLIGHT'
  flight_number?: string | null
  callsign?: string | null
  airline_code?: string | null
  aircraft_icao24?: string | null
  aircraft_registration?: string | null
  aircraft_type?: string | null
  origin_airport?: string | null
  destination_airport?: string | null
  scheduled_departure?: string | null
  scheduled_arrival?: string | null
  estimated_departure?: string | null
  estimated_arrival?: string | null
  actual_departure?: string | null
  actual_arrival?: string | null
  flight_status?: string | null
  latitude?: number | null
  longitude?: number | null
  altitude_m?: number | null
  speed_kmh?: number | null
  heading_deg?: number | null
  on_ground?: boolean | null
  origin_country?: string | null
  position_at?: string | null
  source_record_id?: string | null
  raw_payload?: unknown
}

export type WeatherRow = {
  station_icao: string
  report_type: 'METAR' | 'TAF'
  observed_at: string | null
  raw_text: string
  flight_category?: string | null
  temp_c?: number | null
  wind_dir_deg?: number | null
  wind_speed_kt?: number | null
  visibility?: string | null
  raw_payload?: unknown
}

export type AirportRow = {
  ident: string
  iata_code: string | null
  icao_code: string | null
  name: string
  airport_type: string | null
  latitude: number | null
  longitude: number | null
  country_code: string | null
  municipality: string | null
}

/** What a connector run hands back to the sync runner. */
export type SyncResult = {
  fetched: number
  aviation?: AviationRow[]
  weather?: WeatherRow[]
  airports?: AirportRow[]
  maritime?: Record<string, unknown>[]
}

export type ConnectorCtx = {
  log: Logger
  env: Record<string, string | undefined>
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}

export type Connector = {
  provider: string
  /** env var names that must be set before this connector may run */
  requiredEnv: string[]
  /** run one job's endpoint */
  run(endpoint: string, params: Record<string, unknown>, ctx: ConnectorCtx): Promise<SyncResult>
  /** cheapest possible call to prove connectivity and credentials */
  test(ctx: ConnectorCtx): Promise<{ ok: boolean; detail: string }>
}
