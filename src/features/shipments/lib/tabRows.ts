/**
 * What the tabs of a shipment show that only reads (public.fn_shipment_tab): each answer of the database becomes tables whose cells
 * are ready to show. It runs on the server, so the words of the customs pages do not make this page heavier.
 */
import { GUARANTEE_KINDS, STATUSES } from '@/features/claims/parts'
import { CHECK_KINDS, CHECK_STATES, eventName, FILED, ROUTES, stateName, STEPS } from '@/features/clearance/parts'
import { CHARGES } from '@/features/obligations/words'
import { TAXES, TREATMENTS } from '@/features/customs/names'
import { STANDARD_VALUES } from '@/features/my-map/statuses'
import { regimeWords } from '@/shared/lib/regimes'
import {
  ABOUT,
  ADDED,
  ANSWERS,
  DISPUTED,
  INSPECTED,
  METHODS,
  PACKAGES,
  type Records,
  RESULTS,
  TAKEN_OFF,
} from './records'

type Text = string | null
type Tone = 'good' | 'open' | 'bad'
/** `v` is a value that is never translated, `w` a word of the app, `t` what a person typed */
export type TabCell = { v?: Text; w?: Text; t?: Text; tone?: Tone; href?: string; num?: true; at?: string }
/** `form` is the line as its window shows it; without an id the line is not kept yet */
type TabRow = { key: string; cells: TabCell[]; form?: Record<string, string> }
export type TabTable = {
  list: string
  title: string
  heads: string[]
  rows: TabRow[]
  empty: string
  /** Where this is changed, when it is not here */
  link?: { href: string; label: string }
  /** What can be written here, for somebody who may */
  records?: Records
}
type Row = Record<string, unknown> & { id: string | number }
type Answer = { rows: Row[] } & Record<string, unknown>

const text = (x: unknown): Text => (x === null || x === undefined || x === '' ? null : String(x))
const v = (x: unknown): TabCell => ({ v: text(x) })
const w = (x: Text | undefined): TabCell => ({ w: x ?? null })
const t = (x: unknown): TabCell => ({ t: text(x) })
const joined = (...x: unknown[]) => x.filter(Boolean).join(' · ') || null
const amount = (x: unknown, currency?: unknown): TabCell => ({
  v: typeof x === 'number' ? money(x, currency) : null,
  num: true,
})
const money = (x: number, currency: unknown) =>
  [x.toLocaleString('en-US', { maximumFractionDigits: 3 }), currency].filter(Boolean).join(' ')
const label = (list: { value: string; label: string }[], code: unknown) =>
  list.find(o => o.value === code)?.label ?? text(code)
const listOf = (x: unknown): Row[] => (Array.isArray(x) ? (x as Row[]) : [])
const codes = (x: unknown) => v(Array.isArray(x) ? x.join(', ') : null)
const table = (
  list: string,
  title: string,
  heads: string[],
  empty: string,
  rows: unknown,
  cells: (r: Row) => TabCell[],
): TabTable => ({
  ...{ list: `shipment-${list}`, title, heads, empty },
  rows: listOf(rows).map((r, i) => ({ key: String(r.id ?? i), cells: cells(r) })),
})

/** A list that is kept on this tab: its lines open in a window for somebody who may change them */
const kept = (made: TabTable, a: Answer, rows: unknown, records: Records, keys: string[]): TabTable =>
  a.may
    ? {
        ...made,
        records,
        rows: made.rows.map((r, i) => ({
          ...r,
          form: Object.fromEntries(keys.map(key => [key, text(listOf(rows)[i][key]) ?? ''])),
        })),
      }
    : made
const options = (rows: unknown, name: (r: Row) => Text) =>
  listOf(rows).map(r => ({ value: String(r.id), label: name(r) ?? '—' }))
const goodsName = (r: Row) => v(r.name === r.item ? r.item : joined(r.item, r.name))
const said = (words: Record<string, string>, code: unknown, tones: Record<string, Tone> = {}): TabCell => ({
  w: words[String(code)] ?? text(code),
  tone: tones[String(code)],
})

