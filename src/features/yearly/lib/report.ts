// The yearly report to customs as tables: the same ones on the printed paper and in the Excel file, in Arabic or English.
import type { ReportPart } from '@/features/documents/print'
import { labelIn, type Opt } from '@/features/industrial/parts'
import { ALL_REGIMES } from '@/features/obligations/parts'
import { CUSTOMS, openTotal, PAID, sumOf, totalOf, TREATMENTS, type Settlement } from '@/features/settlements/parts'
import { add } from '@/shared/lib/exact'
import { WRITTEN } from './workflow'
import { FLAGS, type Line, type Report, type Year } from './yearly'

export const REPORT_TITLE = 'Annual customs consumption, yield, loss and duty difference settlement report'

/** A word of the app, said in the language of the report */
const word = (from: Opt[], value: string) => ({ say: [labelIn(from, value)] })
const minus = (a: number | null, b: number | null) => (a === null || b === null ? null : add([a, -b], 6))
const share = (part: number | null, all: number | null) =>
  part === null || !all ? null : Math.round((part * 1_000_000) / all) / 10_000
const icd = (l: { declaration_no: string | null; line_no: number | null }) =>
  l.declaration_no ? `${l.declaration_no} / ${l.line_no}` : ''
const who = (l: Line) =>
  [
    [l.product, l.product_name],
    [l.material, l.material_name],
  ].map(x => x.filter(Boolean).join(' · '))

