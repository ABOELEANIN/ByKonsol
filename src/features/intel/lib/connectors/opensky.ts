/**
 * OpenSky Network REST API (https://openskynetwork.github.io/opensky-api/rest.html).
 * OAuth2 client credentials (basic auth is no longer accepted). Without
 * OPENSKY_CLIENT_ID/SECRET it calls anonymously (400 credits a day per bucket).
 * /states/all costs 1-4 credits by box area; remaining credits come back in
 * X-Rate-Limit-Remaining, and a 429 carries X-Rate-Limit-Retry-After-Seconds.
 */
import { request, ApiError } from '../http'
import type { AviationRow, Connector, ConnectorCtx } from '../types'

const API = 'https://opensky-network.org/api'
const TOKEN_URL = 'https://auth.opensky-network.org/auth/realms/opensky-network/protocol/openid-connect/token'

let cached: { token: string; exp: number; id: string } | null = null

function resetTokenCache() {
  cached = null
}

/** /states/all answer: state vectors as arrays by index. */
type StatesAll = { time?: number; states?: unknown[][] | null } | null

async function token(ctx: ConnectorCtx): Promise<string | null> {
  const id = ctx.env.OPENSKY_CLIENT_ID,
    secret = ctx.env.OPENSKY_CLIENT_SECRET
  if (!id || !secret) return null
  if (cached && cached.id === id && cached.exp > Date.now() + 60_000) return cached.token
  const body = new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret })
  const { data } = await request<{ access_token?: string; expires_in?: number } | null>({
    provider: 'OPENSKY',
    endpoint: 'token',
    url: TOKEN_URL,
    retries: 1,
    log: ctx.log,
    fetchImpl: ctx.fetchImpl,
    sleep: ctx.sleep,
    consumed: 0,
    init: { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } },
  })
  if (!data?.access_token) throw new ApiError('OpenSky token response had no access_token', 200, false)
  cached = { token: data.access_token, exp: Date.now() + (Number(data.expires_in) || 1800) * 1000, id }
  return cached.token
}

/** Credits one /states/all call costs for a box (documented table). */
function statesCredits(b?: { lamin: number; lomin: number; lamax: number; lomax: number }) {
  if (!b) return 4
  const area = Math.abs(b.lamax - b.lamin) * Math.abs(b.lomax - b.lomin)
  return area <= 25 ? 1 : area <= 100 ? 2 : area <= 400 ? 3 : 4
}

const s = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const iso = (sec: unknown) => (typeof sec === 'number' && sec > 0 ? new Date(sec * 1000).toISOString() : null)

const kmh = (metresPerSecond: number | null) =>
  metresPerSecond == null ? null : Math.round(metresPerSecond * 3.6 * 10) / 10

const offTheGlobe = (lat: number | null, lon: number | null) => Math.abs(lat ?? 0) > 90 || Math.abs(lon ?? 0) > 180

/** Map one documented state vector (array by index) to a normalized row. Invalid rows return null. */
function mapState(v: unknown[]): AviationRow | null {
  if (!Array.isArray(v) || typeof v[0] !== 'string' || !/^[0-9a-f]{6}$/i.test(v[0])) return null
  const lat = n(v[6]),
    lon = n(v[5])
  if (offTheGlobe(lat, lon)) return null
  const icao24 = (v[0] as string).toLowerCase()
  return {
    record_key: `AC:${icao24}`,
    record_kind: 'AIRCRAFT_STATE',
    aircraft_icao24: icao24,
    callsign: s(v[1]),
    origin_country: s(v[2]),
    position_at: iso(v[3]) ?? iso(v[4]),
    longitude: lon,
    latitude: lat,
    altitude_m: n(v[13]) ?? n(v[7]), // geometric altitude, else barometric
    on_ground: typeof v[8] === 'boolean' ? v[8] : null,
    speed_kmh: kmh(n(v[9])),
    heading_deg: n(v[10]),
    source_record_id: icao24,
    raw_payload: v,
  }
}

function boxParams(p: Record<string, unknown>) {
  const b = { lamin: Number(p.lamin), lomin: Number(p.lomin), lamax: Number(p.lamax), lomax: Number(p.lomax) }
  const ok =
    Object.values(b).every(Number.isFinite) &&
    b.lamin < b.lamax &&
    b.lomin < b.lomax &&
    b.lamin >= -90 &&
    b.lamax <= 90 &&
    b.lomin >= -180 &&
    b.lomax <= 180
  return ok ? b : undefined
}

export const opensky: Connector = {
  provider: 'OPENSKY',
  requiredEnv: [], // works anonymously; OPENSKY_CLIENT_ID / OPENSKY_CLIENT_SECRET raise the quota

  async run(endpoint, params, ctx) {
    if (endpoint !== 'states_all') throw new Error(`OPENSKY endpoint ${endpoint} has no sync handler`)
    const box = boxParams(params)
    if (!box)
      throw new Error(
        'OPENSKY states job needs a valid bounding box (lamin, lomin, lamax, lomax); a world-wide pull is not allowed',
      )
    const qs = new URLSearchParams(Object.entries(box).map(([k, v]) => [k, String(v)]))
    const call = async () => {
      const t = await token(ctx)
      return request<StatesAll>({
        provider: 'OPENSKY',
        endpoint: 'states_all',
        url: `${API}/states/all?${qs}`,
        log: ctx.log,
        fetchImpl: ctx.fetchImpl,
        sleep: ctx.sleep,
        consumed: statesCredits(box),
        quotaHeader: 'X-Rate-Limit-Remaining',
        retryAfterHeader: 'X-Rate-Limit-Retry-After-Seconds',
        init: t ? { headers: { Authorization: `Bearer ${t}` } } : undefined,
      })
    }
    let res
    try {
      res = await call()
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        resetTokenCache()
        res = await call()
      } else throw e // token expired
    }
    const states: unknown[][] = Array.isArray(res.data?.states) ? res.data.states : []
    const rows = states.map(mapState).filter((r): r is AviationRow => !!r)
    return { fetched: states.length, aviation: rows }
  },

  async test(ctx) {
    // smallest box (1 credit): around Cairo International
    const t = await token(ctx)
    const { data, headers } = await request<StatesAll>({
      provider: 'OPENSKY',
      endpoint: 'states_all',
      url: `${API}/states/all?lamin=29.9&lomin=31.2&lamax=30.3&lomax=31.6`,
      retries: 0,
      log: ctx.log,
      fetchImpl: ctx.fetchImpl,
      consumed: 1,
      quotaHeader: 'X-Rate-Limit-Remaining',
      init: t ? { headers: { Authorization: `Bearer ${t}` } } : undefined,
    })
    const count = Array.isArray(data?.states) ? data.states.length : 0
    return {
      ok: true,
      detail: `${t ? 'Signed in' : 'Anonymous'}; ${count} aircraft near Cairo; credits left: ${headers.get('X-Rate-Limit-Remaining') ?? 'not reported'}`,
    }
  },
}
