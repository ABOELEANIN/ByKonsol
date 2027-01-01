// The papers of a shipment, ready to show and print (public.fn_shipment_papers): commercial invoice, packing list, transport document,
// certificates of origin and customs declarations. Every paper is a few facts, a table and its totals.
import { REGIMES } from '@/features/customs/names'
import { KINDS } from '@/features/origin/names'
import { unitPrice } from '@/shared/lib/unitPrice'
import { FCA_ON_PAPER } from '@/shared/lib/incoterms'
import { loadLabel } from '@/shared/lib/loadTypes'

type Text = string | null
type Num = number | null
type Goods = { item_code: Text; description: Text; quantity: Num; uom: Text }
type Line = Goods & { line_no: Num; hs_code: Text; origin_country: Text; net_kg: Num; gross_kg: Num; value: Num }
type Invoice = Record<'id' | 'direction' | 'invoice_no', string> &
  Record<'invoice_date' | 'currency' | 'incoterm' | 'seller' | 'seller_tax' | 'buyer' | 'buyer_tax', Text> & {
    lines: (Line & { unit_price: Num })[]
  }
type Proof = Record<'id' | 'kind' | 'proof_no' | 'status', string> &
  Record<'agreement' | 'origin_country' | 'authority' | 'exporter' | 'manufacturer' | 'importer', Text> &
  Record<'invoice_ref' | 'issued_on' | 'valid_until', Text> & { lines: (Goods & { lot_no: Text })[] }
type Declaration = Record<'id' | 'direction' | 'status', string> &
  Record<
    | 'declaration_no'
    | 'acid'
    | 'ucr'
    | 'regime'
    | 'customs_office'
    | 'currency'
    | 'tax_currency'
    | 'lodged_at'
    | 'released_at',
    Text
  > & {
    lines: Line[]
    /** In the currency of customs; empty while the exchange rate is not known */
    taxes: { tax_type: string; amount: Num }[]
    /** Only when the declaration is in another currency than customs asks in */
    fx_rate: Num
  }
type Side = { name: Text; tax: Text } | null
type Unit = { container_no: Text; size: Text; seal_no: Text; gross_kg: Num }
type Cargo = Record<'packages' | 'net_kg' | 'gross_kg' | 'volume_m3', Num>
export type Papers = Record<'organization_id' | 'reference', string> &
  Record<
    | 'incoterm'
    | 'from'
    | 'to'
    | 'mode'
    | 'load'
    | 'vessel'
    | 'voyage'
    | 'carrier'
    | 'transport_no'
    | 'departure'
    | 'acid'
    | 'ucr',
    Text
  > & {
    /** Who sends and who gets the goods, whoever is on the invoice */
    shipper?: Side
    consignee?: Side
    originals: Num
    cargo: Cargo | null
    units: Unit[]
    invoices: Invoice[]
    proofs: Proof[]
    declarations: Declaration[]
  }

/** A text of the app, which is translated; a plain string or number is data, which is not */
export type Word = { word: string }
export type Cell = string | Word
export type Table = { heads: string[]; rows: Cell[][]; total?: Cell[] }
export type Paper = {
  key: string
  docType: string
  title: string
  no: string
  facts: [string, Cell][]
  tables: Table[]
  /** Somebody else gives out this paper: ours is only a copy */
  copy: boolean
  wide: boolean
}

const show = (n: Num | undefined, least: number, most: number) =>
  n == null ? '' : Number(n).toLocaleString('en-US', { minimumFractionDigits: least, maximumFractionDigits: most })
