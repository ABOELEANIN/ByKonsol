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

const codeIn = (v: string) => v.trim().toUpperCase()
/** An empty field is no place, and not the place 0 */
function degrees(v: string) {
  const n = parseFloat(v)
  return Number.isFinite(n) ? n : null
}
/** One airport; `at` gives a column of its row, empty when the file does not have it */
function airportOf(at: (name: string) => string): AirportRow {
  const icao = codeIn(at('icao_code') || at('gps_code'))
  return {
    ident: at('ident'),
    iata_code: codeIn(at('iata_code')),
    icao_code: /^[A-Z]{4}$/.test(icao) ? icao : null,
    name: at('name'),
    airport_type: at('type'),
    latitude: degrees(at('latitude_deg')),
    longitude: degrees(at('longitude_deg')),
    country_code: at('iso_country') || null,
    municipality: at('municipality') || null,
  }
}

function mapAirports(csv: string, types: string[] = ['large_airport', 'medium_airport']): AirportRow[] {
  const [head, ...rows] = parseCsv(csv)
  if (!head) return []
  const ix = (name: string) => head.indexOf(name)
  const need = ['ident', 'type', 'name', 'latitude_deg', 'longitude_deg', 'iso_country', 'municipality', 'iata_code']
  for (const k of need) if (ix(k) < 0) throw new Error(`OurAirports CSV is missing column ${k}`)
  const at = (r: string[], name: string) => r[ix(name)] || ''
  return rows
    .filter(r => types.includes(at(r, 'type')) && /^[A-Z0-9]{3}$/.test(codeIn(at(r, 'iata_code'))))
    .map(r => airportOf(name => at(r, name)))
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
