/**
 * NOAA Aviation Weather Center (https://aviationweather.gov/data/api/).
 * No key. 100 requests per minute. Paths from the published swagger.yaml.
 * Uses format=raw: METAR/TAF text follows the WMO/ICAO codes, so parsing does
 * not depend on the undocumented JSON field names.
 */
import { request } from '../http'
import type { Connector, ConnectorCtx, WeatherRow } from '../types'

const BASE = 'https://aviationweather.gov/api/data'
const ICAO = /^[A-Z0-9]{4}$/

function cleanIds(ids: string | string[] | undefined, max = 40): string[] {
  const list = (Array.isArray(ids) ? ids : String(ids || '').split(/[\s,]+/))
    .map(s => s.trim().toUpperCase())
    .filter(s => ICAO.test(s))
  return Array.from(new Set(list)).slice(0, max)
}

/** DDHHMMZ group -> ISO time, choosing the month that puts it closest to `now`. */
function dayTimeToIso(group: string, now = new Date()): string | null {
  const m = /^(\d{2})(\d{2})(\d{2})Z$/.exec(group)
  if (!m) return null
  const [d, h, mi] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (d < 1 || d > 31 || h > 23 || mi > 59) return null
  const far = (t: Date) => Math.abs(t.getTime() - now.getTime())
  const [best] = [-1, 0, 1]
    .map(off => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + off, d, h, mi)))
    .filter(t => t.getUTCDate() === d)
    .sort((a, b) => far(a) - far(b))
  return best?.toISOString() ?? null
}

/** The sight in statute miles: "3SM", "1/2SM", "1 1/2SM" is one and a half, "M1/4SM" is less than a quarter. */
function sightInMiles(raw: string): { text: string; miles: number } | null {
  const words = raw.split(' ')
  const at = words.findIndex(w => /^[PM]?\d[\d/]*SM$/.test(w))
  if (at < 0) return null
  const [part, of] = words[at].replace(/[PSM]/g, '').split('/').map(Number)
  if (!of) return { text: words[at], miles: part }
  const whole = /^\d{1,2}$/.test(words[at - 1] ?? '') ? words[at - 1] : ''
  return { text: (whole && whole + ' ') + words[at], miles: Number(whole) + part / of }
}

/** Parse one raw METAR line into a weather row (station, time, wind, visibility, temperature, category). */
function windOf(raw: string): Pick<WeatherRow, 'wind_dir_deg' | 'wind_speed_kt'> {
  const wind = raw.match(/\s(VRB|\d{3})(\d{2,3})(?:G\d{2,3})?(KT|MPS)\b/)
  if (!wind) return {}
  const speed = Number(wind[2])
  return {
    wind_dir_deg: wind[1] === 'VRB' ? null : Number(wind[1]),
    wind_speed_kt: wind[3] === 'MPS' ? Math.round(speed * 1.943844) : speed,
  }
}
function visibilityOf(raw: string): Pick<WeatherRow, 'visibility'> {
  if (/\sCAVOK(\s|$)/.test(raw)) return { visibility: 'CAVOK' }
  const sight = sightInMiles(raw)
  if (sight) return { visibility: sight.text }
  const metres = raw.match(/\s(\d{4})(?:NDV)?\s/) // e.g. 9999
  return metres ? { visibility: metres[1] + 'M' } : {}
}

function parseMetar(line: string, now = new Date()): WeatherRow | null {
  const raw = line.trim().replace(/\s+/g, ' ')
  if (!raw) return null
  // the kind of report and COR (a corrected one) may stand in front
  const [station, at = ''] = raw
    .replace(/^(METAR|SPECI)(\s|$)/, '')
    .replace(/^COR(\s|$)/, '')
    .split(' ')
  if (!ICAO.test(station)) return null
  const temp = raw.match(/\s(M?\d{2})\/(M?\d{2})?(\s|$)/)
  return {
    station_icao: station,
    report_type: 'METAR',
    observed_at: dayTimeToIso(at, now),
    raw_text: raw,
    raw_payload: raw,
    ...windOf(raw),
    ...(temp && { temp_c: Number(temp[1].replace('M', '-')) }),
    ...visibilityOf(raw),
    flight_category: flightCategory(raw),
  }
}

