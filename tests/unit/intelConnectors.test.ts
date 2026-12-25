// Aircraft and airports from outside: what is asked, what is made of the answer, and what happens when none comes.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CONNECTORS } from '@/features/intel/lib/connectors'
import { searchSailings } from '@/features/intel/lib/connectors/panvaya'
import { trackContainer } from '@/features/intel/lib/connectors/panvayaTracking'
import { track17, trackParcel } from '@/features/intel/lib/connectors/track17'
import { containerNo, isContainerNo } from '@/features/intel/lib/containerNo'
import { trackingPage } from '@/features/intel/lib/couriers'
import { redact, request } from '@/features/intel/lib/http'
import type { ConnectorCtx } from '@/features/intel/lib/types'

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

describe('answers with gaps', () => {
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

describe('sailings', () => {
  const env = { PANVAYA_API_KEY: 'hidden' }
  const ask = { from: 'EGALY', to: 'NLRTM', weeks: 4, carriers: [] }
  const ship = { carrier: 'Maersk', carrierCode: 'MAEU', departure: '2026-12-20T10:00:00+02:00', direct: true }

  it('come sorted, an arrival nobody published stays empty, and every carrier tells how it went', async () => {
    const later = { ...ship, arrival: '2027-01-02T08:00:00+01:00', transitHours: 311, vesselName: 'EVER ONE' }
    const sooner = { ...ship, departure: '2026-12-10T10:00:00+02:00', arrival: null }
    const carrierStatuses = { MAEU: { carrier: 'Maersk', status: 'FOUND' }, MSCU: { status: 'TIMEOUT' }, ZIMU: null }
    answers.push(
      json({
        sailings: [later, sooner, { ...ship, departure: 'soon' }, { departure: '2026-12-10' }, null],
        carrierStatuses,
      }),
    )
    const found = await searchSailings({ ...ask, date: '2026-12-05', carriers: ['MAEU'] }, ctx(env))
    expect(found.sailings).toHaveLength(2)
    expect(found.sailings[0]).toMatchObject({ departure: sooner.departure, arrival: null, vessel: null })
    expect(found.sailings[1]).toMatchObject({ vessel: 'EVER ONE', transit_hours: 311, direct: true })
    expect(found.carriers).toEqual([
      { carrier: 'Maersk', status: 'FOUND' },
      { carrier: 'MSCU', status: 'TIMEOUT' },
      { carrier: 'ZIMU', status: 'UNKNOWN' },
    ])
    expect(calls[0].url).toBe('https://api.panvaya.com/api/v1/schedules/search')
    expect(calls[0].init.headers).toMatchObject({ 'X-API-Key': 'hidden' })
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      origin: 'EGALY',
      destination: 'NLRTM',
      weeks: 4,
      date: '2026-12-05',
      carriers: ['MAEU'],
    })
  })

  it('none is an answer, and a failure is not asked again because every search costs', async () => {
    answers.push(new Response('{}', { status: 404 }))
    expect(await searchSailings(ask, ctx(env))).toEqual({ sailings: [], carriers: [] })
    answers.push(json({}))
    expect(await searchSailings(ask, ctx(env))).toEqual({ sailings: [], carriers: [] })
    calls = []
    answers.push(new Response('{}', { status: 503 }), json({ sailings: [ship] }))
    await expect(searchSailings(ask, ctx(env))).rejects.toThrow()
    expect(calls).toHaveLength(1)
  })

  it('the test only reads what is left, and no job can start a search', async () => {
    answers.push(json({ creditLimit: 100, creditsUsed: 40 }), json({}))
    expect(await CONNECTORS.panvaya.test(ctx(env))).toEqual({ ok: true, detail: 'Signed in; credits left: 60' })
    expect((await CONNECTORS.panvaya.test(ctx())).detail).toBe('Signed in; credits left: not reported')
    expect(calls.every(c => c.url.endsWith('/usage'))).toBe(true)
    await expect(CONNECTORS.panvaya.run('schedules_search', {}, ctx(env))).rejects.toThrow('no sync handler')
  })
})

