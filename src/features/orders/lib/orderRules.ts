// The rules of the order lists and the order editor: what is shown, totals, and what is missing in a draft. No React.
import { blankV } from '@/features/master-data/companyColumns'
import type { SharedOrder } from '../components/OrderLinks'
import { billingOut, billingProblem, type BillingDraft } from './billing'
import { blankLine, today, type Line, type Order, type Party } from './ordersShared'

/** A row of public.fn_partner_list_v2 (Master Data PARTNERS). */
export interface PartnerRow {
  stakeholder_id?: string | null
  key: string
  active?: boolean | null
  name: string
  tax_id?: string | null
  country?: string | null
  type?: string | null
  verified?: boolean | null
  approval?: Party['approval'] | null
  requested_by?: Party['requested_by']
  requested_at?: Party['requested_at']
}

/** Master Data PARTNERS: one that is not used yet counts as approved and verified. */
export const partyOf = (x: PartnerRow): Party => ({
  id: x.stakeholder_id || '',
  key: x.key,
  active: x.active !== false,
  name: x.name,
  tax_id: x.tax_id || '',
  country_code: x.country || 'EG',
  category: x.type || '',
  verified: x.stakeholder_id ? x.verified !== false : true,
  approval: x.approval || 'approved',
  requested_by: x.requested_by,
  requested_at: x.requested_at,
})
export const partyLabel = (p: Party) => `${p.name}${p.tax_id ? ` · ${p.tax_id}` : ''} · ${p.key}`

const round2 = (n: number) => Math.round(n * 100) / 100
export const totalOf = (o: { lines: Line[] }) =>
  o.lines.reduce((s, l) => s + (l.total_price ?? round2(l.qty * l.unit_price)), 0)
export const draftTotalOf = (d: { lines: Line[] } | null) =>
  d ? d.lines.reduce((s, l) => s + round2((l.qty || 0) * (l.unit_price || 0)), 0) : 0

export interface OrderFilter {
  q: string
  status: '' | Order['status']
  /** 'MANUAL', 'SOURCE', 'NONE' for not marked, '' for all. */
  origin: string
  src: 'all' | 'ours' | 'shared'
}
const holds = (q: string, values: (string | null | undefined)[]) =>
  values.join(' ').toLowerCase().includes(q.trim().toLowerCase())

export const ownOrders = (orders: Order[], f: OrderFilter) =>
  f.src === 'shared'
    ? []
    : orders.filter(
        o =>
          (!f.origin || (f.origin === 'NONE' ? !o.entry_source : o.entry_source === f.origin)) &&
          (!f.status || o.status === f.status) &&
          holds(f.q, [
            o.order_no,
            o.stakeholders?.name,
            o.stakeholders?.tax_id,
            o.billing?.name,
            o.incoterm,
            ...o.lines.map(l => `${l.item_code} ${l.description_en} ${l.description_ar} ${l.hs_code}`),
          ]),
      )
export const theirOrders = (shared: SharedOrder[], f: OrderFilter) =>
  f.src === 'ours'
    ? []
    : shared.filter(
        o =>
          (!f.status || o.status === f.status) &&
          holds(f.q, [
            o.order_no,
            o.company,
            o.company_tax,
            o.incoterm,
            ...o.lines.map(l => `${l.item_code} ${l.description_en}`),
          ]),
      )

