// TRANSLATION AUDIT: the list of all texts, its filters and its pages. No React, no database.
export const LANGS = [
  { k: 'ar', label: 'ARABIC', rtl: true },
  { k: 'tr', label: 'TURKISH', rtl: false },
  { k: 'fr', label: 'FRENCH', rtl: false },
  { k: 'es', label: 'SPANISH', rtl: false },
  { k: 'zh_cn', label: 'CHINESE', rtl: false },
  { k: 'de', label: 'GERMAN', rtl: false },
  { k: 'hi', label: 'HINDI', rtl: false },
  { k: 'pt', label: 'PORTUGUESE', rtl: false },
  { k: 'ja', label: 'JAPANESE', rtl: false },
  { k: 'ru', label: 'RUSSIAN', rtl: false },
  { k: 'ko', label: 'KOREAN', rtl: false },
] as const
// The built-in dictionary of the app holds the first five languages; the others come from the database (AI, then reviewed here)
const BUILT = ['ar', 'tr', 'fr', 'es', 'zh_cn'] as const
export type LangKey = (typeof LANGS)[number]['k']
/** The built-in dictionary: for each English text the five languages that the app holds itself. */
type Builtin = Record<string, (string | undefined)[]>
/** One text with its translations, as public.fn_tr_audit_list_12 returns it, merged with the built-in dictionary. */
export type TrRow = {
  en: string
  kind: string
  virtual?: boolean
  reviewed?: boolean | null
  reviewed_at?: string | null
  edited_at?: string | null
  updated_at?: string | null
  by_name?: string | null
  last_error?: string | null
  builtin?: (string | undefined)[] | null
} & { [K in LangKey]?: string | null }
const PAGE = 100

export const wordsOf = (r?: TrRow) =>
  Object.fromEntries(LANGS.map(l => [l.k, r?.[l.k] || ''])) as Record<LangKey, string>
const isMissing = (r: TrRow) => LANGS.some(l => !r[l.k])

/** The rows of the database and the built-in dictionary in one list: names, then screen texts, then what is only built in. */
export function mergeRows(db: TrRow[], builtin: Builtin): TrRow[] {
  const seen = new Map<string, TrRow>()
  for (const r of db) {
    const own = builtin[r.en] || null
    const row: TrRow = { ...r, builtin: own }
    if (own) BUILT.forEach((k, i) => (row[k] ||= own[i] || null))
    seen.set(r.en, row)
  }
  for (const [en, own] of Object.entries(builtin)) {
    if (seen.has(en)) continue
    const row: TrRow = { en, kind: 'dict', reviewed: false, builtin: own, virtual: true }
    BUILT.forEach((k, i) => (row[k] = own[i] || null))
    seen.set(en, row)
  }
  const order = (k: string) => (k === 'name' ? 0 : k === 'ui' ? 1 : 2)
  return Array.from(seen.values()).sort(
    (a, b) => order(a.kind) - order(b.kind) || a.en.toLowerCase().localeCompare(b.en.toLowerCase()),
  )
}

/** The states a text can be filtered by, with the words on the button and in the list. */
export const STATUSES: { key: string; button: string; label: string; test: (r: TrRow) => boolean }[] = [
  { key: 'unreviewed', button: 'NOT REVIEWED', label: 'Not reviewed', test: r => !r.reviewed },
  { key: 'reviewed', button: 'REVIEWED', label: 'Reviewed', test: r => !!r.reviewed },
  { key: 'edited', button: 'EDITED', label: 'Edited', test: r => !!r.edited_at },
  { key: 'missing', button: 'MISSING A LANGUAGE', label: 'Missing a language', test: isMissing },
  { key: 'error', button: 'AI ERRORS', label: 'AI errors', test: r => !!r.last_error },
]
/** How many texts have each state. */
export const countStatuses = (all: TrRow[]) =>
  Object.fromEntries(STATUSES.map(s => [s.key, all.filter(s.test).length])) as Record<string, number>

interface TrFilter {
  words: string
  kind: string
  status: string
}
export function filterRows(all: TrRow[], f: TrFilter): TrRow[] {
  const test = STATUSES.find(s => s.key === f.status)?.test
  const q = f.words.trim().toLowerCase()
  return all.filter(
    r =>
      (!f.kind || r.kind === f.kind) &&
      (!test || test(r)) &&
      (!q || [r.en, ...LANGS.map(l => r[l.k])].some(x => x?.toLowerCase().includes(q))),
  )
}

/** One page of the list. A page that does not exist any more becomes the last one. */
export function pageOf(rows: TrRow[], wanted: number) {
  const pages = Math.max(1, Math.ceil(rows.length / PAGE))
  const page = Math.min(wanted, pages - 1)
  return { page, pages, rows: rows.slice(page * PAGE, page * PAGE + PAGE) }
}