/** How far an authority is: refused, still open, or done */
const FLOW_TONES: Record<number, Tone> = { 1: 'bad', 3: 'open', 4: 'good' }
/** Confirmed, sent back or not checked yet, as the customs file says */
const checked = (r: Row): TabCell => {
  const state = CHECK_STATES[r.state as keyof typeof CHECK_STATES]
  return state ? { w: state.word, tone: state.tone } : w('Not checked yet')
}
const who = (r: Row) => v(joined(r.by, r.on))

const containers = (a: Answer) => [
  table(
    'containers',
    'CONTAINERS',
    ['CONTAINER', 'SIZE', 'SEAL NO', 'GROSS KG', 'ARRIVED', 'DEPARTED', 'RETURNED', 'WAITS AT', 'WHY IT CANNOT LEAVE'],
    'No container is entered for this shipment yet.',
    a.rows,
    r => [
      v(r.no),
      v(r.size ?? r.kind),
      v(r.seal),
      amount(r.gross),
      ...[v(r.arrived), v(r.left), v(r.returned)],
      v(joined(r.waits, r.until)),
      w(text(r.why) && (WAITS[String(r.why)] ?? text(r.why))),
    ],
  ),
]
const WAITS: Record<string, string> = {
  NOT_RELEASED: 'Customs has not released its declaration',
  NOT_DECLARED: 'No declaration names it',
}

const history = (a: Answer) => [
  table('history', 'ACTIVITY HISTORY', ['WHEN', 'WHAT', 'DETAILS', 'BY'], 'Nothing has happened yet.', a.rows, r => [
    r.at ? { at: String(r.at) } : v(r.day),
    happened(r),
    t(r.detail),
    v(r.by),
  ]),
]
const happened = (r: Row): TabCell => {
  const what = String(r.what ?? '')
  if (r.of === 'CUSTOMS') return w(eventName(what))
  if (r.of === 'CHECK') return w(CHECK_KINDS[what as keyof typeof CHECK_KINDS])
  if (r.of === 'DATE') return t(what)
  return w(r.of === 'CREATED' ? 'Shipment created' : 'Step done')
}

const WHO: Record<string, string> = {
  ...{ LOGISTICS: 'Logistics', CUSTOMS: 'Customs', BROKER: 'Customs broker' },
  ...{ FINANCE: 'Finance', FACTORY: 'Factory', WAREHOUSE: 'Warehouse' },
}
/** Who sends the invoice of a purchase order, or gets the one of a sales order (docs/adr/0122) */
const bills = (a: Answer) =>
  table(
    'bills',
    'WHO IS ON THE INVOICE',
    ['ORDER', 'BILLING', 'ORGANIZATION', 'COUNTRY', 'NOTE'],
    'This shipment has no order yet.',
    a.bills,
    r => [
      ...[v(r.order), w(r.kind === 'SO' ? 'Bill to' : 'Billed by'), v(r.name), v(r.country)],
      w(r.other ? (r.kind === 'SO' ? 'Not the consignee' : 'Not the shipper') : null),
    ],
  )
