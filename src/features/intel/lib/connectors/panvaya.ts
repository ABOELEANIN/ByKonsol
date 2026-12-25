/**
 * Panvaya: port-to-port sailings of many ocean carriers (https://panvaya.com/developers).
 * Key: PANVAYA_API_KEY, sent in X-API-Key. A search costs credits for every carrier that answers with sailings, also
 * with a sandbox key and also when it is asked twice, so a search is never repeated by itself. Reading the balance is free.
 */
import { ApiError, request } from '../http'
import type { Connector, ConnectorCtx } from '../types'

const API = 'https://api.panvaya.com/api/v1'

type SailingsAsk = { from: string; to: string; date?: string; weeks: number; carriers: string[] }
type Sailing = {
  carrier: string
  carrier_code: string | null
  service: string | null
  direct: boolean | null
  transshipments: number | null
  from_terminal: string | null
  to_terminal: string | null
  departure: string
  /** null: the carrier has not published the arrival at the destination */
  arrival: string | null
  transit_hours: number | null
  vessel: string | null
  vessel_imo: string | null
  voyage: string | null
  /** when Panvaya read it from the carrier */
  read_at: string | null
}
/** How the search went at one carrier: FOUND, NO_SAILINGS, FILTERED, PARTIAL, TIMEOUT or FAILED */
type CarrierAnswer = { carrier: string; status: string }
type Sailings = { sailings: Sailing[]; carriers: CarrierAnswer[] }

export const rec = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {})
export const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null)
export const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
export const day = (v: unknown) => (str(v) && !Number.isNaN(Date.parse(String(v))) ? String(v) : null)

function sailingOf(sent: unknown): Sailing[] {
  const v = rec(sent)
  const carrier = str(v.carrier) ?? str(v.carrierCode)
  const departure = day(v.departure)
  if (!carrier || !departure) return []
  return [
    {
      carrier,
      carrier_code: str(v.carrierCode),
      service: str(v.service),
      direct: typeof v.direct === 'boolean' ? v.direct : null,
      transshipments: num(v.transshipments),
      from_terminal: str(v.originTerminal),
      to_terminal: str(v.destinationTerminal),
      departure,
      arrival: day(v.arrival),
      transit_hours: num(v.transitHours),
      vessel: str(v.vesselName),
      vessel_imo: str(v.vesselImo),
      voyage: str(v.voyageNo),
      read_at: day(v.retrievedAt),
    },
  ]
}

export const call = (ctx: ConnectorCtx, endpoint: string, path: string, init: RequestInit, timeoutMs: number) =>
  request({
    provider: 'PANVAYA',
    endpoint,
    url: `${API}${path}`,
    init: { ...init, headers: { ...init.headers, 'X-API-Key': ctx.env.PANVAYA_API_KEY ?? '' } },
    retries: 0,
    timeoutMs,
    log: ctx.log,
    fetchImpl: ctx.fetchImpl,
    sleep: ctx.sleep,
  })

/** The sailings between two ports, the earliest first. No sailings is an answer too (the service says 404 then). */
export async function searchSailings(ask: SailingsAsk, ctx: ConnectorCtx): Promise<Sailings> {
  const body = JSON.stringify({
    ...{ origin: ask.from, destination: ask.to, weeks: ask.weeks },
    ...(ask.date && { date: ask.date }),
    ...(ask.carriers.length && { carriers: ask.carriers }),
  })
  const headers = { 'Content-Type': 'application/json' }
  let data: Record<string, unknown>
  try {
    data = rec(
      (await call(ctx, 'schedules_search', '/schedules/search', { method: 'POST', headers, body }, 50000)).data,
    )
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { sailings: [], carriers: [] }
    throw e
  }
  const found = Array.isArray(data.sailings) ? data.sailings.flatMap(sailingOf) : []
  return {
    sailings: found.sort((a, b) => Date.parse(a.departure) - Date.parse(b.departure)),
    carriers: Object.entries(rec(data.carrierStatuses)).map(([code, s]) => ({
      carrier: str(rec(s).carrier) ?? code,
      status: str(rec(s).status) ?? 'UNKNOWN',
    })),
  }
}

export const panvaya: Connector = {
  provider: 'PANVAYA',
  requiredEnv: ['PANVAYA_API_KEY'],

  /** Every search and every tracked container costs credits: only a person starts one, never a job. */
  async run(endpoint) {
    throw new Error(`PANVAYA endpoint ${endpoint} has no sync handler`)
  },

  async test(ctx) {
    const usage = rec((await call(ctx, 'usage', '/usage', {}, 20000)).data)
    const limit = num(usage.creditLimit),
      used = num(usage.creditsUsed)
    const left = limit == null || used == null ? 'not reported' : limit - used
    return { ok: true, detail: `Signed in; credits left: ${left}` }
  },
}
