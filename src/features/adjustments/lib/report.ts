// The report for Finance: the landed cost before and after a settlement with customs, line by line, on paper and in Excel.
import type { ReportPart } from '@/features/documents/print'
import { labelIn, PAPER_KINDS, type Opt } from '@/features/industrial/parts'
import { ACCOUNTING, ALL_REGIMES } from '@/features/obligations/parts'
import { AMOUNTS } from '@/features/settlements/parts'
import { add } from '@/shared/lib/exact'
import {
  ACTIONS,
  CAUSES,
  CHECKS,
  FX_KINDS,
  PLACES,
  QUANTITIES,
  STATUSES,
  type Adjustment,
  type Lot,
} from './adjustments'
import { beforeAfter, grouped, partsAs, placed, rateText, totals, wholeOf } from './sums'

export const REPORT_TITLE = 'Customs settlement and landed cost before-and-after adjustment report'

const word = (from: Opt[], value: string) => ({ say: [labelIn(from, value)] })
type Cell = ReportPart['rows'][number][number]
const facts = (title: string, rows: [string, Cell][]): ReportPart => ({
  ...{ title, heads: ['Fact', 'Value'] },
  rows: rows.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([name, v]) => [{ say: [name] }, v]),
})
const together = (...said: (string | number | null | undefined)[]) => said.filter(Boolean).join(' · ')
const lotNames = (l: Lot) => [together(l.item_code, l.name), l.lot_no]

const identity = (a: Adjustment) =>
  facts('What it is about', [
    ['Organization', a.organization],
    ['Factory', [...new Set(a.lots.map(l => l.site_code).filter(Boolean))].join(', ')],
    ['Fiscal year', a.year],
    ['Customs regime', word(ALL_REGIMES, a.regime)],
    ['Import declaration', a.declaration_no && `${a.declaration_no} / ${a.line_no}`],
    ['Registered on', a.registered_on],
    ['Port of filing (POF)', a.pof],
    ['Port of discharge (POD)', a.pod],
    ['Shipment', a.shipment],
    ['Purchase order', [...new Set(a.lots.map(l => l.order_ref).filter(Boolean))].join(', ')],
    ['Commercial invoice', a.invoices],
    ['Supplier', [...new Set(a.lots.map(l => l.supplier).filter(Boolean))].join(', ')],
    ['Goods', a.description],
    ['HS code', a.hs_code],
    ['Currency of customs', a.source_currency],
    ['Currency of the books', a.currency],
    ['Rate of exchange of the declaration', a.fx_rate],
    ['Exchange rate for the books', rateText(a)],
    ['Difference from rounding', a.fx_rounding || null],
  ])
const original = (a: Adjustment): ReportPart => ({
  title: 'The cost as it was first',
  heads: [
    ...['Goods', 'Lot', 'Quantity', 'Unit', 'Invoice value', 'Currency of the invoice', 'Rate of exchange'],
    ...['Value of the goods', 'Other costs in the stock', 'Expenses', 'Landed cost', 'Cost of one unit', 'Kept on'],
  ],
  rows: a.lots.map(l => [
    ...[...lotNames(l), l.qty, l.uom, l.original.invoice_value, l.original.invoice_currency, l.original.fx_rate],
    ...[l.original.goods, l.original.stock_charges, l.original.expenses, l.original.total, l.original.per_unit],
    l.original.kept_on,
  ]),
})
const customs = (a: Adjustment) =>
  facts('Values at customs', [
    ['Imported', together(a.imported, a.import_uom)],
    ['Customs value', together(a.customs_value, a.value_currency)],
    ['Duty', a.duty],
    ['VAT', a.vat],
  ])