const money = (n?: Num) => show(n, 2, 2)
const price = (n?: Num) => show(n, 2, 4)
const count = (n?: Num) => show(n, 0, 4)
const day = (at: Text) => (at ? at.slice(0, 10) : '')
const word = (w: string): Word => ({ word: w })
const some = (facts: [string, Cell | null | undefined][]) => facts.filter((f): f is [string, Cell] => !!f[1])
/** The sum of what is known; nothing when nothing is */
const sum = (all: (Num | undefined)[]): Num => {
  const known = all.filter((n): n is number => n != null)
  return known.length ? known.reduce((a, b) => a + Number(b), 0) : null
}
/** An authority or a bank knows the official code only, so the two places of FCA are written out */
const incotermOf = (code: Text) => (code && FCA_ON_PAPER[code] ? word(FCA_ON_PAPER[code]) : code)
/** The customs number of an import (ACID) or an export (UCRD) from the National Single Window of Egypt */
const customsNo = (x: { acid: Text; ucr: Text }): [string, Cell | null][] => [
  ['ACID NO', x.acid],
  ['UCRD NO', x.ucr],
]
const party = (name: Text, tax: Text) => [name, tax].filter(Boolean).join(' · ')
const named = (list: { value: string; label: string }[], value: Text) => {
  const found = list.find(o => o.value === value)
  return found ? word(found.label) : value
}

/** The shipper and the consignee, when the invoice is from or to somebody else (docs/adr/0122) */
const notOnInvoice = (i: Invoice, p: Papers): [string, Cell | null][] => [
  ['SHIPPER', p.shipper && p.shipper.name !== i.seller ? party(p.shipper.name, p.shipper.tax) : null],
  ['CONSIGNEE', p.consignee && p.consignee.name !== i.buyer ? party(p.consignee.name, p.consignee.tax) : null],
]

function invoicePaper(i: Invoice, p: Papers): Paper {
  return {
    ...{ key: i.id, docType: 'commercial_invoice', title: 'Commercial Invoice', no: i.invoice_no },
    ...{ copy: i.direction === 'PURCHASE', wide: true },
    facts: some([
      ['INVOICE NO', i.invoice_no],
      ['INVOICE DATE', day(i.invoice_date)],
      ['SELLER', party(i.seller, i.seller_tax)],
      ['BUYER', party(i.buyer, i.buyer_tax)],
      ...notOnInvoice(i, p),
      ['INCOTERM', incotermOf(i.incoterm)],
      ['CURRENCY', i.currency],
      ['SHIPMENT', p.reference],
      ...customsNo(p),
    ]),
    tables: [
      {
        heads: ['LINE', 'ITEM CODE', 'DESCRIPTION', 'HS CODE', 'ORIGIN', 'QUANTITY', 'UNIT', 'UNIT PRICE', 'VALUE'],
        rows: i.lines.map(l => [
          ...[count(l.line_no), l.item_code ?? '', l.description ?? '', l.hs_code ?? '', l.origin_country ?? ''],
          ...[count(l.quantity), l.uom ?? '', price(l.unit_price), money(l.value)],
        ]),
        total: [word('TOTAL'), '', '', '', '', '', '', i.currency ?? '', money(sum(i.lines.map(l => l.value)))],
      },
    ],
  }
}

/** Net and gross weight of the goods; the shipment as a whole was weighed when its cargo has a weight of its own */
const packed = (p: Papers, lines: Line[]) => ({
  net: p.cargo?.net_kg ?? sum(lines.map(l => l.net_kg)),
  gross: p.cargo?.gross_kg ?? sum(lines.map(l => l.gross_kg)),
})
const boxes = (units: Unit[]): Table[] =>
  units.length
    ? [
        {
          heads: ['CONTAINER', 'SIZE', 'SEAL', 'GROSS KG'],
          rows: units.map(u => [u.container_no ?? '', u.size ?? '', u.seal_no ?? '', count(u.gross_kg)]),
        },
      ]
    : []