const sources = (a: Answer) => [
  bills(a),
  {
    ...table(
      'sources',
      'SUPPLIER AND MANUFACTURER',
      ['GOODS', 'ORDER', 'SUPPLIER', 'MANUFACTURER', 'PART NO', 'COUNTRY OF ORIGIN', 'IMPORT PURPOSE'],
      'The goods of this shipment are not chosen yet.',
      a.rows,
      r => [goodsName(r), v(r.order), v(r.supplier), v(r.maker), v(r.maker_no), v(r.origin), w(text(r.purpose))],
    ),
    link: { href: '/admin/goods&services', label: 'GOODS & SERVICES' },
  },
]
const packing = (a: Answer) => [
  kept(
    table(
      'packing-rows',
      'CONTENT OF EACH PACKAGE',
      [
        ...['PACKING LIST NO', 'PACKAGE NUMBERS', 'NUMBER OF PACKAGES', 'KIND OF PACKAGE', 'GOODS', 'QUANTITY'],
        ...['NET KG', 'GROSS KG', 'CONTAINER', 'NOTE'],
      ],
      'No package is entered yet.',
      a.packs,
      r => [
        ...[v(r.packing_list_no), v(r.package_no), amount(r.packages), said(PACKAGES, r.package_kind), v(r.item)],
        ...[amount(r.quantity, r.uom), amount(r.net_kg), amount(r.gross_kg), v(r.container_no), t(r.note)],
      ],
    ),
    a,
    a.packs,
    {
      ...{ kind: 'PACKING', add: '+ ADD PACKAGES' },
      choices: {
        goods: options(a.goods, r => joined(r.item, joined(amount(r.quantity).v, r.uom))),
        containers: (Array.isArray(a.containers) ? a.containers : []).map(no => ({ value: no, label: no })),
      },
    },
    [
      ...['id', 'packing_list_no', 'package_no', 'packages', 'package_kind', 'line', 'quantity', 'net_kg', 'gross_kg'],
      ...['container_no', 'note'],
    ],
  ),
  table(
    'packed',
    'PACKED AND STILL TO PACK',
    ['GOODS', 'ON THE SHIPMENT', 'IN THE PACKING LIST', 'STILL TO PACK'],
    'The goods of this shipment are not chosen yet.',
    a.goods,
    r => [
      ...[v(r.item), amount(r.quantity, r.uom), amount(r.packed, r.uom)],
      amount(Number(r.quantity) - Number(r.packed), r.uom),
    ],
  ),
]
const REGISTERS: Record<string, string> = {
  ...{ REGIME: 'Operating regime', CAPACITY: 'Trade capacity of this shipment', BROKER: 'Customs broker' },
  MANDATE: 'Mandate of the customs broker',
  ...{ IMPORTERS: 'Importers register', EXPORTERS: 'Exporters register' },
  ...{ ZONE: 'Licence of the zone', IDA: 'Industrial licence' },
}
const VALID: Record<string, TabCell> = {
  VALID: { w: 'Valid', tone: 'good' },
  EXPIRED: { w: 'Expired', tone: 'bad' },
  MISSING: { w: 'Missing', tone: 'open' },
}
const company = (a: Answer) => ({
  ...table(
    'company',
    'THE COMPANY AND ITS LICENCES',
    ['WHAT', 'ANSWER', 'VALID UNTIL', 'STATUS'],
    'The company profile is not filled in yet.',
    a.company,
    r => [w(REGISTERS[String(r.kind)]), v(r.what), v(r.until), VALID[String(r.state)]],
  ),
  link: { href: '/customs/files?tab=PROFILE', label: 'CUSTOMS PROFILE' },
})
const DONE: Record<string, TabCell> = {
  OPEN: { w: 'Open', tone: 'open' },
  DONE: { w: 'Done', tone: 'good' },
  NOT_NEEDED: { w: 'Not needed' },
}
const readiness = (a: Answer) => [
  table(
    'customs-files',
    'CUSTOMS FILE',
    ['PART', 'ROUTE', 'STATE', 'TO BE DONE BY'],
    'The customs file is not open yet.',
    a.files,
    r => [
      { v: joined(a.no, r.part), href: `/customs/files?file=${r.id}` },
      w(ROUTES[String(r.route)] ?? 'Not chosen yet'),
      w(stateName(r.state as Parameters<typeof stateName>[0])),
      v(r.due),
    ],
  ),
  table(
    'customs-papers',
    'PAPERS AND STEPS OF THE CUSTOMS FILE',
    ['PART', 'WHAT', 'WHO', 'STATUS', 'REFERENCE', 'VALID UNTIL'],
    'The papers appear when the route of the customs file is chosen.',
    a.rows,
    r => [
      v(r.part),
      w(STEPS[String(r.step)] ?? text(r.step)),
      w(WHO[String(r.who)] ?? text(r.who)),
      DONE[String(r.status)] ?? v(r.status),
      ...[v(r.reference), v(r.until)],
    ],
  ),
]
const ready = (a: Answer) => [...readiness(a), company(a)]
const numbers = (a: Answer) => {
  const exempt = a.exempt as { why: Text; paper: Text } | null
  return [
    table(
      'numbers',
      'ACID / UCR',
      ['NUMBER', 'KIND', 'VALID UNTIL', 'CHECKED BY CUSTOMS', 'REASON', 'BY'],
      exempt ? 'This shipment needs no ACID.' : 'No ACID or UCRD is entered yet.',
      a.rows,
      r => [v(r.no), v(r.kind), v(r.until), checked(r), t(r.why), who(r)],
    ),
  ]
}
const hs = (a: Answer) => [
  table(
    'hs-codes',
    'HS CLASSIFICATION',
    ['GOODS', 'PRODUCT', 'ORDER', 'INVOICE', 'DECLARATION', 'COUNTRY OF ORIGIN', 'RESULT', 'CHECKED BY CUSTOMS', 'BY'],
    'The goods of this shipment are not chosen yet.',
    a.rows,
    r => [
      goodsName(r),
      ...[codes(r.product), codes(r.order), codes(r.invoice), codes(r.declared)],
      v(r.origin),
      r.differs ? { w: 'The HS codes differ', tone: 'bad' as const } : w('The HS codes agree'),
      checked(r),
      who(r),
    ],
  ),
]
const declarations = (a: Answer) => [
  table(
    'declarations',
    'CUSTOMS DECLARATIONS',
    ['DECLARATION NO', 'TYPE', 'REGIME', 'STATUS', 'CONTAINERS', 'CUSTOMS VALUE', 'FILED'],
    'No declaration yet',
    a.declarations,
    r => [
      { ...(r.no ? v(r.no) : w('DECLARATION WITHOUT A NUMBER')), href: `/customs?declaration=${r.id}` },
      ...[v(r.type), w(regimeWords(text(r.regime))), w(text(r.status)), codes(r.containers)],
      amount(r.value, r.currency),
      w(FILED[String(r.filed_by)]),
    ],
  ),
  table(
    'goods-left',
    'GOODS WITHOUT A DECLARATION',
    ['GOODS', 'QUANTITY', 'PROPOSED REGIME'],
    'Every line has a declaration.',
    a.goods,
    r => [goodsName(r), amount(r.quantity, r.uom), w(regimeWords(text(r.regime)))],
  ),
]
const CORRECTED: Record<string, string> = { CANCEL: 'Cancel the declaration', CHANGE: 'Change the declaration' }
const sum = (r: Row, parts: [string, string][]) => parts.reduce((n, [key]) => n + Number(r[key] ?? 0), 0)
/** Whether the value that was built is the one on the declaration */
const agrees = (r: Row): TabCell =>
  Math.abs(Number(r.total) - Number(r.declared)) < 0.01 ? { w: 'Agrees', tone: 'good' } : { w: 'Differs', tone: 'bad' }