describe('container tracking', () => {
  const env = { PANVAYA_API_KEY: 'hidden' }
  const box = 'ABCU1234560'
  const stop = (id: number, more = {}) => ({ location_id: id, ...more })
  const locations = [
    { id: 1, name: 'Shanghai', locode: 'CNSHA', country_code: 'CN', timezone: 'Asia/Shanghai' },
    { id: 2, name: 'Alexandria', locode: 'EGALY', country_code: 'EG' },
  ]
  const events = [
    { event_code: 'DISC', event_name: 'Discharge', event_time: '2027-01-09T08:00:00Z', actual: false, location_id: 2 },
    { event_code: null, event_name: 'Cargo received', event_time: null, actual: false },
    {
      ...{ event_code: 'LOAD', event_name: 'Load', event_time: '2026-12-10T08:00:00Z', actual: true },
      ...{ location_id: 1, transport_id: 7 },
    },
  ]
  const data = {
    shipping_line: { scac: 'MSCU', name: 'MSC' },
    status: 'in_transit',
    journey: {
      origin: stop(1),
      port_of_lading: stop(1, { actual_departure_at: '2026-12-11T00:00:00Z' }),
      port_of_discharge: stop(2, { estimated_arrival_at: '2027-01-08T00:00:00Z' }),
      destination: stop(2),
    },
    locations,
    transports: [{ id: 7, mode: 'vessel', name: 'EVER ONE', voyage_number: '12W' }],
    containers: [{ number: 'OTHER' }, { number: box, equipment: { iso_code: '45G1' }, events }],
    route_data: {
      current_position: { latitude: 0, longitude: 70.5, estimated: false, observed_at: '2026-12-25T10:00:00Z' },
      ais: { distance_to_go: 3100 },
    },
  }

  it('tells the ports once, the events in order and the place of the ship', async () => {
    answers.push(json({ data, errors: [] }))
    const got = await trackContainer({ container: box, line: 'MSCU' }, ctx(env))
    expect(got).toMatchObject({ container: box, line: 'MSC', equipment: '45G1', delivered: false, miles_to_go: 3100 })
    expect(got.stops).toMatchObject([
      { role: 'PORT OF LOADING', place: { code: 'CNSHA' }, departed: true, arrival: null, arrived: false },
      { role: 'PORT OF DISCHARGE', place: { code: 'EGALY' }, arrived: false, arrival: '2027-01-08T00:00:00Z' },
    ])
    expect(got.events.map(e => e.name)).toEqual(['Load', 'Discharge', 'Cargo received'])
    expect(got.events[0]).toMatchObject({ vessel: 'EVER ONE', voyage: '12W', actual: true, place: { code: 'CNSHA' } })
    expect(got.position).toEqual({ lat: 0, lon: 70.5, estimated: false, seen_at: '2026-12-25T10:00:00Z' })
    expect(JSON.parse(String(calls[0].init.body))).toEqual({
      ...{ container: box, shipping_line_scac: 'MSCU', include_route_data: true },
    })
  })

  it('an inland origin and destination are stops of their own, and gaps stay empty', async () => {
    const inland = { origin: stop(1), port_of_lading: stop(2), port_of_discharge: null, destination: stop(1) }
    answers.push(json({ data: { status: 'delivered', journey: inland, locations } }))
    const got = await trackContainer({ container: box }, ctx(env))
    expect(got.stops.map(s => s.role)).toEqual(['ORIGIN', 'PORT OF LOADING', 'DESTINATION'])
    expect(got).toMatchObject({ delivered: true, line: null, equipment: null, events: [], position: null })
  })

  it.each([
    [404, {}, /No shipping line knows/],
    [402, {}, /credits of Panvaya are used up/],
    [429, {}, /Wait a minute/],
    [503, {}, /HTTP 503/],
    [200, { data: null, errors: [{ code: 'CARRIER_MAINTENANCE' }] }, /shipping line does not answer/],
    [200, { data: { errors: [{ code: 'UPSTREAM_ERROR' }] } }, /shipping line does not answer/],
  ])('%i %j is told and not asked again', async (status, body, why) => {
    calls = []
    answers.push(new Response(JSON.stringify(body), { status }))
    await expect(trackContainer({ container: box }, ctx(env))).rejects.toThrow(why)
    expect(calls).toHaveLength(1)
  })

  it('a container number has the right check digit', () => {
    expect(containerNo(' abcu 123456-0 ')).toBe(box)
    expect([box, 'CSQU3054383', 'MSCU6639870'].map(isContainerNo)).toEqual([true, true, true])
    expect(['ABCU1234561', 'ABC1234560', '', 'ABCX1234560'].map(isContainerNo)).toEqual([false, false, false, false])
  })
})

