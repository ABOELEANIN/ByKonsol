export type Tab = 'REGISTRY' | 'CONNECTIONS' | 'DATA' | 'MONITORING'
export type Kind = 'AVIATION' | 'MARITIME' | 'WEATHER' | 'AIRPORT'

/** One data source as public.fn_intel_providers lists it. */
export type Provider = {
  code: string
  provider_name: string
  category: string
  industry?: string
  authentication_type?: string | null
  commercial_use_allowed?: string | null
  connector_key?: string | null
  credentials_missing?: number | null
  enabled?: boolean | null
  free_access_status: string
  health: string
  last_error_at?: string | null
  last_success_at?: string | null
  license?: string | null
  rate_limits?: string | null
  status?: string | null
  verification_status?: string | null
}
/** A sync job of a data source (public.fn_intel_provider, fn_intel_monitor). */
export type Job = {
  id?: string
  job_key: string
  endpoint?: string | null
  enabled?: boolean | null
  status?: string | null
  sync_frequency?: string | null
  attempts?: number | null
  fetched?: number | null
  inserted?: number | null
  updated?: number | null
  error?: string | null
  last?: string | null
  next?: string | null
  [key: string]: unknown
}
/** One credential a data source needs. */
export type Cred = { env: string; name?: string | null; status?: string | null; [key: string]: unknown }
/** One endpoint of a data source. */
export type Endpoint = {
  id?: string
  key?: string
  endpoint_name?: string | null
  endpoint_url?: string | null
  endpoint_status?: string | null
  http_method?: string | null
  description?: string | null
  target?: string | null
  stop?: string | null
  [key: string]: unknown
}
/** One data source with its details (public.fn_intel_provider). */
export type ProviderDetail = Provider & {
  description?: string | null
  geographic_coverage?: string | null
  github_repository_url?: string | null
  last_verified_at?: string | null
  official_documentation_url?: string | null
  openapi_documentation_url?: string | null
  provider_website?: string | null
  registration_url?: string | null
  status_note?: string | null
  verification_note?: string | null
  usage_7d?: { calls?: number; errors?: number; avg_ms?: number | null; quota_remaining?: number | null } | null
  credentials: Cred[]
  endpoints: Endpoint[]
  jobs: Job[]
}
/** Calls in the last 24 hours, per data source. */
export type CallStat = {
  code: string
  calls?: number | null
  errors?: number | null
  avg_ms?: number | null
  consumed?: number | null
  [key: string]: unknown
}
/** The MONITORING tab (public.fn_intel_monitor). */
export type Monitor = {
  rows?: Record<string, number> | null
  jobs?: Job[] | null
  calls_24h?: CallStat[] | null
  database_bytes: number
  schema_bytes: number
}
/** One stored record on the DATA tab (public.fn_intel_search). */
export type DataRow = {
  id?: string
  record_key?: string | null
  ident?: string | null
  station_icao?: string | null
  report_type?: string | null
  json?: unknown
  [key: string]: unknown
}
/** What the intel API routes answer. */
export type ApiAnswer = {
  ok?: boolean
  error?: string
  detail?: string
  checked?: number
  configured?: number
  results?: { ok: boolean; fetched?: number; inserted?: number; updated?: number; error?: string }[]
  [key: string]: unknown
}
