/*
 * An external organization shows what it is behind its name: "Lotus Freight (LSP) (MNLD)", or (FRG) in another country (docs/adr/0069, 0106).
 * An organization that works with the app shows its area too: "EZN TEXTILE COMPANY (EZN)" (docs/adr/0118).
 * The names come from public.fn_party_areas; every screen writes the sign itself (screen.ts), so no page has to think of it.
 * Fields that a person fills in, printed papers and files keep the registered name.
 */
import { SB_URL, SB_KEY } from './name-source'

const SIGNS: Record<string, string> = {
  LSP: 'LSP',
  FOREIGN: 'FRG',
  DOMESTIC: 'MNLD',
  FREE_ZONE: 'FZN',
  ECONOMIC_ZONE: 'EZN',
}
/** A name that says it in words already: "Port Said Hangers (Free Zone)" */
const IN_WORDS =
  /\s*\((?:mainland|free zone|economic zone|البر الرئيسي|(?:ال)?منطقة (?:ال)?حرة|(?:ال)?منطقة (?:ال)?اقتصادية)\)$/i
/** An area that takes the place of those words */
const AREA = /\((?:MNLD|FZN|EZN)\)/
const CHANGED = 'byk-party-areas'
const READ_AGAIN_MS = 60_000

/** One sign of a name; a name with two signs comes twice */
type PartyArea = { name: string; area: string }
type Signs = {
  find: RegExp
  undo: RegExp
  firsts: Set<string>
  sign: Map<string, string>
  /** Of a signed name: how long the registered name is without its area in words, and those words */
  inWords: Map<string, { length: number; words: string }>
}

let signs: Signs | null = null
const key = (s: string) => s.toLowerCase()
const WORDS = /[\p{L}\p{N}]+/gu
const anyOf = (names: Iterable<string>) => [...names].map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')

const plainName = (name: string, signed: string) => (AREA.test(signed) ? name.replace(IN_WORDS, '') : name)

/** Every name with its signs: " (LSP) (FRG)" */
function signsOf(rows: PartyArea[]) {
  const all = new Map<string, { name: string; signed: string }>()
  for (const { name, area } of rows) {
    if (!name || !SIGNS[area]) continue
    const has = all.get(key(name))?.signed ?? ''
    all.set(key(name), { name, signed: `${has} (${SIGNS[area]})` })
  }
  return [...all.values()]
}

/** The names to look for; none takes every sign away */
export function setPartyAreas(rows: PartyArea[]) {
  // the longest first: "Delta Trading" is not "Delta"
  const known = signsOf(rows).sort((a, b) => b.name.length - a.name.length)
  if (!known.length) return void (signs = null)
  const sign = new Map<string, string>()
  const inWords: Signs['inWords'] = new Map()
  for (const { name, signed } of known) {
    const plain = plainName(name, signed)
    sign.set(key(name), signed)
    if (!inWords.has(key(plain + signed))) {
      inWords.set(key(plain + signed), { length: plain.length, words: name.slice(plain.length) })
    }
  }
  signs = {
    ...{ sign, inWords, firsts: new Set(known.flatMap(r => key(r.name).match(WORDS)?.[0] ?? [])) },
    find: new RegExp(
      `(?<![\\p{L}\\p{N}@])(${anyOf(known.map(r => r.name))})(?![\\p{L}\\p{N}@])((?:\\s*\\((?:LSP|FRG|MNLD|FZN|EZN)\\))+)?`,
      'giu',
    ),
    undo: new RegExp(`(?<![\\p{L}\\p{N}@])(?:${anyOf(inWords.keys())})`, 'giu'),
  }
}

/** The text with the sign behind every name of an organization in it */
export function withAreas(text: string): string {
  if (!signs) return text
  const { find, firsts, sign } = signs
  // most texts hold no name: a look at their words is much faster than a search for every name
  if (
    !key(text)
      .match(WORDS)
      ?.some(w => firsts.has(w))
  )
    return text
  // one that has its sign already stays as it is
  return text.replace(find, (all: string, name: string, has?: string) => {
    const signed = sign.get(key(name)) ?? ''
    return has ? all : plainName(name, signed) + signed
  })
}

/** The text of a screen with the registered names again: for papers and files */
export function withoutAreas(text: string): string {
  if (!signs) return text
  const { undo, inWords } = signs
  return text.replace(undo, signed => {
    const was = inWords.get(key(signed))
    return was ? signed.slice(0, was.length) + was.words : signed
  })
}

async function readAreas(jwt: string): Promise<PartyArea[] | null> {
  const r = await fetch(SB_URL + '/rest/v1/rpc/fn_party_areas', {
    method: 'POST',
    body: '{}',
    headers: { apikey: SB_KEY || '', Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json' },
  })
  const rows: unknown = r.ok ? await r.json() : null
  return Array.isArray(rows) ? rows : null
}

/** Tells the screens that somebody chose another area */
export const partyAreasChanged = () => window.dispatchEvent(new Event(CHANGED))

/** Reads the names now, after a change, and when a page is opened a minute later. `onNew` runs when they are there. */
export function partyAreasReader(token: () => Promise<string | null>, onNew: () => void) {
  let last = 0
  let stopped = false
  const read = async () => {
    const jwt = await token().catch(() => null)
    if (!jwt || !SB_URL || !SB_KEY || stopped) return
    last = Date.now()
    // no connection: the names stay as they are
    const rows = await readAreas(jwt).catch(() => null)
    if (stopped || !rows) return
    setPartyAreas(rows)
    onNew()
  }
  const changed = () => void read()
  window.addEventListener(CHANGED, changed)
  void read()
  return {
    pageOpened: () => {
      if (Date.now() - last > READ_AGAIN_MS) void read()
    },
    stop: () => {
      stopped = true
      window.removeEventListener(CHANGED, changed)
      setPartyAreas([])
    },
  }
}
