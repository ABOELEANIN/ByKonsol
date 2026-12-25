// The layout of a table as a person sets it: the order, width and visibility of its columns, by column name.
import { cssNum } from './cssSafe'

export type Pref = { order?: string[]; hidden?: string[]; widths?: Record<string, number> }
export type Prefs = Record<string, Pref>
/** A table on the page: its key (page and column names) and the names of its columns. */
export type Meta = { h: string; labels: string[] }

export const DEFAULT_W = 140
export const MIN_W = 48

/** Up to this width a wide table is shown as cards (src/app/phone.css) */
export const PHONE = '(max-width: 640px)'

export function hash(s: string) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return 't' + (h >>> 0).toString(36)
}

/** The page without the record that is open, so all shipments share one layout. */
export const pageKey = (path: string) =>
  path.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id').replace(/\/\d+(?=\/|$)/g, '/:n')

const cleanLabel = (t: string) =>
  t
    .replace(/[▲▼↑↓⇅🔑]/g, '')
    .replace(/\s*\(\d[\d,]*\)\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim()

/** The name of a column above its value on a card */
export const cardLabel = cleanLabel

/** Column names from the texts of the header: sort arrows and counts go, a name that is there twice gets a number. */
export function labelsOf(texts: string[]) {
  const seen: Record<string, number> = {}
  return texts.map((t, i) => {
    let l = cleanLabel(t) || `COLUMN ${i + 1}`
    if (seen[l]) l = `${l} (${++seen[l]})`
    else seen[l] = 1
    return l
  })
}

export function effectiveOrder(labels: string[], p?: Pref) {
  const saved = (p?.order || []).filter(l => labels.includes(l))
  return [...saved, ...labels.filter(l => !saved.includes(l))]
}

/** A column dropped before ('l') or after ('r') another one. */
export function droppedAt(labels: string[], p: Pref, from: string, target: string, side: string | null): string[] {
  const order = effectiveOrder(labels, p).filter(l => l !== from)
  order.splice(order.indexOf(target) + (side === 'r' ? 1 : 0), 0, from)
  return order
}

/** A column one place further; null when it is at the end already. */
export function stepped(labels: string[], p: Pref, label: string, dir: -1 | 1): string[] | null {
  const o = effectiveOrder(labels, p)
  const i = o.indexOf(label)
  const j = i + dir
  if (i < 0 || j < 0 || j >= o.length) return null
  ;[o[i], o[j]] = [o[j], o[i]]
  return o
}

/** Shows or hides a column; the last one stays. */
export function toggled(labels: string[], p: Pref, label: string): string[] {
  const hidden = new Set(p.hidden || [])
  if (hidden.has(label)) hidden.delete(label)
  else if (labels.length - hidden.size > 1) hidden.add(label)
  return Array.from(hidden)
}

const isFlex = (p: Pref) => !!p.order?.length || (!!p.widths && Object.keys(p.widths).length > 0)
const widthOf = (p: Pref, l: string) => cssNum(p.widths?.[l], 0) || DEFAULT_W

const BASE = `table[data-tk] > thead > tr > th[data-tk-edge]{cursor:col-resize!important}
table[data-tk] > thead > tr > th[data-tk-dragging]{opacity:.45}
table[data-tk] > thead > tr > th[data-tk-drop="l"]{box-shadow:inset 3px 0 0 #38BDF8}
table[data-tk] > thead > tr > th[data-tk-drop="r"]{box-shadow:inset -3px 0 0 #38BDF8}
`

function tableCss({ h, labels }: Meta, p: Pref) {
  const sel = `table[data-tk="${h}"]`
  const hidden = new Set(p.hidden || [])
  let s = ''
  labels.forEach((l, i) => {
    if (hidden.has(l)) s += `${sel} > * > tr > :nth-child(${i + 1}){display:none!important}\n`
  })
  if (!isFlex(p)) return s
  const order = effectiveOrder(labels, p)
  const total = labels.filter(l => !hidden.has(l)).reduce((a, l) => a + widthOf(p, l), 0)
  // on a phone the rows are cards: no widths and no order there
  s += `@media (min-width: 641px) {
${sel}{display:block!important;width:${total}px!important;min-width:0!important;max-width:none!important;table-layout:fixed}
${sel} > thead, ${sel} > tbody, ${sel} > tfoot{display:block}
${sel} > * > tr{display:flex!important;width:${total}px}
${sel} > * > tr > *{flex:0 0 auto;box-sizing:border-box;overflow:hidden;text-overflow:ellipsis;min-width:0}
`
  labels.forEach((l, i) => {
    s += `${sel} > * > tr > :nth-child(${i + 1}){width:${widthOf(p, l)}px;order:${order.indexOf(l)}}\n`
  })
  return (
    s +
    `${sel} > * > tr > [colspan]:not([colspan="1"]){flex:1 1 auto!important;width:auto!important;order:0!important;display:block!important}\n}\n`
  )
}

/** The one stylesheet for the tables on the page. */
export const layoutCss = (metas: Meta[], prefs: Prefs) =>
  BASE + metas.map(m => (prefs[m.h] ? tableCss(m, prefs[m.h]) : '')).join('')

/** Layouts with the changes that are not in the account yet; null = back to the default. */
export function withUnsaved(saved: Prefs, unsaved: Record<string, Pref | null>): Prefs {
  const all: Record<string, Pref | null> = { ...saved, ...unsaved }
  return Object.fromEntries(Object.entries(all).filter((e): e is [string, Pref] => e[1] !== null))
}
