// The layout of a table as a person sets it: the order, width and visibility of its columns, by column name.
import { cssNum } from './cssSafe'
import type { Sort } from './listRows'

export type Pref = {
  order?: string[]
  hidden?: string[]
  widths?: Record<string, number>
  /** The size of the letters in px; without it each cell keeps its own */
  size?: number
  sort?: Sort
}
export type Prefs = Record<string, Pref>
/** A table on the page: its key (page and column names) and the names of its columns. */
export type Meta = { h: string; labels: string[] }

export const DEFAULT_W = 140
export const MIN_W = 48
export const SIZES = { min: 9, max: 22, plain: 13 }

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

// The line at the end of each header shows where its width is taken; the arrows show that a click sorts.
const BASE = `table[data-tk] > thead > tr > th{background-image:linear-gradient(var(--byk-border),var(--byk-border))!important;background-repeat:no-repeat!important;background-size:2px 60%!important;background-position:right center!important}
[dir="rtl"] table[data-tk] > thead > tr > th{background-position:left center!important}
table[data-tk] > thead > tr > th[data-tk-edge]{cursor:col-resize!important;background-image:linear-gradient(#129AF1,#129AF1)!important;background-size:3px 100%!important}
table[data-tk] > thead > tr > th[data-tk-sort]{cursor:pointer}
table[data-tk] > thead > tr > th[aria-sort="none"]::after{content:"⇅";content:"⇅" / "";margin-inline-start:5px;font-size:10px;opacity:.55}
table[data-tk] > thead > tr > th[data-tk-sort][aria-sort="ascending"]::after{content:"▲";content:"▲" / "";margin-inline-start:5px;font-size:10px;color:#129AF1}
table[data-tk] > thead > tr > th[data-tk-sort][aria-sort="descending"]::after{content:"▼";content:"▼" / "";margin-inline-start:5px;font-size:10px;color:#129AF1}
table[data-tk] > thead > tr > th[data-tk-dragging]{opacity:.45}
table[data-tk] > thead > tr > th[data-tk-drop="l"]{box-shadow:inset 3px 0 0 #129AF1}
table[data-tk] > thead > tr > th[data-tk-drop="r"]{box-shadow:inset -3px 0 0 #129AF1}
@media (max-width: 640px){table[data-tk] > thead > tr > th{background-image:none!important}}
`

/** One size for all letters of the table; the names of the columns stay a little smaller */
function sizeCss(sel: string, size: number) {
  const px = Math.min(SIZES.max, Math.max(SIZES.min, cssNum(size, SIZES.plain)))
  return `${sel} > :is(tbody,tfoot) > tr > *, ${sel} > :is(tbody,tfoot) > tr > * *{font-size:${px}px!important}
${sel} > thead > tr > *, ${sel} > thead > tr > * *{font-size:${Math.max(SIZES.min, px - 2)}px!important}\n`
}

/**
 * Rows only take an order inside a grid or a flex box. A table with widths of its own is one already; any other becomes a
 * grid with as many columns as are shown, as wide as their words, like the table was.
 */
function sortCss(sel: string, columns: number, flex: boolean) {
  const cards = `${sel}:is(.byk-cards,.byk-stack-table) > tbody{display:flex!important;flex-direction:column}`
  const grid = (s: string) => {
    const joined = Array.from({ length: columns }, (_, i) => i + 1).slice(1)
    return `${s}{display:grid;grid-template-columns:repeat(${columns},auto)}
${s} > colgroup{display:none}
${s} > :is(thead,tbody,tfoot), ${s} > :is(thead,tbody,tfoot) > tr{display:grid;grid-column:1/-1;grid-template-columns:subgrid}
${s} > * > tr > *{min-width:0;align-content:center}
${s} > * > tr > [colspan]:not([colspan="1"]){grid-column:1/-1}
${joined.map(n => `${s} > * > tr > [colspan="${n}"]{grid-column:span ${n}}`).join('\n')}`
  }
  const wide = flex ? `${sel} > tbody{display:flex!important;flex-direction:column}` : grid(sel)
  return `@media (min-width: 641px) {\n${wide}\n}
@media (max-width: 640px) {\n${cards}\n${grid(`${sel}:not(.byk-cards,.byk-stack-table)`)}\n}\n`
}

function fixedCss(sel: string, labels: string[], hidden: Set<string>, p: Pref) {
  const order = effectiveOrder(labels, p)
  const total = labels.filter(l => !hidden.has(l)).reduce((a, l) => a + widthOf(p, l), 0)
  // on a phone the rows are cards: no widths and no order there
  let s = `@media (min-width: 641px) {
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

function tableCss({ h, labels }: Meta, p: Pref) {
  const sel = `table[data-tk="${h}"]`
  const hidden = new Set((p.hidden || []).filter(l => labels.includes(l)))
  let s = ''
  labels.forEach((l, i) => {
    if (hidden.has(l)) s += `${sel} > * > tr > :nth-child(${i + 1}){display:none!important}\n`
  })
  if (p.size) s += sizeCss(sel, p.size)
  if (isFlex(p)) s += fixedCss(sel, labels, hidden, p)
  if (p.sort && labels.includes(p.sort.col)) s += sortCss(sel, labels.length - hidden.size, isFlex(p))
  return s
}

/** The one stylesheet for the tables on the page. */
export const layoutCss = (metas: Meta[], prefs: Prefs) =>
  BASE + metas.map(m => (prefs[m.h] ? tableCss(m, prefs[m.h]) : '')).join('')

/** Layouts with the changes that are not in the account yet; null = back to the default. */
export function withUnsaved(saved: Prefs, unsaved: Record<string, Pref | null>): Prefs {
  const all: Record<string, Pref | null> = { ...saved, ...unsaved }
  return Object.fromEntries(Object.entries(all).filter((e): e is [string, Pref] => e[1] !== null))
}
