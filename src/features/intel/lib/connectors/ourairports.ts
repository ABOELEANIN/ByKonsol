/**
 * OurAirports open data (https://ourairports.com/data/), public domain, nightly CSV.
 * Keeps only airport types the job lists (default large + medium) that have an IATA code.
 * Columns are read by header name, so new columns do not break the import.
 */
import { request } from '../http'
import type { AirportRow, Connector } from '../types'

const URL_AIRPORTS = 'https://davidmegginson.github.io/ourairports-data/airports.csv'

/** RFC 4180 CSV parser (quoted fields, doubled quotes, newlines inside quotes). */
function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [],
    field = '',
    q = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (q) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else q = false
      } else field += c
    } else if (c === '"') q = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      field = ''
      if (row.length > 1 || row[0] !== '') rows.push(row)
      row = []
    } else field += c
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

function mapAirports(csv: string, types: string[] = ['large_airport', 'medium_airport']): AirportRow[] {
  const [head, ...rows] = parseCsv(csv)
  if (!head) return []
  const ix = (name: string) => head.indexOf(name)
  const need = ['ident', 'type', 'name', 'latitude_deg', 'longitude_deg', 'iso_country', 'municipality', 'iata_code']
  for (const k of need) if (ix(k) < 0) throw new Error(`OurAirports CSV is missing column ${k}`)
  const iIcao = ix('icao_code'),
    iGps = ix('gps_code')
  const out: AirportRow[] = []
  for (const r of rows) {
    const type = r[ix('type')]
    const iata = (r[ix('iata_code')] || '').trim().toUpperCase()
    if (!types.includes(type) || !/^[A-Z0-9]{3}$/.test(iata)) continue
    const icaoRaw = ((iIcao >= 0 ? r[iIcao] : '') || (iGps >= 0 ? r[iGps] : '') || '').trim().toUpperCase()
    // an empty field is no place, and not the place 0
    const degrees = (name: string) => parseFloat(r[ix(name)])
    const lat = degrees('latitude_deg'),
      lon = degrees('longitude_deg')
    out.push({
      ident: r[ix('ident')],
      iata_code: iata,
      icao_code: /^[A-Z]{4}$/.test(icaoRaw) ? icaoRaw : null,
      name: r[ix('name')],
      airport_type: type,
      latitude: Number.isFinite(lat) ? lat : null,
      longitude: Number.isFinite(lon) ? lon : null,
      country_code: r[ix('iso_country')] || null,
      municipality: r[ix('municipality')] || null,
    })
  }
  return out
}

export const ourairports: Connector = {
  provider: 'OURAIRPORTS',
  requiredEnv: [],
  async run(endpoint, params, ctx) {
    if (endpoint !== 'airports_csv') throw new Error(`OURAIRPORTS endpoint ${endpoint} has no sync handler`)
    const { data } = await request<string>({
      provider: 'OURAIRPORTS',
      endpoint,
      url: URL_AIRPORTS,
      expect: 'text',
      timeoutMs: 45000,
      log: ctx.log,
      fetchImpl: ctx.fetchImpl,
      sleep: ctx.sleep,
    })
    const types = Array.isArray(params.types) && params.types.length ? params.types : undefined
    const rows = mapAirports(String(data), types)
    return { fetched: rows.length, airports: rows }
  },
  async test(ctx) {
    const { data } = await request<string>({
      provider: 'OURAIRPORTS',
      endpoint: 'airports_csv',
      url: URL_AIRPORTS,
      expect: 'text',
      retries: 0,
      timeoutMs: 45000,
      log: ctx.log,
      fetchImpl: ctx.fetchImpl,
    })
    const rows = mapAirports(String(data))
    return { ok: rows.length > 0, detail: `${rows.length} large and medium airports with IATA codes in today's file` }
  },
}