describe('17TRACK', () => {
  const key = { TRACK17_API_KEY: 'hidden' }
  const no = '1234567890'
  const refused = (code: number) =>
    json({ code: 0, data: { accepted: [], rejected: [{ number: no, error: { code } }] } })
  const event = (time_utc: string, description: string) => ({ time_utc, description, location: 'CAIRO' })
  const known = json({
    code: 0,
    data: {
      accepted: [
        {
          number: no,
          track_info: {
            latest_status: { status: 'InTransit' },
            time_metrics: { estimated_delivery_date: { from: null, to: '2026-12-28T10:00:00Z' } },
            tracking: {
              providers: [
                { events: [event('2026-12-24T08:00:00Z', 'Sent'), event('2026-12-25T08:00:00Z', 'Arrived')] },
              ],
            },
          },
        },
      ],
      rejected: [],
    },
  })
  const ask = () => trackParcel({ number: no, carrier: 100001 }, ctx(key))
  const asked = () => calls.map(c => c.url.split('/').pop())

  it('a parcel it follows is only read, the newest event first', async () => {
    answers.push(known.clone())
    const got = await ask()
    expect(got).toMatchObject({ number: no, status: 'InTransit', expected: '2026-12-28T10:00:00Z' })
    expect(got.events.map(e => e.text)).toEqual(['Arrived', 'Sent'])
    expect(asked()).toEqual(['gettrackinfo'])
    expect(JSON.parse(String(calls[0].init?.body))).toEqual([{ number: no, carrier: 100001 }])
  })

  it('a new parcel is registered once and then read, also when there is no news yet', async () => {
    answers.push(
      refused(-18019902),
      json({ code: 0, data: { accepted: [{ number: no }], rejected: [] } }),
      refused(-18019909),
    )
    expect(await ask()).toEqual({ number: no, status: null, expected: null, events: [] })
    expect(asked()).toEqual(['gettrackinfo', 'register', 'gettrackinfo'])
  })

  it.each([
    [[refused(-18019902), refused(-18019908)], /parcels of 17TRACK are used up/],
    [[refused(-18019903)], /Choose the courier/],
    [[refused(-1)], /17TRACK refused: -1/],
    [[json({ code: -18010002, data: { errors: [{ code: -18010002 }] } })], /key of 17TRACK is not right/],
    [[json({ code: -5, message: 'busy' })], /17TRACK refused: busy/],
  ])('refusal %# is told in plain words', async (said, why) => {
    answers.push(...said)
    await expect(ask()).rejects.toThrow(why)
  })

  it('TEST says how many parcels are left, and no job may run it', async () => {
    answers.push(json({ code: 0, data: { quota_remain: 199 } }))
    expect(await track17.test(ctx(key))).toEqual({ ok: true, detail: 'Signed in; parcels left: 199' })
    await expect(track17.run('register', {}, ctx(key))).rejects.toThrow(/no sync handler/)
  })

  it('a courier without a page of its own opens the public page', () => {
    expect(trackingPage('FEDEX', no)).toBe(`https://www.fedex.com/fedextrack/?trknbr=${no}`)
    expect([trackingPage('BOSTA', no), trackingPage('OTHER', no)]).toEqual(
      Array(2).fill(`https://t.17track.net/en#nums=${no}`),
    )
  })
})