const declared = (a: Answer) => [
  ...declarations(a),
  table(
    'declared-lines',
    'LINES OF THE DECLARATIONS',
    ['DECLARATION / LINE', 'GOODS', 'HS CODE', 'COUNTRY OF ORIGIN', 'QUANTITY', 'VALUE', 'IMPORT PURPOSE', 'TREATMENT'],
    'No declaration yet',
    a.rows,
    r => [
      { ...v(r.no), href: `/customs?declaration=${r.declaration}` },
      ...[goodsName(r), v(r.hs), v(r.origin), amount(r.quantity, r.uom), amount(r.value, r.currency)],
      ...[w(text(r.purpose)), w(label(TREATMENTS, r.treatment))],
    ],
  ),
  kept(
    table(
      'valuations',
      'HOW THE CUSTOMS VALUE IS BUILT',
      [
        ...['DECLARATION NO', 'METHOD', 'PRICE OF THE GOODS', 'ADDED', 'TAKEN OFF', 'CUSTOMS VALUE', 'DECLARED'],
        ...['RESULT', 'PAPER', 'NOTE'],
      ],
      'No valuation is entered yet.',
      a.values,
      r => [
        ...[r.no ? v(r.no) : w('DECLARATION WITHOUT A NUMBER'), said(METHODS, r.method), amount(r.price, r.currency)],
        ...[amount(sum(r, ADDED)), amount(sum(r, TAKEN_OFF)), amount(r.total, r.currency)],
        amount(r.declared, r.currency),
        agrees(r),
        ...[v(r.document_ref), t(joined(r.method_why, r.note))],
      ],
    ),
    a,
    a.values,
    {
      ...{ kind: 'VALUATION', add: '+ ADD A VALUATION' },
      choices: { declarations: options(a.declarations, r => joined(r.no ?? r.type, r.currency)) },
    },
    [
      ...['id', 'declaration', 'method', 'method_why', 'price', 'document_ref', 'note'],
      ...[...ADDED, ...TAKEN_OFF].map(([key]) => key),
    ],
  ),
  table(
    'line-values',
    'CUSTOMS VALUE OF EACH LINE',
    ['DECLARATION / LINE', 'GOODS', 'METHOD', 'CUSTOMS VALUE', 'DECLARED', 'RESULT', 'NOTE'],
    'No line has a valuation of its own.',
    a.line_values,
    r => [
      { ...v(joined(r.no, r.line_no)), href: `/customs/finance?declaration=${r.declaration}` },
      ...[v(r.item), said(METHODS, r.method), amount(r.total, r.currency), amount(r.declared, r.currency)],
      ...[agrees(r), t(joined(r.method_why, r.note))],
    ],
  ),
  table(
    'corrections',
    'CORRECTIONS ASKED FROM CUSTOMS',
    ['DECLARATION NO', 'WHAT', 'PAPER', 'DATE', 'REASON', 'ANSWER'],
    'No correction was asked for.',
    a.corrections,
    r => [
      ...[v(r.no), said(CORRECTED, r.kind), v(r.paper), v(r.on), t(r.reason)],
      r.accepted === null ? w('No answer yet') : w(r.accepted ? 'Accepted' : 'Refused'),
    ],
  ),
]
const PERMIT: Record<string, TabCell> = {
  VALID: { w: 'Valid', tone: 'good' },
  EXPIRED: { w: 'Expired', tone: 'bad' },
  ENDED: { w: 'Ended', tone: 'bad' },
}
const approvals = (a: Answer) => [
  table(
    'approvals',
    'REGULATORY APPROVALS',
    ['AUTHORITY', 'PERMIT NO', 'GOODS', 'QUANTITY', 'VALID UNTIL', 'STATUS'],
    'No permit or approval covers goods of this shipment.',
    a.rows,
    r => [
      v(joined(r.authority, r.authority_name)),
      ...[v(r.no), v(r.item), amount(r.quantity, r.uom), v(r.until)],
      PERMIT[String(r.state)],
    ],
  ),
  ...(listOf(a.registers).length
    ? [
        table('registers', 'REGISTRATIONS THAT ARE MISSING', ['AUTHORITY', 'VALID UNTIL'], '—', a.registers, r => [
          v(r.code),
          r.until ? v(r.until) : w('Missing'),
        ]),
      ]
    : []),
]
const flows = (a: Answer) =>
  listOf(a.flows).length
    ? [
        {
          ...table('authority-flows-here', 'GOEIC AND NTRA', ['AUTHORITY', 'STATUS'], '', a.flows, r => [
            v(r.authority),
            r.name
              ? t(r.name)
              : { w: STANDARD_VALUES[String(r.status)]?.label ?? text(r.status), tone: FLOW_TONES[Number(r.n)] },
          ]),
          link: { href: '/customs/authorities', label: 'OPEN THE FLOWS' },
        },
      ]
    : []