const cargoFacts = (p: Papers): [string, Cell | null][] => [
  ['PACKAGES', count(p.cargo?.packages)],
  ['VOLUME', p.cargo?.volume_m3 == null ? null : `${count(p.cargo.volume_m3)} m³`],
]
const goodsTable = (p: Papers, lines: Line[]): Table => {
  const { net, gross } = packed(p, lines)
  return {
    heads: ['ITEM CODE', 'DESCRIPTION', 'QUANTITY', 'UNIT', 'NET KG', 'GROSS KG'],
    rows: lines.map(l => [
      ...[l.item_code ?? '', l.description ?? '', count(l.quantity), l.uom ?? ''],
      ...[count(l.net_kg), count(l.gross_kg)],
    ]),
    total: [word('TOTAL'), '', '', '', count(net), count(gross)],
  }
}

function packingPaper(p: Papers, lines: Line[]): Paper {
  const [first] = p.invoices
  return {
    ...{ key: 'packing', docType: 'packing_list', title: 'Packing List', no: p.reference },
    ...{ copy: first.direction === 'PURCHASE', wide: false },
    facts: some([
      ['SHIPMENT', p.reference],
      ['INVOICE NO', p.invoices.map(i => i.invoice_no).join(', ')],
      ['SHIPPER', p.shipper?.name ?? first.seller],
      ['CONSIGNEE', p.consignee?.name ?? first.buyer],
      ...customsNo(p),
      ...cargoFacts(p),
    ]),
    tables: [goodsTable(p, lines), ...boxes(p.units)],
  }
}

const TRANSPORT: Record<string, [string, string]> = {
  SEA: ['bill_of_lading', 'Bill of Lading'],
  AIR: ['air_waybill', 'Air Waybill'],
  EXPRESS: ['air_waybill', 'Air Waybill'],
  LAND: ['road_consignment_note', 'Road Consignment Note (CMR)'],
}
/** A truck is known by its number and loading date, as a ship is by its name and voyage */
const travelsWith = (p: Papers): [string, string | null][] =>
  p.mode === 'LAND'
    ? [
        ['TRUCK NUMBER', p.vessel],
        ['TRUCK LOADING DATE', day(p.voyage)],
      ]
    : [
        ['VESSEL', p.vessel],
        ['VOYAGE', p.voyage],
      ]

function transportPaper(p: Papers, lines: Line[]): Paper | null {
  const kind = TRANSPORT[p.mode ?? '']
  if (!kind) return null
  const [first] = p.invoices
  return {
    ...{ key: 'transport', docType: kind[0], title: kind[1], no: p.transport_no ?? p.reference },
    ...{ copy: true, wide: false },
    facts: some([
      ['NUMBER', p.transport_no],
      ['SHIPMENT', p.reference],
      ...customsNo(p),
      ['SHIPPER', p.shipper?.name ?? first.seller],
      ['CONSIGNEE', p.consignee?.name ?? first.buyer],
      ['CARRIER', p.carrier],
      ['LOAD TYPE', p.load ? word(loadLabel(p.load)) : null],
      ...travelsWith(p),
      ['PORT OF LOADING', p.from],
      ['PORT OF DISCHARGE', p.to],
      ['DEPARTURE', day(p.departure)],
      ['INCOTERM', incotermOf(p.incoterm)],
      ['ORIGINALS', p.mode === 'SEA' ? count(p.originals) : null],
      ...cargoFacts(p),
    ]),
    tables: [goodsTable(p, lines), ...boxes(p.units)],
  }
}

function proofPaper(c: Proof): Paper {
  return {
    ...{ key: c.id, docType: 'certificate_of_origin', title: 'Certificate of Origin', no: c.proof_no },
    ...{ copy: true, wide: false },
    facts: some([
      ['NUMBER', c.proof_no],
      ['KIND', named(KINDS, c.kind)],
      ['STATUS', word(c.status)],
      ['AGREEMENT', c.agreement],
      ['COUNTRY OF ORIGIN', c.origin_country],
      ['EXPORTER', c.exporter],
      ['MANUFACTURER', c.manufacturer],
      ['IMPORTER', c.importer],
      ['INVOICE NO', c.invoice_ref],
      ['AUTHORITY', c.authority],
      ['ISSUED ON', day(c.issued_on)],
      ['VALID UNTIL', day(c.valid_until)],
    ]),
    tables: [
      {
        heads: ['ITEM CODE', 'DESCRIPTION', 'LOT', 'QUANTITY', 'UNIT'],
        rows: c.lines.map(l => [
          ...[l.item_code ?? '', l.description ?? '', l.lot_no ?? '', count(l.quantity), l.uom ?? ''],
        ]),
      },
    ],
  }
}

