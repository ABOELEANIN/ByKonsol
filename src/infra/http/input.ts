// What a server route accepts (docs/adr/0012-route-input.md). Every route names its fields and their kinds here
// and gets typed values back, so nothing a caller sends is used unread. A value of the wrong kind reads as "not
// given" (an id: as an id that finds nothing), and the route gives its own message for that.
import { BODY_MAX_LARGE, jsonBody } from './body'

/** Turns what was sent into a value of a known type. */
type Reader<T> = (sent: unknown) => T
type Spec = Record<string, Reader<unknown>>
type Read<S extends Spec> = { [K in keyof S]: ReturnType<S[K]> }

/** The id of nothing: what an unreadable id becomes, so that it is refused as "not found" and never as "not given". */
export const NO_ID = '00000000-0000-0000-0000-000000000000'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Text exactly as typed, for passwords and message bodies. A number becomes text; a list or an object does not. */
export const rawText: Reader<string> = sent =>
  typeof sent === 'string' ? sent : typeof sent === 'number' && Number.isFinite(sent) ? String(sent) : ''

/** Text without the spaces around it. */
export const text: Reader<string> = sent => rawText(sent).trim()

/** A record id; '' when none was sent, NO_ID when it is not an id. */
export const id: Reader<string> = sent => {
  if (sent === undefined || sent === null || sent === '') return ''
  const value = text(sent)
  return UUID.test(value) ? value : NO_ID
}

/** true or false; null when neither was sent. */
export const flag: Reader<boolean | null> = sent => (typeof sent === 'boolean' ? sent : null)

/** A number from `min` to `max`, also when it was sent as text; null when it is missing or outside. */
export const numberIn =
  (min: number, max: number): Reader<number | null> =>
  sent => {
    const value = text(sent)
    const n = Number(value)
    return value && n >= min && n <= max ? n : null
  }

/** One of the given words; null for anything else. */
export const oneOf =
  <T extends string>(...words: T[]): Reader<T | null> =>
  sent =>
    words.find(w => w === sent) ?? null

/** Every entry of a list; empty when no list was sent. */
export const listOf =
  <T>(read: Reader<T>): Reader<T[]> =>
  sent =>
    Array.isArray(sent) ? sent.map(read) : []

/** Undefined when the field was not sent at all, for routes where "not sent" means "leave as it is". */
export const ifSent =
  <T>(read: Reader<T>): Reader<T | undefined> =>
  sent =>
    sent === undefined ? undefined : read(sent)

/** Not checked here. Only for a value that is checked further on: say where, beside the field. */
export const asSent: Reader<unknown> = sent => sent

/** An object with these fields. */
export const fields =
  <S extends Spec>(spec: S): Reader<Read<S>> =>
  sent => {
    const from = sent && typeof sent === 'object' && !Array.isArray(sent) ? new Map(Object.entries(sent)) : new Map()
    return Object.fromEntries(Object.entries(spec).map(([name, read]) => [name, read(from.get(name))])) as Read<S>
  }

/** The fields of a JSON body. A body that is too large or not a JSON object reads as one without fields. */
export async function readBody<S extends Spec>(req: Request, spec: S, opts: { max?: number; large?: boolean } = {}) {
  return fields(spec)(await jsonBody(req, { max: opts.large ? BODY_MAX_LARGE : opts.max }))
}

/** The fields in the page address, after the question mark. The first one counts when a name comes twice. */
export function readQuery<S extends Spec>(req: Request, spec: S) {
  const query = new URL(req.url).searchParams
  return fields(spec)(Object.fromEntries(Object.keys(spec).map(name => [name, query.get(name) ?? undefined])))
}

/** The fields of a JSON cookie this app set itself. */
export function readCookie<S extends Spec>(value: string | undefined, spec: S) {
  let sent: unknown
  try {
    sent = JSON.parse(value || '{}')
  } catch {
    sent = undefined
  }
  return fields(spec)(sent)
}
