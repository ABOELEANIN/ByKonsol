/**
 * 17TRACK: where a parcel is, for many couriers (https://api.17track.net/en/doc?version=v2.4).
 * Key: TRACK17_API_KEY, sent in 17token. A parcel is counted once, when it is registered; reading it again is free.
 * So it is always read first, and registered only when 17TRACK does not follow it yet.
 */
import { request } from '../http'
import type { Connector, ConnectorCtx } from '../types'
import { day, num, rec, str } from './panvaya'

const API = 'https://api.17track.net/track/v2.4'

type ParcelAsk = { number: string; carrier?: number }
type ParcelEvent = { time: string | null; text: string; place: string | null }
export type Parcel = {
  number: string
  /** Main status of 17TRACK, such as InTransit or Delivered; null: 17TRACK is still looking it up */
  status: string | null
  /** the day the courier expects to deliver it */
  expected: string | null
  events: ParcelEvent[]
}

const list = (v: unknown) => (Array.isArray(v) ? v.map(rec) : [])

const NOT_FOLLOWED = -18019902
const ALREADY_FOLLOWED = -18019901
const NOTHING_YET = -18019909

/** Refusals in plain words */
const PLAIN = new Map([
  [-18010001, '17TRACK does not accept questions from this server. Check the list of allowed addresses there.'],
  [-18010002, 'The key of 17TRACK is not right'],
  [-18010012, '17TRACK does not know this kind of tracking number'],
  [-18019903, '17TRACK cannot tell which courier this is. Choose the courier.'],
  [-18019907, 'The parcels of 17TRACK for today are used up'],
  [-18019908, 'The parcels of 17TRACK are used up'],
])
const refusal = (e: Record<string, unknown>) =>
  new Error(PLAIN.get(num(e.code) ?? 0) ?? `17TRACK refused: ${str(e.message) ?? e.code}`)

async function call(ctx: ConnectorCtx, endpoint: string, body: unknown, consumed = 0) {
  const { data } = await request({
    provider: 'TRACK17',
    endpoint,
    url: `${API}/${endpoint}`,
    init: {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', '17token': ctx.env.TRACK17_API_KEY ?? '' },
      body: JSON.stringify(body),
    },
    retries: 0,
    consumed,
    log: ctx.log,
    fetchImpl: ctx.fetchImpl,
    sleep: ctx.sleep,
  })
  const answer = rec(data)
  const inside = rec(answer.data)
  const wrong = list(inside.errors)[0] ?? (answer.code === 0 ? null : answer)
  if (wrong) throw refusal(wrong)
  return inside
}

/** What 17TRACK says about the one parcel that was asked: its record, or the refusal. */
async function askOne(ctx: ConnectorCtx, endpoint: string, ask: ParcelAsk, consumed = 0) {
  const data = await call(ctx, endpoint, [ask], consumed)
  const refused = list(data.rejected)[0]
  return { found: list(data.accepted)[0], refused: refused ? rec(refused.error) : null }
}

function eventOf(e: Record<string, unknown>): ParcelEvent {
  return { time: day(e.time_utc) ?? day(e.time_iso), text: str(e.description) ?? '', place: str(e.location) }
}
const at = (e: ParcelEvent) => (e.time ? Date.parse(e.time) : 0)

function parcelOf(number: string, found: Record<string, unknown> | undefined): Parcel {
  const info = rec(found?.track_info)
  const expected = rec(rec(info.time_metrics).estimated_delivery_date)
  return {
    number,
    status: str(rec(info.latest_status).status),
    expected: day(expected.to) ?? day(expected.from),
    events: list(rec(info.tracking).providers)
      .flatMap(p => list(p.events))
      .map(eventOf)
      .sort((a, b) => at(b) - at(a)),
  }
}

/** The parcel as 17TRACK knows it. A parcel asked for the first time is registered, and can still be without a status. */
export async function trackParcel(ask: ParcelAsk, ctx: ConnectorCtx): Promise<Parcel> {
  let { found, refused } = await askOne(ctx, 'gettrackinfo', ask)
  if (refused?.code === NOT_FOLLOWED) {
    const start = await askOne(ctx, 'register', ask, 1)
    if (start.refused && start.refused.code !== ALREADY_FOLLOWED) throw refusal(start.refused)
    await (ctx.sleep ?? (ms => new Promise<void>(done => setTimeout(done, ms))))(6000)
    ;({ found, refused } = await askOne(ctx, 'gettrackinfo', ask))
  }
  if (refused && refused.code !== NOTHING_YET) throw refusal(refused)
  return parcelOf(ask.number, found)
}

export const track17: Connector = {
  provider: 'TRACK17',
  requiredEnv: ['TRACK17_API_KEY'],

  /** Every new parcel is counted: only a person starts one, never a job. */
  async run(endpoint) {
    throw new Error(`TRACK17 endpoint ${endpoint} has no sync handler`)
  },

  async test(ctx) {
    const left = num((await call(ctx, 'getquota', {})).quota_remain)
    return { ok: true, detail: `Signed in; parcels left: ${left ?? 'not reported'}` }
  },
}
