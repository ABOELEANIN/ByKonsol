// Weather, aircraft and airports from outside: what is asked, what is made of the answer, and what happens when none comes.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CONNECTORS, missingEnv } from '@/features/intel/lib/connectors'
import { redact, request } from '@/features/intel/lib/http'
import type { ConnectorCtx, WeatherRow } from '@/features/intel/lib/types'

let calls: { url: string; init: RequestInit }[]
let answers: (Response | Error)[]
const waited: number[] = []
const ctx = (env: Record<string, string> = {}): ConnectorCtx => ({
  env,
  log: vi.fn(),
  sleep: ms => {
    waited.push(ms)
    return Promise.resolve()
  },
  fetchImpl: (url, init) => {
    calls.push({ url: String(url), init: init ?? {} })
    const next = answers.shift()
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(next ?? new Response(''))
  },
})
const json = (body: unknown, headers = {}) => new Response(JSON.stringify(body), { headers })

beforeEach(() => {
  calls = []
  answers = []
  waited.length = 0
  vi.useFakeTimers({ now: new Date('2026-12-01T06:00:00Z'), toFake: ['Date'] })
})

describe('weather at an airport', () => {
  const read = async (...lines: string[]) => {
    answers.push(new Response(lines.join('\n')))
    return (await CONNECTORS.awc.run('metar', { ids: 'heca, HECA kjfk no' }, ctx())).weather as WeatherRow[]
  }
  it('is asked for once per airport, and only for real codes', async () => {
    await read('')
    expect(calls[0].url).toMatch(/ids=HECA,KJFK&format=raw$/)
    await expect(CONNECTORS.awc.run('metar', { ids: 'x' }, ctx())).rejects.toThrow('No valid ICAO')
    await expect(CONNECTORS.awc.run('wind', { ids: 'HECA' }, ctx())).rejects.toThrow('no sync handler')
  })

  it('has the time, wind, temperature and view of the report', async () => {
    const [cairo, moscow, corrected, ...rest] = await read(
      'METAR HECA 302330Z 03512KT CAVOK 21/M03 Q1016',
      'SPECI UUEE 010530Z VRB05G10MPS 0800 OVC004 M07/M09 Q1020',
      'METAR COR HEAX 010500Z 00000KT 9999 SCT030 15/10 Q1015',
      '',
      'no report',
    )
    expect(rest).toEqual([])
    // the 30th was yesterday, in the month before
    expect(cairo).toMatchObject({
      station_icao: 'HECA',
      observed_at: '2026-11-30T23:30:00.000Z',
      wind_dir_deg: 35,
      wind_speed_kt: 12,
      temp_c: 21,
      visibility: 'CAVOK',
      flight_category: 'VFR',
    })
    expect(moscow).toMatchObject({ wind_dir_deg: null, wind_speed_kt: 10, temp_c: -7, visibility: '0800M' })
    expect(moscow.flight_category).toBe('LIFR')
    expect(corrected).toMatchObject({ station_icao: 'HEAX', visibility: '9999M', flight_category: 'VFR' })
  })

  it.each([
    ['1/2SM', 'LIFR'],
    ['M1/4SM', 'LIFR'],
    ['1 1/2SM', 'IFR'],
    ['3SM', 'MVFR'],
    ['10SM', 'VFR'],
    ['P6SM', 'VFR'],
    ['10SM BKN009', 'IFR'],
    ['10SM OVC030 BKN020', 'MVFR'],
  ])('a view of %s is %s', async (view, category) => {
    const [row] = await read(`METAR KJFK 010551Z 18004KT ${view} CLR 05/M01 A3010`)
    expect(row.flight_category).toBe(category)
    expect(row.visibility).toBe(view.replace(/ (BKN|OVC).*/, ''))
  })

  it('an impossible time is no time', async () => {
    const [row] = await read('METAR HECA 322561Z 03512KT CAVOK 21/10 Q1016')
    expect(row.observed_at).toBeNull()
  })

  it('a forecast is asked for one airport at a time and stays whole', async () => {
    answers.push(new Response('TAF HECA 010500Z 0106/0212 02010KT CAVOK\n  BECMG 0110/0112 05015KT'), new Response(''))
    const r = await CONNECTORS.awc.run('taf', { ids: ['HECA', 'HEAX'] }, ctx())
    expect(calls).toHaveLength(2)
    expect(r.weather).toHaveLength(1)
    expect(r.weather?.[0]).toMatchObject({ report_type: 'TAF', observed_at: '2026-12-01T05:00:00.000Z' })
    expect(r.weather?.[0].raw_text).toMatch(/CAVOK BECMG/)
  })

  it('the test of the connection says what came', async () => {
    answers.push(new Response('METAR HECA 010500Z 03512KT CAVOK 21/10 Q1016'), new Response('nothing'))
    expect((await CONNECTORS.awc.test(ctx())).detail).toMatch(/HECA/)
    expect((await CONNECTORS.awc.test(ctx())).ok).toBe(false)
  })
})