/** The order in the editor. */
export interface Draft {
  id?: string
  stakeholder_id: string
  partner_key?: string
  order_no: string
  order_date: string
  incoterm: string
  currency: string
  notes: string
  ready_on: string
  approved_on: string
  approved_by: string
  approval_ref: string
  billing: BillingDraft
  extra?: Record<string, unknown>
  lines: Line[]
}
export interface NewParty {
  name: string
  tax_id: string
  country: string
  category: string
}
export const emptyDraft = (): Draft => ({
  stakeholder_id: '',
  order_no: '',
  order_date: today(),
  incoterm: '',
  currency: '',
  notes: '',
  ready_on: '',
  ...{ approved_on: '', approved_by: '', approval_ref: '' },
  billing: { text: '' },
  lines: [blankLine(1)],
})
/** The approval of an order as the form has it: empty where nothing is known */
export const approvalOf = (o: Partial<Record<'approved_on' | 'approved_by' | 'approval_ref', string | null>>) => ({
  approved_on: o.approved_on || '',
  approved_by: o.approved_by || '',
  approval_ref: o.approval_ref || '',
})
/** Its readiness day, the same way */
export const readyOf = (o: { ready_on?: string | null }) => ({ ready_on: o.ready_on || '' })
export const draftOf = (o: Order): Draft => ({
  id: o.id,
  stakeholder_id: o.stakeholder_id,
  order_no: o.order_no,
  order_date: o.order_date,
  incoterm: o.incoterm || '',
  currency: o.currency || '',
  notes: o.notes || '',
  ...readyOf(o),
  ...approvalOf(o),
  billing: { text: o.billing_party_id ? o.billing?.name || '—' : '', id: o.billing_party_id || undefined },
  extra: o.extra || {},
  lines: o.lines.map(l => ({
    ...l,
    description_ar: l.description_ar || '',
    description_en: l.description_en || '',
    hs_code: l.hs_code || '',
  })),
})
export const nextLine = (lines: Line[]) => blankLine(Math.max(0, ...lines.map(l => l.line_no)) + 1)

type Col = { col_key: string; label: string; is_required?: boolean | null }
const goodLine = (l: Line) =>
  !!l.item_code.trim() &&
  !!(l.description_ar.trim() || l.description_en.trim()) &&
  !!l.uom &&
  l.qty > 0 &&
  l.unit_price >= 0
const emptyCols = (cols: Col[], extra?: Record<string, unknown>) =>
  cols.filter(c => c.is_required && blankV(extra?.[c.col_key])).map(c => c.label)

/** What is missing in a draft, in the order of the form. */
export function draftProblems(d: Draft, newParty: NewParty | null, headCols: Col[], lineCols: Col[]): string[] {
  const when = (wrong: boolean, text: string) => (wrong ? [text] : [])
  return [
    ...when(!d.stakeholder_id && !d.partner_key && !newParty, 'choose an external organization'),
    ...when(
      !!newParty && (!newParty.name.trim() || !newParty.tax_id.trim()),
      'give the new external organization a name and tax ID',
    ),
    ...[billingProblem(d.billing)].filter(Boolean),
    ...when(!d.order_no.trim(), 'order number'),
    ...when(!d.order_date, 'order date'),
    ...d.lines.filter(l => !goodLine(l)).map(l => `line ${l.line_no}`),
    ...when(!d.lines.length, 'at least one goods/service line'),
    ...emptyCols(headCols, d.extra),
    ...d.lines.flatMap(l => emptyCols(lineCols, l.extra).map(label => `line ${l.line_no} ${label}`)),
  ]
}

/** The draft as public.fn_orders_save takes it: with the new organization, the chosen one, or its Master Data key. */
export const payloadOf = (d: Draft, newParty: NewParty | null) => ({
  id: d.id,
  stakeholder_id: newParty ? undefined : d.stakeholder_id || undefined,
  partner_key: newParty || d.stakeholder_id ? undefined : d.partner_key,
  stakeholder: newParty
    ? { name: newParty.name, tax_id: newParty.tax_id, country: newParty.country, category: newParty.category }
    : undefined,
  order_no: d.order_no,
  order_date: d.order_date,
  incoterm: d.incoterm,
  currency: d.currency,
  notes: d.notes,
  ready_on: d.ready_on,
  ...approvalOf(d),
  billing: billingOut(d.billing),
  extra: d.extra || {},
  lines: d.lines,
})