type Settled = NonNullable<Adjustment['settlement']>
const used = (u: NonNullable<Settled['used']>): [string, Cell][] => [
  ['Document of the Industrial Control Authority', u.norms],
  ['Accepted by the authority', u.accepted],
  ['Really used', u.actual],
  ['Too much', u.excess],
]
const settled = (s: Settled): [string, Cell][] => [
  ['Settlement', s.settlement_no],
  ['Assessment', s.assessment_no],
  ...(s.used ? used(s.used) : []),
  ['Quantity to settle', together(s.qty, s.uom)],
  ['Charge counts from', s.calc.from],
  ['Charge counts until', s.calc.until],
  ['Months that count', s.calc.parts.map(p => p.months).join(' + ')],
  ['Rate for a month %', s.calc.month_pct],
  ['VAT rate on the charge %', s.calc.vat_pct],
]
const settlement = (a: Adjustment) =>
  facts('The settlement', [
    ['Cause', word(CAUSES, a.cause)],
    ['Reason', a.reason],
    ['Number of the paper', a.reference],
    ...(a.settlement ? settled(a.settlement) : []),
  ])
const treatment = (a: Adjustment): ReportPart => ({
  title: 'The amounts and their treatment by Finance',
  heads: [
    'Amount',
    'Asked by customs',
    'Currency of customs',
    'Value',
    'Currency',
    'Treatment',
    'Account',
    'What it stands on',
  ],
  rows: [
    ...a.parts.map(p => [
      ...[word(AMOUNTS, p.code), p.source_amount, a.source_currency, p.amount, a.currency],
      ...[p.accounting ? word(ACCOUNTING, p.accounting) : { say: ['Not decided yet'] }, p.account, p.basis],
    ]),
    [{ say: ['Total'] }, add(a.parts.map(p => p.source_amount)), a.source_currency, wholeOf(a), a.currency, '', '', ''],
  ],
})
const inTheBooks = (a: Adjustment): ReportPart => ({
  title: 'The entry in the books',
  heads: ['What is checked', 'Account', 'Needed', 'In the books', 'Fits'],
  rows: a.checks.map(c => [word(CHECKS, c.what), c.account, c.needed, c.shown, { say: [c.fits ? 'Yes' : 'No'] }]),
})
const fromTheRate = (a: Adjustment): ReportPart => ({
  title: 'Exchange differences, not part of the settlement',
  heads: [
    'Cause',
    'Day',
    'Number of the paper',
    'Asked by customs',
    'Rate in the books',
    'Rate then',
    'Value',
    'Currency',
  ],
  rows: a.fx_differences.map(d => [
    ...[word(FX_KINDS, d.kind), d.happened_on, d.reference, d.source_amount, d.rate_books, d.rate_then, d.amount],
    a.currency,
  ]),
})
const revised = (a: Adjustment): ReportPart => {
  const t = totals(a)
  return {
    title: 'The landed cost before and after',
    heads: [
      ...['Goods', 'Lot', 'Quantity', 'Unit', 'Landed cost first', 'Earlier adjustments', 'Landed cost before'],
      ...['Change', 'Landed cost after', 'Cost of one unit before', 'Cost of one unit after', 'Difference per unit'],
      'Difference %',
    ],
    rows: [
      ...a.lots.map(l => {
        const b = beforeAfter(l)
        return [
          ...[...lotNames(l), l.qty, l.uom, l.original.total, l.earlier, b.before, l.capitalised, b.after],
          ...[b.unitBefore, b.unitAfter, b.unitDifference, b.percent],
        ]
      }),
      [{ say: ['Total'] }, '', '', '', '', '', t.before, t.change, t.after, '', '', '', t.percent],
    ],
  }
}
const distribution = (a: Adjustment): ReportPart => ({
  title: 'Where the change belongs',
  heads: ['Place', 'Value', 'Currency'],
  rows: [
    ...PLACES.map(p => [{ say: [p.label] }, placed(a, p.value), a.currency]),
    [{ say: ['Expense'] }, partsAs(a, 'EXPENSE'), a.currency],
    [{ say: ['Money to get back'] }, partsAs(a, 'RECEIVABLE'), a.currency],
    [{ say: ['Only noted, not booked'] }, partsAs(a, 'MEMO'), a.currency],
    [
      { say: ['Total'] },
      add([
        ...PLACES.map(p => placed(a, p.value)),
        ...(['EXPENSE', 'RECEIVABLE', 'MEMO'] as const).map(h => partsAs(a, h)),
      ]),
      a.currency,
    ],
  ],
})
/** "STILL IN STOCK" on the screen is "Still in stock" on paper */
const sentence = (label: string) => label.charAt(0) + label.slice(1).toLowerCase()
const quantities = (a: Adjustment): ReportPart => ({
  title: 'Where the material is',
  heads: ['Goods', 'Lot', 'Unit', 'Quantity', ...QUANTITIES.map(q => sentence(q.label)), 'Why it is divided by hand'],
  rows: a.lots.map(l => [...lotNames(l), l.uom, l.qty, ...QUANTITIES.map(q => l[q.key]), l.by_hand_why]),
})
const control = (a: Adjustment): ReportPart => ({
  title: 'Steps and evidence',
  heads: ['Step', 'Day', 'Number of the paper', 'Note', 'Person'],
  rows: [
    ...a.events.toReversed().map(e => [word(ACTIONS, e.action), e.happened_on, e.reference, e.note, e.by]),
    ...a.papers.filter(p => !p.removed_why).map(p => [word(PAPER_KINDS, p.kind), p.added_on, p.file_name, '', p.by]),
  ],
})
const people = (a: Adjustment) =>
  facts('Control by Finance', [
    ['Adjustment', `${a.adjustment_no} · v${a.version}`],
    ['Day in the books', a.booked_on],
    ['Prepared by', a.prepared],
    ['Reviewed by', a.reviewer],
    ['Approved by', together(a.approver, a.approved_on)],
    ['Person of Finance', a.finance],
    ['Status', word(STATUSES, a.status)],
    ['Reverses', a.reverses],
  ])