function declarationPaper(d: Declaration, reference: string): Paper {
  const taxes: Table = {
    heads: ['TAX', 'AMOUNT', 'CURRENCY'],
    rows: d.taxes.map(t => [word(t.tax_type), money(t.amount), d.tax_currency ?? '']),
    total: [word('TOTAL'), money(sum(d.taxes.map(t => t.amount))), d.tax_currency ?? ''],
  }
  return {
    ...{ key: d.id, docType: 'customs_declaration', title: 'Customs Declaration', no: d.declaration_no ?? '' },
    ...{ copy: true, wide: true },
    facts: some([
      ['DECLARATION NO', d.declaration_no],
      ...customsNo(d),
      ['TYPE', word(d.direction === 'IMPORT' ? 'IMPORT' : 'EXPORT')],
      ['REGIME', named(REGIMES, d.regime)],
      ['STATUS', word(d.status)],
      ['CUSTOMS OFFICE', d.customs_office],
      ['LODGED', day(d.lodged_at)],
      ['RELEASED', day(d.released_at)],
      ['SHIPMENT', reference],
      ['EXCHANGE RATE', d.fx_rate ? `1 ${d.currency} = ${price(d.fx_rate)} ${d.tax_currency}` : null],
    ]),
    tables: [
      {
        heads: [
          ...['LINE', 'ITEM CODE', 'DESCRIPTION', 'HS CODE', 'ORIGIN'],
          ...['QUANTITY', 'UNIT', 'UNIT PRICE', 'NET KG', 'CUSTOMS VALUE'],
        ],
        rows: d.lines.map(l => [
          ...[count(l.line_no), l.item_code ?? '', l.description ?? '', l.hs_code ?? '', l.origin_country ?? ''],
          ...[count(l.quantity), l.uom ?? '', price(unitPrice(l.value, l.quantity)), count(l.net_kg), money(l.value)],
        ]),
        total: [word('TOTAL'), '', '', '', '', '', '', '', d.currency ?? '', money(sum(d.lines.map(l => l.value)))],
      },
      ...(d.taxes.length ? [taxes] : []),
    ],
  }
}

/** All papers of a shipment in the order a person files them. Without an invoice nobody knows the goods, the seller and the buyer. */
export function papersOf(p: Papers): Paper[] {
  const lines = p.invoices.flatMap(i => i.lines)
  const goods = lines.length ? [packingPaper(p, lines), transportPaper(p, lines)] : []
  return [
    ...p.invoices.map(i => invoicePaper(i, p)),
    ...goods.filter((x): x is Paper => !!x),
    ...p.proofs.map(proofPaper),
    ...p.declarations.map(d => declarationPaper(d, p.reference)),
  ]
}

/** The papers that one tab of the shipment shows; DOCUMENTS has all of them */
export type PaperTab = 'INVOICES' | 'PACKING' | 'SHIPPING' | 'DOCUMENTS'
const OF_TAB: Record<PaperTab, { title: string; is: (p: Paper) => boolean }> = {
  INVOICES: { title: 'COMMERCIAL INVOICES', is: p => p.docType === 'commercial_invoice' },
  PACKING: { title: 'PACKING LISTS', is: p => p.key === 'packing' },
  SHIPPING: { title: 'TRANSPORT DOCUMENTS', is: p => p.key === 'transport' },
  DOCUMENTS: { title: 'SHIPMENT DOCUMENTS', is: () => true },
}
export const papersFor = (papers: Papers, tab: PaperTab) => ({
  title: OF_TAB[tab].title,
  list: papersOf(papers).filter(OF_TAB[tab].is),
})