const asked = (a: Answer) => [
  ...flows(a),
  kept(
    table(
      'asked-authorities',
      'ANSWER OF EACH AUTHORITY',
      ['AUTHORITY', 'STATUS', 'NUMBER', 'ASKED ON', 'ANSWERED ON', 'LAST DAY', 'NOTE'],
      'No authority is asked for this shipment.',
      a.asked,
      r => [
        v(joined(r.authority, r.name)),
        r.late
          ? { w: 'Expired', tone: 'bad' }
          : said(ANSWERS, r.status, { ASKED: 'open', GRANTED: 'good', REFUSED: 'bad' }),
        ...[v(r.number), v(r.asked_on), v(r.answered_on), v(r.valid_until), t(r.note)],
      ],
    ),
    a,
    a.asked,
    { kind: 'APPROVAL', add: '+ ADD AN AUTHORITY', choices: { authorities: a.authorities as [] } },
    ['id', 'authority', 'authority_name', 'status', 'number', 'asked_on', 'answered_on', 'valid_until', 'note'],
  ),
  ...approvals(a),
]
const assessment = (a: Answer) => [
  table(
    'assessment',
    'DUTY AND TAXES',
    ['DECLARATION NO', 'CHANNEL', 'TAX', 'ESTIMATE', 'BROKER', 'CUSTOMS', 'PAID', 'PAYMENT REFERENCE'],
    'No duty or tax is entered yet.',
    a.rows,
    r => [
      {
        ...(r.no ? v(r.no) : w('DECLARATION WITHOUT A NUMBER')),
        href: `/customs/finance?declaration=${r.declaration}`,
      },
      ...[w(text(r.channel)), said(TAXES, r.tax)],
      ...[r.estimated, r.broker, r.amount, r.paid].map(x => amount(x, r.currency)),
      v(r.receipt),
    ],
  ),
  table(
    'customs-events',
    'INSPECTIONS AND HOLDS',
    ['DATE', 'WHAT', 'REFERENCE', 'NOTE'],
    'Customs has not acted on this shipment yet.',
    a.events,
    r => [v(r.on), w(eventName(String(r.kind))), v(r.reference), t(r.note)],
  ),
]
const assessed = (a: Answer) => [
  ...assessment(a),
  kept(
    table(
      'inspections',
      'INSPECTIONS AND SAMPLES',
      [
        'DATE',
        'WHAT',
        'AUTHORITY',
        'PLACE',
        'SAMPLES',
        'LABORATORY',
        'RESULT',
        'DAY OF THE RESULT',
        'REFERENCE',
        'NOTE',
      ],
      'No inspection and no sample is entered yet.',
      a.inspections,
      r => [
        ...[v(r.happened_on), said(INSPECTED, r.what), v(r.authority), v(r.place), amount(r.samples)],
        v(r.laboratory),
        said(RESULTS, r.result, { OPEN: 'open', PASSED: 'good', CONDITIONS: 'open', FAILED: 'bad' }),
        ...[v(r.answered_on), v(r.reference), t(r.note)],
      ],
    ),
    a,
    a.inspections,
    { kind: 'INSPECTION', add: '+ ADD AN INSPECTION', choices: { authorities: a.authorities as [] } },
    [
      ...['id', 'what', 'authority', 'happened_on', 'place', 'samples', 'laboratory', 'result', 'answered_on'],
      ...['reference', 'note'],
    ],
  ),
  values(a),
]
/** The value customs accepted stands beside the declared one, line by line */
function values(a: Answer) {
  const made = table(
    'accepted-values',
    'DECLARED VALUE AND ACCEPTED VALUE',
    ['DECLARATION / LINE', 'GOODS', 'DECLARED', 'ACCEPTED', 'DIFFERENCE', 'ACCEPTED ON', 'REFERENCE', 'NOTE'],
    'No declaration yet',
    a.lines,
    r => [
      ...[v(r.no), goodsName(r), amount(r.value, r.currency), amount(r.accepted, r.currency)],
      amount(r.accepted === null ? null : Number(r.accepted) - Number(r.value), r.currency),
      ...[v(r.accepted_on), v(r.reference), t(r.note)],
    ],
  )
  const lines = listOf(a.lines).map(r => ({ ...r, id: r.accepted_id, line: r.id, value: r.accepted }))
  const keys = ['id', 'line', 'value', 'accepted_on', 'reference', 'note']
  return kept(made, a, lines, { kind: 'ACCEPTED', choices: {} }, keys)
}
const STOPS: Record<string, string> = {
  HOLD: 'Held by customs or an authority',
  BACK: 'Sent back by Customs',
  MOVED: 'Goods left without a permit to leave',
  FAILED: 'Inspection failed',
  REFUSED: 'Refused by an authority',
}
const owed = (a: Answer) => [
  ...obligations(a),
  table(
    'customs-control',
    'GOODS UNDER CUSTOMS CONTROL',
    ['GOODS', 'LOT', 'REGIME', 'QUANTITY', 'LAST DAY'],
    'No goods of this shipment are under customs control.',
    a.control,
    r => [
      ...[v(r.item), v(r.lot), w(regimeWords(text(r.regime))), amount(r.quantity)],
      { ...v(r.until), tone: r.late ? 'bad' : undefined },
    ],
  ),
  table(
    'entitlements',
    'DRAWBACK ENTITLEMENTS',
    ['DECLARATION / LINE', 'GOODS', 'OPENED ON', 'STATUS'],
    'No drawback can be asked for this shipment.',
    a.entitled,
    r => [v(r.no), v(r.item), v(r.on), r.closed ? t(r.closed) : w('Open')],
  ),
  table(
    'stops',
    'EXCEPTIONS',
    ['DATE', 'WHAT', 'NUMBER', 'NOTE'],
    'Nothing is held, sent back or refused.',
    a.stops,
    r => [v(r.on), { ...said(STOPS, r.kind), tone: 'bad' }, v(r.what), t(r.note)],
  ),
  kept(
    table(
      'disputes',
      'DISPUTES WITH CUSTOMS',
      [
        'OPENED ON',
        'ABOUT',
        'DISPUTE',
        'DECLARATION / LINE',
        'AMOUNT',
        'REFERENCE',
        'STATUS',
        'ENDED ON',
        'HOW IT ENDED',
      ],
      'No dispute with customs.',
      a.disputes,
      r => [
        ...[v(r.opened_on), said(ABOUT, r.about), t(r.subject), v(r.no), amount(r.amount, r.currency), v(r.reference)],
        said(DISPUTED, r.status, { OPEN: 'open', WON: 'good', LOST: 'bad' }),
        ...[v(r.closed_on), t(r.outcome)],
      ],
    ),
    a,
    a.disputes,
    {
      ...{ kind: 'DISPUTE', add: '+ OPEN A DISPUTE' },
      choices: { lines: options(a.lines, r => joined(r.no, r.item)) },
    },
    [
      ...['id', 'about', 'subject', 'line', 'amount', 'currency', 'opened_on', 'reference', 'status', 'closed_on'],
      'outcome',
    ],
  ),
]
const obligations = (a: Answer) => [
  table(
    'obligations',
    'CUSTOMS OBLIGATIONS',
    ['DECLARATION / LINE', 'TAX', 'ASSESSED', 'PAID', 'SUSPENDED', 'DEFERRED', 'STILL PAYABLE', 'CURRENCY'],
    'Nothing is owed on this shipment.',
    a.rows,
    r => [
      v(r.no),
      w(label(CHARGES, r.component)),
      ...[r.assessed, r.paid, r.suspended, r.deferred, r.payable].map(x => amount(x)),
      v(r.currency),
    ],
  ),
  table(
    'guarantees',
    'GUARANTEES',
    ['GUARANTEE NO', 'KIND', 'USED', 'VALID UNTIL'],
    'No guarantee covers this shipment.',
    a.securities,
    r => [v(r.no), w(label(GUARANTEE_KINDS, r.kind)), amount(r.used, r.currency), v(r.until)],
  ),
  table('claims', 'CLAIMS', ['CLAIM NO', 'MODULE', 'STATUS'], 'No claim names this shipment.', a.claims, r => [
    ...[v(r.no), v(r.module)],
    w(label(STATUSES, r.status)),
  ]),
]
const STAGE: Record<string, string> = {
  ...{ BUDGET: 'Budget', QUOTE: 'Quote', ESTIMATE: 'Estimate' },
  ...{ COMMITTED: 'Committed', ACCRUED: 'Accrued', ACTUAL: 'Actual' },
}
const CLAIMED: Record<string, string> = {
  ...{ SENT: 'Waits for a decision', ACCEPTED: 'Accepted', REFUSED: 'Refused', DISPUTED: 'Refused' },
}
const expenses = (a: Answer) => [
  table(
    'expenses',
    'EXPENSES',
    ['DATE', 'KIND OF COST', 'STAGE', 'AMOUNT', 'INVOICE', 'CONSIGNMENT'],
    'No cost is entered for this shipment yet.',
    a.rows,
    r => [
      ...[v(r.on), t(r.name ?? r.code), w(STAGE[String(r.stage)] ?? text(r.stage)), amount(r.amount, r.currency)],
      ...[v(r.paper), v(r.consignment)],
    ],
  ),
  table(
    'provider-claims',
    'CLAIM REQUESTS OF SERVICE PROVIDERS',
    ['DATE', 'CLAIM REQUEST', 'WHAT', 'AMOUNT', 'PAPER', 'SERVICE PROVIDER', 'STATUS'],
    'No service provider claims money back for this shipment.',
    a.noted,
    r => [
      ...[v(r.on), v(r.no), t(r.what), amount(r.amount, r.currency), v(r.paper), v(joined(r.by, r.supplier))],
      w(CLAIMED[String(r.state)] ?? text(r.state)),
    ],
  ),
]
const invoiced = (a: Answer) => [
  ...expenses(a),
  table(
    'provider-invoices',
    'ACCEPTED INVOICES OF SERVICE PROVIDERS',
    ['DATE', 'INVOICE', 'SERVICE PROVIDER', 'WHAT', 'AMOUNT'],
    'No invoice of a service provider is accepted for this shipment.',
    a.invoiced,
    r => [v(r.on), v(r.no), v(r.by), t(r.what), amount(r.amount, r.currency)],
  ),
]
const landed = (a: Answer) => [
  table(
    'landed-cost',
    'LANDED COST',
    ['CONSIGNMENT', 'GOODS', 'LOT', 'KIND OF COST', 'STAGE', 'AMOUNT'],
    'The landed cost of this shipment is not worked out yet.',
    a.rows,
    r => [
      ...[v(r.consignment), v(r.item), v(r.lot), v(r.code), w(STAGE[String(r.stage)] ?? text(r.stage))],
      amount(r.amount, a.currency),
    ],
  ),
]
/** Which data of a paper Customs confirmed or sent back */
const PAPER_CHECKS: Record<string, string> = { INVOICES: 'INVOICE', PACKING: 'PACKING', SHIPPING: 'TRANSPORT' }
const checks = (a: Answer, tab: string) => [
  table(
    'checks',
    'CHECKED BY CUSTOMS',
    ['WHAT', 'NUMBER', 'STATUS', 'REASON', 'BY'],
    'Customs has nothing to check here yet.',
    a.rows.filter(r => r.kind === PAPER_CHECKS[tab]).map((r, id) => ({ ...r, id })),
    r => [w(CHECK_KINDS[r.kind as keyof typeof CHECK_KINDS]), v(r.title), checked(r), t(r.why), who(r)],
  ),
]

