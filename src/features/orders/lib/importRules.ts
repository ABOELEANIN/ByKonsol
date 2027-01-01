// The rules of an order upload: what is checked before the import, what is sent, and what is said afterwards. No React.
import { checkBilling, isTemporary } from './billing'
import type { OrderKind, OrderLineIn, ParsedOrder } from './ordersExcel'
import type { ApplyResult } from './ordersMapping'
import type { Chunk } from './ordersBulk'
import { plural } from '@/shared/lib/format'
import { FCA_WHERE } from '@/shared/lib/incoterms'
import { approvalOf, readyOf } from './orderRules'
import type { Opt, Order, Party } from './ordersShared'

export interface Preview {
  orders: ParsedOrder[]
  problems: string[]
  notes: string[]
  file: string
  ai: boolean
  stats?: ApplyResult['stats']
  failures?: string[]
}
export type OnExisting = 'skip' | 'update'
export interface Lists {
  parties: Party[]
  incoterms: Opt[]
  uoms: Opt[]
}

const normTax = (t: string) => t.replace(/[^0-9a-z]/gi, '').toUpperCase()
const normName = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ')

/** Finds the external organization of an uploaded order in the list, by tax ID first, then by name */
function partyFinder(parties: Party[]) {
  // Match against every Master Data partner; active partners and linked external organizations win ties
  const ranked = [...parties].sort((a, b) => Number(b.active) - Number(a.active) || Number(!!b.id) - Number(!!a.id))
  const byTax = new Map<string, Party>(),
    byName = new Map<string, Party>()
  for (const p of ranked) {
    const t = normTax(p.tax_id),
      n = normName(p.name)
    if (t && !byTax.has(t)) byTax.set(t, p)
    if (n && !byName.has(n)) byName.set(n, p)
  }
  return (who: ParsedOrder['stakeholder'] | { tax_id?: string; name?: string }) =>
    byTax.get(normTax(who?.tax_id || '')) || (who?.name ? byName.get(normName(who.name)) : undefined)
}

const when = (wrong: boolean, text: string) => (wrong ? [text] : [])

const lineFaults = (l: OrderLineIn, uoms: Opt[]) => [
  ...when(!Number.isInteger(l.line_no) || l.line_no < 1, 'line number'),
  ...when(!l.item_code, 'goods/service code'),
  ...when(!l.description_ar && !l.description_en, 'description'),
  ...when(!l.uom, 'UOM'),
  ...when(!!l.uom && !uoms.some(u => u.code === l.uom), `UOM "${l.uom}"`),
  ...when(!(l.qty > 0), 'QTY'),
  ...when(!(l.unit_price >= 0), 'unit price'),
]

function lineProblems(lines: OrderLineIn[], uoms: Opt[]): string[] {
  const problems: string[] = []
  const nums = new Set<number>()
  lines.forEach(l => {
    const bad = [...when(nums.has(l.line_no), 'repeated line number'), ...lineFaults(l, uoms)]
    nums.add(l.line_no)
    if (bad.length) problems.push(`Line ${l.line_no || '?'}: check ${bad.join(', ')}`)
  })
  return problems
}

function partyProblems({ stakeholder }: ParsedOrder, party: Party | undefined): string[] {
  if (party) return when(party.approval === 'rejected', `${party.name} was rejected as an external organization`)
  if (stakeholder?.name) return []
  const tax = normTax(stakeholder?.tax_id || '')
  return [tax ? 'New external organization: add the name' : 'No external organization name or tax ID']
}

function headProblems(o: ParsedOrder, party: Party | undefined, incoterms: Opt[]): string[] {
  return [
    ...partyProblems(o, party),
    ...when(!o.order_no, 'Order number is missing'),
    ...when(!/^\d{4}-\d{2}-\d{2}$/.test(o.order_date || ''), 'Order date is missing or not a date'),
    ...when(
      !!o.incoterm && !incoterms.some(i => i.code === o.incoterm),
      o.incoterm === 'FCA' ? FCA_WHERE : `Unknown Incoterm "${o.incoterm}"`,
    ),
    ...when(!o.lines.length, 'No goods & services'),
  ]
}

/** Whose order it is: the organization that was found, else what the file says. */
const partyOf = ({ stakeholder }: ParsedOrder, p: Party | undefined) =>
  p?.key || p?.id || normTax(stakeholder?.tax_id || '') || stakeholder?.name || ''