/** One adjustment, from the declaration to the entry in the books */
export const reportParts = (a: Adjustment): ReportPart[] =>
  [
    ...[identity(a), customs(a), original(a), settlement(a), treatment(a), revised(a)],
    ...[distribution(a), quantities(a), inTheBooks(a), fromTheRate(a), people(a), control(a)],
  ].filter(p => p.rows.length)

type Group = { title: string; head: string; by: (a: Adjustment) => string; words?: true }
export const GROUPS: Group[] = [
  { title: 'By import declaration', head: 'Import declaration', by: a => a.declaration_no ?? '' },
  { title: 'By customs regime', head: 'Customs regime', by: a => a.regime, words: true },
  { title: 'By factory', head: 'Factory', by: a => [...new Set(a.lots.map(l => l.site_code ?? ''))].join(', ') },
  { title: 'By fiscal year', head: 'Fiscal year', by: a => a.year ?? '' },
  { title: 'All together', head: 'Organization', by: a => a.organization ?? '' },
]
/** All adjustments that count: every lot, then the sums */
export const summary = (list: Adjustment[]): ReportPart[] => [
  {
    title: 'The landed cost before and after',
    heads: [
      ...['Adjustment', 'Import declaration', 'Goods', 'Lot', 'Landed cost before', 'Change', 'Landed cost after'],
      ...['Difference %', 'Currency', 'Status'],
    ],
    rows: list.flatMap(a =>
      a.lots.map(l => {
        const b = beforeAfter(l)
        return [
          ...[a.adjustment_no, `${a.declaration_no ?? ''} / ${a.line_no}`, ...lotNames(l), b.before, l.capitalised],
          ...[b.after, b.percent, a.currency, word(STATUSES, a.status)],
        ]
      }),
    ),
  },
  ...GROUPS.map(g => ({
    title: g.title,
    heads: [
      ...[g.head, 'Adjustments', 'All amounts', 'Cost of the goods', 'Expense', 'Money to get back'],
      ...['Only noted', 'Currency'],
    ],
    rows: grouped(list, g.by).map(s => [
      ...[
        g.words ? word(ALL_REGIMES, s.name) : s.name,
        s.count,
        s.whole,
        s.cost,
        s.expense,
        s.back,
        s.memo,
        s.currency,
      ],
    ]),
  })),
]