const TABS: Record<string, (a: Answer) => TabTable[]> = {
  ...{ CONTAINERS: containers, HISTORY: history, CST_READINESS: ready, CST_NUMBERS: numbers, HS: hs },
  ...{ DECLARATIONS: declared, APPROVALS: asked, ASSESSMENT: assessed, OBLIGATIONS: owed },
  ...{ EXPENSES: invoiced, LANDED: landed, ORDERS: sources },
  PACKING: a => [...packing(a), ...checks(a, 'PACKING')],
}
/** What the database is asked for on this tab; nothing for a tab that has only cards */
export const askOf = (tab: string) => (tab in TABS ? tab : tab in PAPER_CHECKS ? 'CST_CHECKS' : null)
/** The tables of the tab; none without an answer */
export const tablesOf = (tab: string, answer: object | null): TabTable[] => {
  if (!answer) return []
  const a = { ...answer, rows: listOf((answer as Answer).rows) } as Answer
  return tab in TABS ? TABS[tab](a) : checks(a, tab)
}
/** The file of a list carries the shipment and its UCRD, or its ACID while it has none */
export const fileOf = (reference: Text, papers: { acid: Text; ucr: Text } | null) =>
  [reference, papers?.ucr ?? papers?.acid].filter(Boolean).join('_')