/** Statute miles a report says one can see, null when it does not say. */
function milesSeen(raw: string): number | null {
  if (/\sCAVOK(\s|$)/.test(raw)) return 10
  const metres = raw.match(/\s(\d{4})(?:NDV)?\s/)
  if (metres) return Number(metres[1]) / 1609.34
  return sightInMiles(raw)?.miles ?? null
}

/** FAA flight category from ceiling (lowest BKN/OVC/VV, in feet) and visibility. */
function flightCategory(raw: string): string | null {
  const miles = milesSeen(raw)
  const layers = Array.from(raw.matchAll(/\s(?:BKN|OVC|VV)(\d{3})/g), m => Number(m[1]) * 100)
  if (miles == null && !layers.length) return null
  const v = miles ?? 99
  const ceiling = Math.min(99999, ...layers)
  if (ceiling < 500 || v < 1) return 'LIFR'
  if (ceiling < 1000 || v < 3) return 'IFR'
  if (ceiling <= 3000 || v <= 5) return 'MVFR'
  return 'VFR'
}

/** One raw TAF (whole response for one station). */
function parseTaf(text: string, station: string, now = new Date()): WeatherRow | null {
  const raw = text.trim().replace(/\s+/g, ' ')
  if (!raw) return null
  const issued = raw.match(/\b(\d{6}Z)\b/)
  return {
    station_icao: station,
    report_type: 'TAF',
    observed_at: issued ? dayTimeToIso(issued[1], now) : null,
    raw_text: raw,
    raw_payload: raw,
  }
}

export const awc: Connector = {
  provider: 'NOAA_AWC',
  requiredEnv: [],

  async run(endpoint, params, ctx: ConnectorCtx) {
    const ids = cleanIds(params.ids as string | string[] | undefined)
    if (!ids.length) throw new Error('No valid ICAO station ids in job params')
    const common = {
      provider: 'NOAA_AWC',
      log: ctx.log,
      fetchImpl: ctx.fetchImpl,
      sleep: ctx.sleep,
      expect: 'text' as const,
    }

    if (endpoint === 'metar') {
      const { data } = await request<string>({
        ...common,
        endpoint: 'metar',
        url: `${BASE}/metar?ids=${ids.join(',')}&format=raw`,
      })
      const rows = String(data)
        .split(/\r?\n/)
        .map(l => parseMetar(l))
        .filter((r): r is WeatherRow => !!r)
      return { fetched: rows.length, weather: rows }
    }
    if (endpoint === 'taf') {
      const rows: WeatherRow[] = []
      for (const id of ids) {
        // one station per call keeps each TAF whole; well under 100/min
        const { data } = await request<string>({ ...common, endpoint: 'taf', url: `${BASE}/taf?ids=${id}&format=raw` })
        const r = parseTaf(String(data), id)
        if (r) rows.push(r)
      }
      return { fetched: rows.length, weather: rows }
    }
    throw new Error(`NOAA_AWC endpoint ${endpoint} has no sync handler`)
  },

  async test(ctx) {
    const { data } = await request<string>({
      provider: 'NOAA_AWC',
      endpoint: 'metar',
      url: `${BASE}/metar?ids=HECA&format=raw`,
      expect: 'text',
      retries: 0,
      log: ctx.log,
      fetchImpl: ctx.fetchImpl,
    })
    const r = parseMetar(String(data).split(/\r?\n/)[0] || '')
    return r
      ? { ok: true, detail: `METAR received for ${r.station_icao} at ${r.observed_at}` }
      : { ok: false, detail: 'Response had no METAR line' }
  },
}