/** Checks every order and matches external organizations the company already has. */
export function checkOrders(list: ParsedOrder[], { parties, incoterms, uoms }: Lists): ParsedOrder[] {
  const find = partyFinder(parties)
  const seen = new Set<string>()
  return list.map(o => {
    const p = find(o.stakeholder)
    const bill = checkBilling(o.billing, find, p)
    const key = `${partyOf(o, p).toUpperCase()}|${o.order_no.toUpperCase()}`
    const twice = seen.has(key)
    seen.add(key)
    return {
      ...o,
      stakeholder_id: p?.id || undefined,
      partner_key: p?.key,
      billing: bill.billing,
      problems: [
        ...headProblems(o, p, incoterms),
        ...bill.problems,
        ...lineProblems(o.lines, uoms),
        ...(twice ? ['This order appears twice in the file'] : []),
      ],
    }
  })
}

export const isReady = (o: ParsedOrder) => !o.problems.length

/** One order as public.fn_orders_save takes it */
export const importPayload = (o: ParsedOrder, kind: OrderKind, onExisting: OnExisting) => ({
  stakeholder_id: o.stakeholder_id,
  partner_key: o.stakeholder_id ? undefined : o.partner_key,
  stakeholder:
    o.stakeholder_id || o.partner_key
      ? undefined
      : { ...o.stakeholder, category: kind === 'PO' ? 'VENDOR' : 'CUSTOMER' },
  order_no: o.order_no,
  order_date: o.order_date,
  incoterm: o.incoterm,
  currency: o.currency,
  approved_on: o.approved_on,
  approved_by: o.approved_by,
  approval_ref: o.approval_ref,
  ready_on: o.ready_on,
  billing: o.billing,
  lines: o.lines,
  on_existing: onExisting,
})

interface ImportResult {
  saved: number
  skipped: number
  failures: string[]
  /** the orders that were refused, in the order of the failures: they stay in the preview, to be corrected or tried again */
  refused: ParsedOrder[]
}

const BATCH = 100
type Saved = { saved: number; skipped: number; wrong: string }

/** Saves the orders in batches. One bad order stops its batch: that batch is saved one by one, keeping the reasons. */
export async function saveInBatches(
  orders: ParsedOrder[],
  save: (part: ParsedOrder[]) => Promise<Saved>,
  say: (done: number) => void,
): Promise<ImportResult> {
  const result: ImportResult = { saved: 0, skipped: 0, failures: [], refused: [] }
  const add = async (part: ParsedOrder[]) => {
    const { saved, skipped, wrong } = await save(part)
    if (!wrong) {
      result.saved += saved
      result.skipped += skipped
    }
    return wrong
  }
  for (let i = 0; i < orders.length; i += BATCH) {
    say(i)
    const part = orders.slice(i, i + BATCH)
    if (!(await add(part))) continue
    for (const o of part) {
      const wrong = await add([o])
      if (!wrong) continue
      result.failures.push(wrong)
      result.refused.push(o)
    }
  }
  return result
}

/** The preview after an import: closed when all went in, else what is still to be corrected, with the reasons */
export function previewAfter(pv: Preview | null, { failures, refused }: ImportResult): Preview | null {
  if (!pv || !failures.length) return null
  const rows = new Set(refused.map(o => o.row))
  return { ...pv, orders: pv.orders.filter(o => !isReady(o) || rows.has(o.row)), failures }
}

/** What is said after the import */
export function importSummary(
  { saved, skipped, failures }: Omit<ImportResult, 'refused'>,
  orders: ParsedOrder[],
  on: OnExisting,
) {
  const temp = orders.some(
    o =>
      isTemporary({ id: o.stakeholder_id, key: o.partner_key, tax_id: o.stakeholder?.tax_id }) ||
      isTemporary(o.billing),
  )
  return [
    `${plural(saved, 'order')} ${on === 'update' ? 'imported or updated' : 'imported'}`,
    skipped && `${skipped.toLocaleString()} already in the portal skipped`,
    failures.length && `${failures.length} failed`,
    temp && 'External organizations without a tax ID got a temporary ID; verify them at the top of the page',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** The rows of a table as parts for the AI: 60 rows each, with the titles on every part */
export function rowChunks(rows: string[][]): Chunk[] {
  const lines = rows.map(r => r.join('\t'))
  const chunks: Chunk[] = []
  for (let i = 0; i < lines.length; i += 60)
    chunks.push({ text: [...(i ? lines.slice(0, 1) : []), ...lines.slice(i, i + 60)].join('\n') })
  return chunks
}

/** The orders of the screen in the shape of the form */
export const exportRowsOf = (orders: Order[]) =>
  orders.map(o => ({
    ...o,
    notes: o.notes || '',
    incoterm: o.incoterm || '',
    currency: o.currency || '',
    ...approvalOf(o),
    ...readyOf(o),
    stakeholder_tax: o.stakeholders?.tax_id || '',
    stakeholder_name: o.stakeholders?.name || '',
    stakeholder_country: o.stakeholders?.country_code || '',
    billing: o.billing,
    lines: o.lines.map(l => ({
      ...l,
      description_ar: l.description_ar || '',
      description_en: l.description_en || '',
      hs_code: l.hs_code || '',
    })),
  }))
