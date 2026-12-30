/*
 * An external organization of the own country shows where it is behind its name: "Lotus Freight (MNL)" (docs/adr/0069).
 * The names come from public.fn_party_areas; every screen writes the sign itself (screen.ts), so no page has to think of it.
 * Fields that a person fills in, printed papers and files keep the registered name.
 */
import { SB_URL, SB_KEY } from './name-source'

const SIGNS: Record<string, string> = { DOMESTIC: 'MNL', FREE_ZONE: 'FZN', ECONOMIC_ZONE: 'EZN' }
/** A name that says it in words already: "Port Said Hangers (Free Zone)" */
const IN_WORDS =
  /\s*\((?:mainland|free zone|economic zone|البر الرئيسي|(?:ال)?منطقة (?:ال)?حرة|(?:ال)?منطقة (?:ال)?اقتصادية)\)$/i
const CHANGED = 'byk-party-areas'
const READ_AGAIN_MS = 60_000

type PartyArea = { name: string; area: string }
type Signs = {
  find: RegExp
  undo: RegExp
  firsts: Set<string>
  sign: Map<string, string>
  inWords: Map<string, string>
}

let signs: Signs | null = null
const key = (s: string) => s.toLowerCase()
const WORDS = /[\p{L}\p{N}]+/gu
const anyOf = (names: Iterable<string>) => [...names].map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')

/** The names to look for; none takes every sign away */
export function setPartyAreas(rows: PartyArea[]) {
  // the longest first: "Delta Trading" is not "Delta"
  const known = rows.filter(r => r.name && SIGNS[r.area]).sort((a, b) => b.name.length - a.name.length)
  if (!known.length) return void (signs = null)
  const sign = new Map<string, string>()
  const inWords = new Map<string, string>()
  for (const { name, area } of known) {
    const signed = `${name.replace(IN_WORDS, '')} (${SIGNS[area]})`
    sign.set(key(name), ` (${SIGNS[area]})`)
    if (!inWords.has(key(signed))) inWords.set(key(signed), IN_WORDS.exec(name)?.[0] ?? '')
  }
  signs = {
    ...{ sign, inWords, firsts: new Set(known.flatMap(r => key(r.name).match(WORDS)?.[0] ?? [])) },
    find: new RegExp(
      `(?<![\\p{L}\\p{N}@])(${anyOf(known.map(r => r.name))})(?![\\p{L}\\p{N}@])(\\s*\\((?:MNL|FZN|EZN)\\))?`,
      'giu',
    ),
    undo: new RegExp(`(?<![\\p{L}\\p{N}@])(?:${anyOf(inWords.keys())})`, 'giu'),
  }
}

/** The text with the sign behind every name of an external organization in it */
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
  return text.replace(find, (all: string, name: string, has?: string) =>
    has ? all : name.replace(IN_WORDS, '') + (sign.get(key(name)) ?? ''),
  )
}

/** The text of a screen with the registered names again: for papers and files */
export function withoutAreas(text: string): string {
  if (!signs) return text
  const { undo, inWords } = signs
  return text.replace(undo, name => name.slice(0, name.lastIndexOf(' (')) + (inWords.get(key(name)) ?? ''))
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