const consumption = (r: Report): ReportPart => ({
  title: 'Consumption against the accepted figures',
  heads: [
    ...['Factory', 'Product', 'Material', 'Stage of production', 'Lot', 'Unit', 'Customs regime', 'Import declaration'],
    ...['Produced', 'Own standard', 'Submitted to the authority', 'Accepted by the authority', 'Really used'],
    ...['Used − accepted', 'Used − own standard', 'Too much', 'Less than accepted', 'Remarks'],
  ],
  rows: r.lines.map(l => [
    ...[l.site_code, ...who(l), l.stage, l.lot_no, l.uom, word(ALL_REGIMES, l.regime), icd(l)],
    ...[
      l.produced,
      l.standard,
      l.submitted,
      l.accepted,
      l.actual,
      minus(l.actual, l.accepted),
      minus(l.actual, l.standard),
    ],
    ...[l.excess, l.favourable, { say: l.flags.map(f => labelIn(FLAGS, f)) }],
  ]),
})
const balance = (r: Report): ReportPart => ({
  title: 'Balance of the material',
  heads: [
    ...[
      'Product',
      'Material',
      'Lot',
      'Unit',
      'Work at the beginning',
      'Issued',
      'Other in',
      'Returned',
      'In the product',
    ],
    ...[
      'Work at the end',
      'Scrap',
      'Waste',
      'Process loss',
      'By-product',
      'Other out',
      'Not explained',
      'Yield %',
      'Loss %',
    ],
  ],
  rows: r.lines.map(l => [
    ...[l.product, l.material, l.lot_no, l.uom, l.opening, l.issued, l.added, l.returned, l.content, l.closing],
    ...[l.scrap, l.waste, l.loss, l.by_product, l.other_out, l.unexplained, share(l.content, l.actual)],
    share(add([l.scrap, l.waste, l.loss], 10), l.actual),
  ]),
})
const duties = (r: Report): ReportPart => ({
  title: 'Duty on what is too much, line by line of the import declarations',
  heads: [
    ...[
      'Import declaration',
      'Registered on',
      'Port of filing (POF)',
      'Port of discharge (POD)',
      'Customs regime',
      'Lot',
    ],
    ...['Material', 'Accepted figures', 'Too much', 'Unit', 'Duty', 'VAT', 'Currency', 'What it means'],
  ],
  rows: r.lines
    .filter(l => l.treatment !== 'INFORMATION' && l.excess !== 0)
    .map(l => [
      ...[icd(l), l.registered_on, l.pof, l.pod, word(ALL_REGIMES, l.regime), l.lot_no, l.material, l.figures],
      ...[l.excess, l.uom, l.duty, l.vat, l.currency, word(TREATMENTS, l.treatment)],
    ]),
})
const lots = (r: Report): ReportPart => ({
  title: 'Lots under a customs regime',
  heads: [
    ...['Import declaration', 'Registered on', 'Port of filing (POF)', 'Port of discharge (POD)', 'Goods', 'Lot'],
    ...[
      'Customs regime',
      'HS code',
      'Country of origin',
      'Unit',
      'Imported',
      'Exported',
      'Released for the local market',
      'Left',
    ],
  ],
  rows: r.lots.map(l => [
    ...[icd(l), l.registered_on, l.pof, l.pod, l.item_code, l.lot_no, word(ALL_REGIMES, l.regime), l.hs_code],
    ...[l.origin, l.uom, l.received, l.exported, l.released, l.balance],
  ]),
})
const money = (s: Settlement) => [
  ...(['DUTY_PRINCIPAL_DUE', 'ADDITIONAL_CUSTOMS_CHARGE', 'VAT_ON_ADDITIONAL_CUSTOMS_CHARGE'] as const).map(
    c => sumOf(s, c)?.amount ?? null,
  ),
  add([sumOf(s, 'OTHER_DUTY_ADJUSTMENT')?.amount, sumOf(s, 'OTHER_VAT_ADJUSTMENT')?.amount]),
]
const settlements = (r: Report): ReportPart => ({
  title: 'Settlements and payments',
  heads: [
    ...['Settlement', 'Import declaration', 'Registered on', 'Charge counts until', 'Duty that is due'],
    ...['Additional monthly charge', 'VAT on the monthly charge', 'Other amounts', 'Total', 'Still open', 'Currency'],
    ...['Assessment', 'At customs', 'Payment'],
  ],
  rows: r.settlements.map(s => [
    ...[s.settlement_no, icd(s), s.registered_on, s.calc.until, ...money(s), totalOf(s), openTotal(s), s.currency],
    ...[s.assessment_no, word(CUSTOMS, s.customs), word(PAID, s.paid)],
  ]),
})
const company = (r: Report, y: Year): ReportPart => ({
  title: 'Organization and year',
  heads: ['Fact', 'Value'],
  rows: [
    [{ say: ['Organization'] }, [r.head.name_en, r.head.name_ar].filter(Boolean).join(' · ')],
    [{ say: ['Tax number'] }, r.head.tax_id],
    [{ say: ['Industrial registration and licences'] }, r.head.licences.map(l => l.licence_no).join(', ')],
    [{ say: ['Fiscal year'] }, `${r.head.code}: ${r.head.starts_on} – ${r.head.ends_on}`],
    [{ say: ['Version of the report'] }, `${r.version} · ${r.day}`],
    [{ say: ['Responsible person'] }, y.person],
  ],
})
const approvals = (r: Report): ReportPart => ({
  title: 'Approvals of the Industrial Control Authority',
  heads: ['Product', 'Number', 'Version', 'Document', 'Day of the document', 'Valid from', 'Valid until'],
  rows: r.approvals.map(a => [
    ...[a.item_code, a.norm_no, a.version, a.document_no, a.document_on, a.valid_from, a.valid_to],
  ]),
})
const reviews = (r: Report, y: Year): ReportPart => ({
  title: 'Reviews and papers',
  heads: ['Step', 'Day', 'Number of the paper', 'Person'],
  rows: [
    ...(y.reports.find(x => x.id === r.id)?.steps ?? [])
      .filter(s => !s.undone_why)
      .map(s => [word(WRITTEN, s.step), s.done_on, s.reference, s.by]),
    ...r.papers.filter(p => !p.removed_why).map(p => [p.file_name, p.added_on, '', p.by]),
  ],
})

/** Every part of the report that has something to say, in the order it is read */
export const reportParts = (r: Report, y: Year): ReportPart[] =>
  [
    ...[company(r, y), approvals(r), consumption(r), balance(r), duties(r), lots(r), settlements(r), reviews(r, y)],
  ].filter(p => p.rows.length)