describe('aircraft', () => {
  const box = { lamin: 29, lomin: 31, lamax: 32, lomax: 34 }
  const plane = ['4B1816', ' MSR777 ', 'Egypt', 1796100000, 1796100001, 31.4, 30.1, 900, false, 100, 90, 0, null, 950]
  it('only for a part of the world, and rows that cannot be right are left out', async () => {
    const sky = CONNECTORS.opensky
    await expect(sky.run('states_all', { ...box, lamax: 28 }, ctx())).rejects.toThrow('valid bounding box')
    await expect(sky.run('tracks', box, ctx())).rejects.toThrow('no sync handler')
    const wrong = [...plane]
    wrong[6] = 95
    answers.push(json({ states: [plane, wrong, ['zz'], 'x'] }, { 'X-Rate-Limit-Remaining': '399' }))
    const c = ctx()
    const r = await sky.run('states_all', box, c)
    expect(r.fetched).toBe(4)
    expect(r.aviation).toHaveLength(1)
    expect(r.aviation?.[0]).toMatchObject({
      record_key: 'AC:4b1816',
      callsign: 'MSR777',
      speed_kmh: 360,
      altitude_m: 950,
      latitude: 30.1,
      on_ground: false,
    })
    expect(c.log).toHaveBeenCalledWith(expect.objectContaining({ consumed: 1, quotaRemaining: 399 }))
  })

  it('signs in once, and again when the key has run out', async () => {
    const env = { OPENSKY_CLIENT_ID: 'me', OPENSKY_CLIENT_SECRET: 'hidden' }
    answers.push(json({ access_token: 'one', expires_in: 1800 }), json({ states: null }), json({ states: [] }))
    await CONNECTORS.opensky.run('states_all', box, ctx(env))
    await CONNECTORS.opensky.run('states_all', box, ctx(env))
    expect(calls).toHaveLength(3)
    calls = []
    answers.push(new Response('', { status: 401 }), json({ access_token: 'two' }), json({ states: [plane] }))
    expect((await CONNECTORS.opensky.run('states_all', box, ctx(env))).fetched).toBe(1)
    expect(calls.at(-1)?.init.headers).toMatchObject({ Authorization: 'Bearer two' })
  })
})

it('airports: names with commas, only large ones with a code, and no place instead of the place 0', async () => {
  const head = 'ident,type,name,latitude_deg,longitude_deg,iso_country,municipality,iata_code,icao_code,gps_code'
  answers.push(
    new Response(
      [
        head,
        'HECA,large_airport,"Cairo ""International"", Egypt",30.12,31.4,EG,Cairo,CAI,HECA,HECA',
        'HE1,medium_airport,"Two\nlines",,,EG,,ABC,,12AB',
        'HE2,small_airport,Small,1,1,EG,X,SML,,',
        'HE3,large_airport,No code,1,1,EG,X,,,',
      ].join('\r\n'),
    ),
    new Response('ident,type\nA,B'),
  )
  const { airports } = await CONNECTORS.ourairports.run('airports_csv', {}, ctx())
  expect(airports?.map(a => [a.iata_code, a.name, a.latitude, a.icao_code])).toEqual([
    ['CAI', 'Cairo "International", Egypt', 30.12, 'HECA'],
    ['ABC', 'Two\nlines', null, null],
  ])
  await expect(CONNECTORS.ourairports.run('airports_csv', {}, ctx())).rejects.toThrow('missing column name')
})

describe('a question to a provider', () => {
  const ask = (c = ctx(), more = {}) =>
    request({
      provider: 'P',
      endpoint: 'e',
      url: 'https://example.com',
      log: c.log,
      fetchImpl: c.fetchImpl,
      sleep: c.sleep,
      ...more,
    })
  it('is asked again after a refusal that passes, and after the time the provider names', async () => {
    answers.push(
      new Response('busy', { status: 429, headers: { 'Retry-After': '7' } }),
      new Error('no net'),
      json({ a: 1 }),
    )
    expect((await ask()).data).toEqual({ a: 1 })
    expect(waited[0]).toBe(7000)
    expect(waited).toHaveLength(2)
  })
  it('is not asked again when that cannot help, or takes too long', async () => {
    answers.push(new Response('no', { status: 403 }))
    await expect(ask()).rejects.toThrow('HTTP 403')
    answers.push(new Response('later', { status: 429, headers: { 'Retry-After': '3600' } }))
    await expect(ask()).rejects.toThrow('retry after 3600 s')
    answers.push(new Response('<html>'))
    await expect(ask()).rejects.toThrow('Invalid JSON')
    expect(calls).toHaveLength(3)
  })
  it('ends after the last try, also when the record of the call cannot be written', async () => {
    answers.push(new Error('a'), new Error('b'))
    const c = { ...ctx(), log: () => Promise.reject(new Error('no record')) }
    await expect(ask(c, { retries: 1 })).rejects.toThrow('Network error calling P/e: b')
  })
  it('never shows a key', () => {
    expect(redact('https://x.y/?api_key=abc&b=1 Bearer aaa.bbb')).toBe('https://x.y/?api_key=***&b=1 Bearer ***')
  })
})

