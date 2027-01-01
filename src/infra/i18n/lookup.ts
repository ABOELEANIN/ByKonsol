import { MESSAGES, type Locale } from './messages'
import { shownOf } from './shown'

/*
 * Finds the translation of one text shown on a screen. Used by AutoTranslate.tsx.
 * A key is an English text. It may hold {n} for a number ("{n} ORDERS") and {a}, {b}, … for any other changing part, such as a
 * name ("Remove {a}"). Signs around the words ("+ ", ":", "…") are not part of the key: they are kept from the screen.
 */

const LATIN = new Set(['tr', 'fr', 'es', 'de', 'pt', 'ru'])
const PRE = new RegExp('^[^\\p{L}\\p{N}(\\["“\'‘$\\{]*', 'u')
const SUF = /[\s:：….!?？！؟。।*→←↑↓⇅↕·,(/–—×+]*$/
const NUM = /\d+(?:[.,]\d+)*/g
const HOLE = /\{[a-m]\}/i

type Pattern = { re: RegExp; holes: string[]; text: string; weight: number }
type Dict = {
  exact: Map<string, string>
  /** texts with {a}, {b}, … by the first word of the text, by its last word when it starts with a changing part, else under '' */
  patterns: Map<string, Map<string, Pattern>>
  /** "e.g." with the signs of the language: "p. ej.", "مثال:" */
  example?: string
}

const key = (s: string) => s.replace(/\s+/g, ' ').trim().toUpperCase()
const split = (s: string) => {
  const pre = (s.match(PRE) || [''])[0]
  const rest = s.slice(pre.length)
  const suf = (rest.match(SUF) || [''])[0]
  return { pre, core: rest.slice(0, rest.length - suf.length), suf }
}
const firstWord = (k: string) => k.split(' ', 1)[0]
const MONTHS = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec'
// "23 Dec 2026", "Dec 23, 2026", "Dec 23, 10:00 AM", with or without a time behind it
const TIME = '(,? \\d{1,2}:\\d{2}.{0,6})?'
const DAY_FIRST = new RegExp(`^(\\d{1,2}) (${MONTHS})(?: (\\d{4}))?${TIME}$`)
const MONTH_FIRST = new RegExp(`^(${MONTHS}) (\\d{1,2})(?:, (\\d{4}))?${TIME}$`)

/** A date that the app wrote in English, in the language of the page. The time stays as it is. */
function lookDate(core: string): string | undefined {
  const a = DAY_FIRST.exec(core)
  const b = a ? null : MONTH_FIRST.exec(core)
  const [day, month, year, time] = a ? [a[1], a[2], a[3], a[4]] : b ? [b[2], b[1], b[3], b[4]] : []
  if (!month) return undefined
  // a year with a 29 February stands in for the one that was left out
  const date = new Date(Date.UTC(Number(year ?? 2024), MONTHS.split('|').indexOf(month), Number(day)))
  const text = new Intl.DateTimeFormat(LANG, {
    day: 'numeric',
    month: 'short',
    ...(year && { year: 'numeric' }),
    timeZone: 'UTC',
    numberingSystem: 'latn',
  }).format(date)
  return text + (time || '')
}

const lastWord = (k: string) => k.slice(k.lastIndexOf(' ') + 1)

function addPattern(m: Dict, en: string, text: string): boolean {
  const k = key(en)
  const holes: string[] = []
  // capitals count here: "NEW {a}" is a button, "New Cairo Trading" is a name
  const source = en
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(\{[a-n]\})/)
    .map(part => {
      if (part === '{n}') return '(\\d+(?:[.,]\\d+)*)'
      if (/^\{[a-m]\}$/.test(part)) return '(.+?)'
      return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    })
    .join('')
  for (const h of k.match(/\{[A-N]\}/g) || []) holes.push(h.toLowerCase())
  const literal = k.replace(/\{[A-N]\}/g, '')
  // nearly any text would match; "TO: {A}" is clear enough
  if (!/\p{L}{3}|^\p{L}{2}:/u.test(literal)) return false
  const bucket = !/[{]/.test(firstWord(k)) ? firstWord(k) : !/[{]/.test(lastWord(k)) ? lastWord(k) : ''
  let list = m.patterns.get(bucket)
  if (!list) m.patterns.set(bucket, (list = new Map()))
  if (list.get(source)?.text === text) return false
  list.set(source, { re: new RegExp(`^${source}$`, 'u'), holes, text, weight: literal.length })
  return true
}

const isPattern = (k: string) => HOLE.test(k) || (k.includes('{N}') && /\d/.test(k))

/** Adds one translation; `replace` lets it take the place of an earlier one. Answers whether something changed. */
export function addTranslation(m: Dict, en: string, translation: string | null | undefined, replace = false): boolean {
  if (!translation) return false
  const k = key(split(en).core)
  const t = split(translation).core || translation
  if (!k) return false
  if (k === 'E.G') m.example = translation.trim()
  // {n} beside a fixed number ("{n} ready (3+ organizations)") cannot be found by its numbers alone
  if (isPattern(k)) return addPattern(m, split(en).core, t)
  if (m.exact.has(k) && (!replace || m.exact.get(k) === t)) return false
  m.exact.set(k, t)
  return true
}

export function buildDict(locale: Locale, builtin: Record<string, string>): Dict {
  const m: Dict = { exact: new Map(), patterns: new Map() }
  for (const [en, tr] of Object.entries(MESSAGES[locale] || {})) addTranslation(m, en, tr)
  for (const [en, tr] of Object.entries(builtin)) addTranslation(m, en, tr)
  return m
}

function lookPattern(m: Dict, core: string, depth: number): string | undefined {
  const text = core.replace(/\s+/g, ' ').trim()
  if (text.length > 1000) return undefined // no text of the app is that long; keeps the search short
  const k = text.toUpperCase()
  let best: { p: Pattern; hit: RegExpExecArray } | undefined
  for (const bucket of new Set([firstWord(k), lastWord(k), '']))
    for (const p of m.patterns.get(bucket)?.values() || []) {
      if (best && best.p.weight >= p.weight) continue
      const hit = p.re.exec(text)
      if (hit) best = { p, hit }
    }
  if (!best) return undefined
  const { p, hit } = best
  const used: Record<string, number> = {}
  // the same sign can come back ({n} … {n}): the first one in the translation takes the first value, and so on
  return p.text.replace(/\{[a-n]\}/gi, h => {
    const name = h.toLowerCase()
    const at = p.holes.flatMap((x, i) => (x === name ? [i] : []))
    const i = at[Math.min(used[name] ?? 0, at.length - 1)]
    used[name] = (used[name] ?? 0) + 1
    return i === undefined ? '' : translateText(m, hit[i + 1], depth + 1)
  })
}

/** "e.g. Flour": the sign for an example as the language writes it, then the example */
function lookExample(m: Dict, core: string, depth: number): string | undefined {
  const eg = /^e\.g\.\s+/i.exec(core)
  if (eg && m.example) return m.example + ' ' + translateText(m, core.slice(eg[0].length), depth + 1)
}
/** The same words with other numbers in them */
function lookNumbers(m: Dict, core: string): string | undefined {
  const nums: string[] = []
  const pat = core.replace(NUM, d => {
    nums.push(d)
    return '{n}'
  })
  const t = nums.length ? m.exact.get(key(pat)) : undefined
  let k = 0
  return t?.replace(/\{n\}/g, () => nums[k++] ?? '')
}
/** a count in front of a known word: "7 DEPARTMENTS" */
function lookCounted(m: Dict, core: string): string | undefined {
  const count = /^(\d+(?:[.,]\d+)*) (.+)$/.exec(core)
  const counted = count && m.exact.get(key(count[2]))
  return counted ? `${count[1]} ${counted}` : undefined
}
/** Texts side by side, each looked up on its own */
function lookParts(m: Dict, core: string, depth: number): string | undefined {
  for (const sep of [' · ', ' — ', ' – ', ' / ', ' | ']) {
    if (!core.includes(sep)) continue
    const parts = core.split(sep)
    const out = parts.map(p => translateText(m, p, depth + 1))
    if (out.some((r, i) => r !== parts[i])) return out.join(sep)
  }
  return undefined
}
/** The word of a state as the database writes it: HOME_USE. Names of columns (ORDER_NO) stay: a file is read by them. */
function lookState(m: Dict, core: string): string | undefined {
  if (!core.includes('_') || !/^[A-Z][A-Z_]+[A-Z]$/.test(core) || /_(CODE|NAME|NO|ID|DATE|PRICE|AR|EN)$/.test(core))
    return undefined
  return m.exact.get(key(core.replace(/_/g, ' ')))
}
/** Known texts put together: "Side menu: SHIPMENTS", "MY MAP (Full screen)", "VENDOR, CUSTOMER", "REPORTS › SPEED" */
function lookTogether(m: Dict, core: string, depth: number): string | undefined {
  const all = (texts: string[]) => {
    const out = texts.map(t => translateText(m, t, depth + 1))
    return out.every((t, i) => t !== texts[i] || !/[A-Za-z]{2}/.test(t)) ? out : undefined
  }
  const extra = /^(.+) \(([^()]+)\)$/.exec(core)
  const both = extra && all([extra[1], extra[2]])
  if (both) return `${both[0]} (${both[1]})`
  for (const sep of [' › ', ': ', ', ']) {
    const out = core.includes(sep) ? all(core.split(sep)) : undefined
    if (out) return out.join(LANG === 'ar' && sep === ', ' ? '، ' : sep)
  }
  return undefined
}
function look(m: Dict, core: string, depth: number): string | undefined {
  const hit =
    m.exact.get(key(core)) ?? lookNumbers(m, core) ?? lookDate(core) ?? lookCounted(m, core) ?? lookState(m, core)
  if (hit !== undefined || depth >= 2) return hit
  return (
    lookExample(m, core, depth) ??
    lookPattern(m, core, depth) ??
    lookParts(m, core, depth) ??
    lookTogether(m, core, depth)
  )
}

let LANG = 'en'
export function setLanguage(locale: Locale) {
  LANG = locale
}

/** The signs after the words, the way the language writes them. */
function punct(suf: string, core: string) {
  if (LANG === 'ar') return suf.replace(/\?/g, '؟')
  // a full stop after a sentence; "..." and short forms such as "No." stay
  const stop = suf.trim() === '.' && core.includes(' ')
  if (LANG === 'hi') return stop ? suf.replace('.', '।') : suf
  if (LANG === 'zh-CN' || LANG === 'ja')
    return (stop ? suf.replace('.', '。') : suf).replace(/:/g, '：').replace(/\?/g, '？')
  return suf
}

// English too: a heading in capitals can be a name that somebody typed in small letters
const sameCapitals = (from: string, to: string) =>
  (LANG === 'en' || LATIN.has(LANG)) && /[A-Z]{2}/.test(from) && from === from.toUpperCase()
    ? to.toLocaleUpperCase(LANG)
    : to

/** The text in the language of `m`; the text itself when there is no translation. */
export function translateText(m: Dict, s: string, depth = 0): string {
  if (!s || !/[A-Za-z]{2}/.test(s)) return s
  const { pre, core, suf } = split(s)
  if (!core) return s
  const t = look(m, core, depth)
  if (t === undefined) return s
  return pre + sameCapitals(core, t) + punct(suf, core)
}

/** Longer than this it is a sentence of its own: it is asked for as a whole, also when a part of it is an interface word */
const SENTENCE = 60

/** Interface words first, then texts people typed (shown.ts); `ask` gets every part that has no translation yet. */
export function translateShown(m: Dict, s: string, ask: (text: string) => void): string {
  const isWord = (text: string) => m.exact.has(key(split(text).core))
  const one = (part: string) => {
    const text = part.trim()
    const own = isWord(text) ? undefined : shownOf(text)
    if (own !== undefined) return part.replace(text, () => sameCapitals(text, own))
    const t = translateText(m, part)
    if (t !== part && text.length > SENTENCE && !isWord(text)) ask(text)
    if (t !== part || !text) return t
    if (!isWord(text)) ask(text)
    return part
  }
  if (!s.includes(' · ') || isWord(s) || shownOf(s.trim()) !== undefined) return one(s)
  if (s.trim().length > SENTENCE) ask(s.trim())
  return s.split(' · ').map(one).join(' · ')
}
