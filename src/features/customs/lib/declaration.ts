// The rules of a customs declaration while it is being filled in: its type, its lines and the invoice lines
// they link to. Every function returns a new declaration.
import { times } from '@/shared/lib/exact'
import type { Dec, Line, Link, Num, Opt, PickLine } from './customs'
import { follow } from './sources'

export const isExport = (d: Pick<Dec, 'decl_type'> | null) => d?.decl_type === 'ECD'

/** The invoices an import links to are purchases, those of an export are sales */
export const invoiceSide = (d: Dec | null) => (isExport(d) ? 'SALE' : 'PURCHASE')

const regimeOf = (type: string) => (type === 'ECD' ? 'EXPORT' : 'HOME_USE')

const blankLine = (): Line => ({ hs_code: '', preference: 'NONE', invoice_links: [] })

export const newDeclaration = (type: 'ICD' | 'ECD'): Dec => ({
  decl_type: type,
  regime: regimeOf(type),
  currency: 'USD',
  status: 'DRAFT',
  filed_by: 'NAFEZA',
  lines: [blankLine()],
})

/** A stored declaration as the form shows it: no empty values, an older one gets its type from its direction */
export const forForm = (data: Dec): Dec => ({
  ...data,
  filing_confirmed: !!data.filing_confirmed_at,
  original_ids: (data.originals || []).map(o => o.id),
  place_reason: '',
  before: {
    customs_office: data.customs_office,
    loading_place: data.loading_place,
    discharge_place: data.discharge_place,
    status: data.status,
  },
  decl_type: data.decl_type || (data.direction === 'EXPORT' ? 'ECD' : 'ICD'),
  lines: (data.lines || []).map(l => ({
    ...l,
    quantity: l.quantity ?? '',
    customs_value: l.customs_value ?? '',
    invoice_links: l.invoice_links || [],
  })),
})

/** Another type: its usual regime, and no links, because the other type links to the other kind of invoice */
export const withType = (d: Dec, type: string): Dec => ({
  ...d,
  decl_type: type,
  regime: regimeOf(type),
  lines: d.lines.map(l => ({ ...l, invoice_links: [], sources: undefined })),
})

const onLine = (d: Dec, i: number, change: (l: Line) => Line): Dec => ({
  ...d,
  lines: d.lines.map((l, j) => (j === i ? change(l) : l)),
})

export const withLine = (d: Dec, i: number, part: Partial<Line>) => onLine(d, i, l => follow({ ...l, ...part }))
export const addLine = (d: Dec): Dec => ({ ...d, lines: [...d.lines, blankLine()] })
export const removeLine = (d: Dec, i: number): Dec => ({ ...d, lines: d.lines.filter((_, j) => j !== i) })

/** What of an invoice line is not declared yet */
const undeclared = (v: PickLine) => Math.max(0, (Number(v.quantity) || 0) - (Number(v.declared_qty) || 0))

/** Nothing of this invoice line is left to declare: a person decides whether it is declared once more */
const allDeclared = (v: PickLine) => Number(v.quantity) > 0 && undeclared(v) === 0

/** The quantity and value that a declaration proposes: what is not declared yet, or all of a line that is declared once more */
const proposed = (v: PickLine): { quantity: Num | undefined; value: Num | undefined } => {
  const left = undeclared(v)
  if (!left || left === Number(v.quantity)) return { quantity: v.quantity, value: v.line_value }
  return { quantity: left, value: times(v.line_value, left / Number(v.quantity)) }
}

const linkTo = (v: PickLine): Link => ({
  invoice_line_id: v.id,
  ...proposed(v),
  invoice_no: v.invoice_no,
  line_no: v.line_no,
  description: v.description,
})

const fromInvoiceLine = (v: PickLine): Line => ({
  hs_code: v.hs_code || '',
  item_code: v.item_code || '',
  description: v.description || '',
  origin_country: v.origin_country || '',
  quantity: proposed(v).quantity ?? '',
  uom: v.uom || '',
  customs_value: proposed(v).value ?? '',
  preference: 'NONE',
  invoice_links: [linkTo(v)],
})

const filled = (v: Num | undefined) => v != null && v !== ''

/** Somebody typed something in this line */
const isUsed = (l: Line) =>
  !!(l.hs_code || l.description || l.origin_country || l.uom || (l.invoice_links || []).length) ||
  filled(l.quantity) ||
  filled(l.customs_value)

/** The lines of an invoice behind the lines that are in use; empty lines go */
export const addInvoiceLines = (d: Dec, rows: PickLine[]): Dec => ({
  ...d,
  lines: [...d.lines.filter(isUsed), ...rows.map(fromInvoiceLine)],
})

/** The lines to add: asks once about those that are fully declared; without a yes they stay out */
export const agreed = (rows: PickLine[], ask: (question: string) => boolean): PickLine[] => {
  const again = rows.filter(allDeclared)
  if (!again.length) return rows
  const names = again.map(v => `${v.invoice_no} / ${v.line_no} · ${v.description || v.item_code || ''}`)
  const yes = ask(['Already fully declared. Add it again?', ...names].join('\n'))
  return yes ? rows : rows.filter(v => !allDeclared(v))
}

/** Links one invoice line, with what is not declared yet, and fills the empty fields of the line from it */
export const linkLine = (d: Dec, i: number, v: PickLine) =>
  onLine(d, i, l => {
    const links = l.invoice_links || []
    if (links.some(k => k.invoice_line_id === v.id)) return l
    return {
      ...l,
      hs_code: l.hs_code || v.hs_code || '',
      description: l.description || v.description,
      origin_country: l.origin_country || v.origin_country,
      uom: l.uom || v.uom,
      invoice_links: [...links, linkTo(v)],
    }
  })

export const withLink = (d: Dec, i: number, x: number, part: Partial<Link>) =>
  onLine(d, i, l => ({ ...l, invoice_links: (l.invoice_links || []).map((k, y) => (y === x ? { ...k, ...part } : k)) }))

export const unlink = (d: Dec, i: number, x: number) =>
  onLine(d, i, l => ({ ...l, invoice_links: (l.invoice_links || []).filter((_, y) => y !== x) }))

/** The invoice lines that this line can still link to */
export const linkable = (l: Line, pick: PickLine[]) =>
  pick.filter(v => !(l.invoice_links || []).some(k => k.invoice_line_id === v.id))

/** What a tax comes to in the currency of customs */
export const taxOf = (l: Line, type: string) => (l.taxes || []).find(t => t.tax_type === type)?.due

/**
 * What the form shows after a save. A closed form stays closed. What somebody typed while the save was running
 * stays too; the form then only learns the id, so that the next save changes the same record.
 */
export function afterSave<T extends { id?: string }>(now: T | null, sent: T, saved: T): T | null {
  if (!now) return null
  return now === sent ? saved : { ...now, id: saved.id }
}

export const hsOptions = (rows: { code: string; description: string | null }[]): Opt[] =>
  rows.map(h => ({ value: h.code, label: `${h.code} · ${h.description || ''}` }))

/** Enough typed to look for an HS code: two digits, or three letters of its description */
export const hsWorthAsking = (q: string) => q.replace(/\D/g, '').length >= 2 || q.length >= 3