it('a provider that is not connected calls nobody and says why', async () => {
  const { airlabs } = CONNECTORS
  expect(missingEnv(airlabs, {})).toEqual(['AIRLABS_API_KEY'])
  expect((await airlabs.test(ctx())).ok).toBe(false)
  await expect(airlabs.run('x', {}, ctx())).rejects.toThrow('is not connected')
  expect(calls).toHaveLength(0)
})

describe('answers with gaps', () => {
  it('a report that says little', async () => {
    answers.push(
      new Response(
        [
          'METAR HECA 010500Z 00000KT 1 1/2SM BKN008 15/ Q1015',
          'METAR HEAX 010500Z 00000KT 4000 OVC020 15/10 Q1015',
          'METAR HELX 010500Z 00000KT Q1015',
          'METAR HEBA',
          'METAR HESN 310500Z 00000KT 9999 SCT030',
        ].join('\n'),
      ),
    )
    const rows = (await CONNECTORS.awc.run('metar', { ids: ['HECA', 'HEAX'] }, ctx())).weather as WeatherRow[]
    expect(rows.map(r => [r.station_icao, r.visibility, r.flight_category])).toEqual([
      ['HECA', '1 1/2SM', 'IFR'],
      ['HEAX', '4000M', 'IFR'],
      ['HELX', undefined, null],
      ['HEBA', undefined, null],
      ['HESN', '9999M', 'VFR'],
    ])
    expect(rows[3].observed_at).toBeNull()
    // there is no 31 November: the time belongs to the month with that day
    expect(rows[4].observed_at).toMatch(/^2026-12-31/)
    await expect(CONNECTORS.awc.run('metar', {}, ctx())).rejects.toThrow('No valid ICAO')
  })
  it('a forecast without a time, and a test that brings nothing', async () => {
    answers.push(new Response('TAF HECA wind'))
    const [taf] = (await CONNECTORS.awc.run('taf', { ids: 'HECA' }, ctx())).weather as WeatherRow[]
    expect(taf).toMatchObject({ report_type: 'TAF', observed_at: null })
    answers.push(new Response(''))
    expect(await CONNECTORS.awc.test(ctx())).toEqual({ ok: false, detail: 'Response had no METAR line' })
  })
  it('an aircraft that sends only a part of its state', async () => {
    const row = (...v: unknown[]) => Object.assign(Array(17).fill(null), v)
    const bare = row('4b1814', '  ', 5, null, 0, 31, 30, 900, 'yes', null)
    const far = row('4b1815', 'MSR1', 'Egypt', null, 1, 200, 30)
    const wide = { lamin: 0, lomin: 0, lamax: 30, lomax: 30 }
    answers.push(json({ states: [bare, far, 'x', row('zz')] }))
    const { aviation } = (await CONNECTORS.opensky.run('states_all', wide, ctx())) as { aviation: object[] }
    expect(aviation).toHaveLength(1)
    expect(aviation[0]).toMatchObject({
      ...{ callsign: null, origin_country: null, position_at: null, altitude_m: 900, on_ground: null, speed_kmh: null },
    })
    for (const lamax of [5, 9, 18]) {
      answers.push(json({}))
      expect((await CONNECTORS.opensky.run('states_all', { ...wide, lamax, lomax: lamax }, ctx())).fetched).toBe(0)
    }
  })
  it('the test of the aircraft service says how it was signed in', async () => {
    answers.push(json({ states: null }))
    expect((await CONNECTORS.opensky.test(ctx())).detail).toMatch(/^Anonymous; 0 .*not reported$/)
    const env = { OPENSKY_CLIENT_ID: 'gaps', OPENSKY_CLIENT_SECRET: 'word' }
    answers.push(json({}))
    await expect(CONNECTORS.opensky.test(ctx(env))).rejects.toThrow('no access_token')
    answers.push(json({ access_token: 'pass' }), json({ states: [[]] }, { 'X-Rate-Limit-Remaining': '7' }))
    expect((await CONNECTORS.opensky.test(ctx(env))).detail).toMatch(/^Signed in; 1 .*: 7$/)
  })
  it('airports: an empty list, a column that is gone, and one without a country', async () => {
    const run = (csv: string, params = {}) => {
      answers.push(new Response(csv))
      return CONNECTORS.ourairports.run('airports_csv', params, ctx())
    }
    expect((await run('')).fetched).toBe(0)
    await expect(run('ident,type\n')).rejects.toThrow('missing column name')
    const head = 'ident,type,name,latitude_deg,longitude_deg,iso_country,municipality,iata_code'
    const { airports } = await run(`${head}\n\nX,small_airport,Field,1,2,,,abc`, { types: ['small_airport'] })
    expect(airports).toMatchObject([{ iata_code: 'ABC', icao_code: null, country_code: null, municipality: null }])
    await expect(CONNECTORS.ourairports.run('other', {}, ctx())).rejects.toThrow('no sync handler')
  })
})
