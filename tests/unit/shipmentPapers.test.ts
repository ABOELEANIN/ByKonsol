// @vitest-environment jsdom
// The papers of a shipment: what each one says, and how it is printed (public.fn_shipment_papers). All data are invented.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import PapersCard from '@/features/shipments/components/detail/PapersCard'
import { papersOf, type Papers } from '@/features/shipments/lib/papers'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const db = vi.hoisted(() => ({ now: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => db.now }))

const goods = { item_code: 'JAM', description: 'Fig <jam>', hs_code: '200799', origin_country: 'EG', uom: 'KG' }
const lines = [
  { ...goods, line_no: 1, quantity: 1200, unit_price: 2.5, value: 3000, net_kg: 1200, gross_kg: 1300 },
  { ...goods, line_no: 2, quantity: 10, unit_price: 0.125, value: 1.25, net_kg: null, gross_kg: null },
]
const papers = {
  ...{
    organization_id: 'o1',
    reference: 'S-1',
    incoterm: 'FOB',
    from: 'EGALY',
    to: 'FRMRS',
    mode: 'SEA',
    load: 'OLCL',
  },
  ...{ vessel: 'Lotus', voyage: '7W', carrier: 'Line', transport_no: 'BL-9', departure: '2026-05-02T08:00:00Z' },
  ...{ acid: null, ucr: '2026000000000000019' },
  originals: 3,
  cargo: { packages: 40, net_kg: 1210, gross_kg: 1311.5, volume_m3: 6.25 },
  units: [{ container_no: 'ABCU1', size: 'CNDYGP-40HC', seal_no: 'S9', gross_kg: 1311.5 }],
  invoices: [
    {
      ...{ id: 'i1', direction: 'SALE', invoice_no: 'INV-1', invoice_date: '2026-05-01', currency: 'USD' },
      ...{ incoterm: 'FOB', seller: 'Nile', seller_tax: '123', buyer: 'Marché', buyer_tax: null, lines },
    },
  ],
  proofs: [
    {
      ...{ id: 'c1', kind: 'MOVEMENT_CERTIFICATE', proof_no: 'EUR-1', status: 'DRAFT', agreement: null },
      ...{ origin_country: 'EG', authority: null, exporter: 'Nile', manufacturer: null, importer: 'Marché' },
      ...{ invoice_ref: 'INV-1', issued_on: '2026-05-01', valid_until: null },
      lines: [{ ...goods, quantity: 1200, lot_no: null }],
    },
  ],
  declarations: [
    {
      ...{ id: 'd1', direction: 'EXPORT', status: 'RELEASED', declaration_no: 'E-1', regime: 'ECONOMIC_ZONE' },
      ...{ acid: null, ucr: '2026000000000000019' },
      ...{ customs_office: null, currency: 'USD', tax_currency: 'EGP', lodged_at: '2026-05-01', released_at: null },
      ...{ fx_rate: 48.5, lines, taxes: [{ tax_type: 'VAT', amount: 14 }] },
    },
  ],
} satisfies Papers
const kinds = (p: Papers) => papersOf(p).map(x => x.docType)
const fact = (at: number, name: string, p: Papers = papers) => papersOf(p)[at].facts.find(f => f[0] === name)?.[1]

describe('the papers of a shipment', () => {
  it('name the real consignee when the invoice is to somebody else', () => {
    const sides = { shipper: { name: 'Nile', tax: '123' }, consignee: { name: 'Entrepôt', tax: 'C7' } }
    const other = { ...papers, ...sides }
    expect(fact(0, 'BUYER', other)).toBe('Marché')
    expect([fact(0, 'SHIPPER', other), fact(0, 'CONSIGNEE', other)]).toEqual([undefined, 'Entrepôt · C7'])
    expect([fact(1, 'CONSIGNEE', other), fact(2, 'CONSIGNEE', other)]).toEqual(['Entrepôt', 'Entrepôt'])
    expect([fact(0, 'CONSIGNEE'), fact(2, 'CONSIGNEE')]).toEqual([undefined, 'Marché'])
  })
  it('are filed in one order, with the total of each table', () => {
    expect(kinds(papers)).toEqual([
      ...['commercial_invoice', 'packing_list', 'bill_of_lading', 'certificate_of_origin', 'customs_declaration'],
    ])
    const [invoice, packing, , , declaration] = papersOf(papers)
    expect(invoice.tables[0].total?.slice(-2)).toEqual(['USD', '3,001.25'])
    expect(invoice.tables[0].rows[1]).toContain('0.125') // a small price is not rounded away
    expect(packing.tables[0].total?.slice(-2)).toEqual(['1,210', '1,311.5']) // as weighed, not as added up
    expect(packing.tables[1].rows[0]).toEqual(['ABCU1', 'CNDYGP-40HC', 'S9', '1,311.5'])
    expect(declaration.tables[1].total).toEqual([{ word: 'TOTAL' }, '14.00', 'EGP'])
  })
  it('show the price of one unit and the exchange rate of a declaration', () => {
    const [d] = papers.declarations
    const one = (quantity: number | null) => ({ ...lines[0], quantity, value: 10 })
    const paper = papersOf({ ...papers, declarations: [{ ...d, taxes: [], lines: [one(3), one(null)] }] })[4]
    const at = paper.tables[0].heads.indexOf('UNIT PRICE')
    expect(paper.tables[0].rows.map(r => r[at])).toEqual(['3.3333', ''])
    expect(paper.tables[0].rows.every(r => r.length === paper.tables[0].heads.length)).toBe(true)
    expect(paper.tables[0].total).toHaveLength(paper.tables[0].heads.length)
    expect(paper.tables).toHaveLength(1) // an export without taxes has no table for them
    expect(fact(4, 'EXCHANGE RATE')).toBe('1 USD = 48.50 EGP')
  })
  it('name the UCRD number of an export and the ACID number of an import', () => {
    for (const at of [0, 1, 2, 4]) {
      expect(fact(at, 'UCRD NO')).toBe('2026000000000000019')
      expect(fact(at, 'ACID NO')).toBeUndefined()
    }
    expect(fact(0, 'ACID NO', { ...papers, acid: '77', ucr: null })).toBe('77')
  })
  it('write the two places of FCA with the official name, which others know', () => {
    const at = (incoterm: string) => ({ ...papers, incoterm, invoices: [{ ...papers.invoices[0], incoterm }] })
    for (const paper of [0, 2]) {
      expect(fact(paper, 'INCOTERM')).toBe('FOB')
      expect(fact(paper, 'INCOTERM', at('FCS'))).toEqual({ word: 'FCA (shipper premises)' })
      expect(fact(paper, 'INCOTERM', at('FCC'))).toEqual({ word: 'FCA (carrier premises)' })
    }
  })
  it('say only what is known', () => {
    expect(fact(0, 'SELLER')).toBe('Nile · 123')
    expect(fact(0, 'BUYER')).toBe('Marché')
    expect(fact(3, 'KIND')).toEqual({ word: 'Movement certificate' })
    expect(fact(3, 'STATUS')).toEqual({ word: 'DRAFT' })
    expect(fact(3, 'VALID UNTIL')).toBeUndefined()
    expect(fact(4, 'REGIME')).toEqual({ word: 'EZN · Special Economic Zone' })
    expect(fact(2, 'ORIGINALS')).toBe('3')
  })
  it('add the lines up when the shipment was not weighed', () => {
    const [, packing] = papersOf({ ...papers, cargo: null, units: [] })
    expect(packing.tables).toHaveLength(1)
    expect(packing.tables[0].total?.slice(-2)).toEqual(['1,200', '1,300'])
    expect(packing.facts.map(f => f[0])).not.toContain('PACKAGES')
  })
  it('the transport document follows how the goods travel', () => {
    expect(kinds({ ...papers, mode: 'AIR' })[2]).toBe('air_waybill')
    expect(kinds({ ...papers, mode: 'EXPRESS' })[2]).toBe('air_waybill')
    expect(kinds({ ...papers, mode: 'LAND' })[2]).toBe('road_consignment_note')
    expect(fact(2, 'ORIGINALS', { ...papers, mode: 'LAND' })).toBeUndefined()
    const road = { ...papers, mode: 'LAND', vessel: 'ABC 123', voyage: '2026-05-01' }
    expect([fact(2, 'TRUCK NUMBER', road), fact(2, 'TRUCK LOADING DATE', road)]).toEqual(['ABC 123', '2026-05-01'])
    expect(fact(2, 'VESSEL', road)).toBeUndefined()
    expect(kinds({ ...papers, mode: null })).not.toContain('bill_of_lading')
  })
  it('without an invoice there is no packing list; a paper of somebody else is a copy', () => {
    expect(kinds({ ...papers, invoices: [] })).toEqual(['certificate_of_origin', 'customs_declaration'])
    expect(papersOf(papers).map(p => p.copy)).toEqual([false, false, true, true, true])
    const bought = { ...papers, invoices: [{ ...papers.invoices[0], direction: 'PURCHASE' }] }
    expect(papersOf(bought).every(p => p.copy)).toBe(true)
  })
})

describe('the card', () => {
  const written: string[] = []
  const win = {
    document: { ...{ open() {}, close() {}, images: [] }, write: (h: string) => void written.push(h) },
    ...{ focus() {}, print() {}, close: vi.fn() },
  }
  beforeEach(() => {
    written.length = 0
    vi.stubGlobal('open', () => win)
  })
  afterEach(() => vi.unstubAllGlobals())

  it('prints one paper on the paper of the organization of the shipment', async () => {
    const settings = { header: { name: 'Nile Foods' }, types: { packing_list: { orient: 'landscape', paper: 'A5' } } }
    const fake = fakeDb({ 'rpc.fn_doc_settings_get': { settings } })
    db.now = fake.db
    const card = await partOf(PapersCard, { papers })
    await card.unfold()
    const prints = [...card.at.querySelectorAll('button')].filter(b => b.textContent === 'PRINT')
    expect(prints).toHaveLength(5)
    prints[1].click()
    await vi.waitFor(() => expect(written).toHaveLength(1))
    const doc = new DOMParser().parseFromString(written[0], 'text/html')
    expect(written[0]).toContain('size:A5 landscape')
    expect(doc.querySelector('.n1')?.textContent).toBe('Nile Foods')
    expect(doc.querySelector('h1')?.textContent).toBe('Packing List')
    expect(doc.querySelector('.doc')?.textContent).toContain('Fig <jam>')
    expect(doc.querySelectorAll('.doc button')).toHaveLength(0)
    await card.leave()
  })
  it('says when nothing is linked yet, and is not there for somebody who may not read it', async () => {
    const none = await partOf<{ papers: Papers | null }>(PapersCard, {
      papers: { ...papers, invoices: [], proofs: [], declarations: [] },
    })
    await none.unfold()
    expect(none.text()).toContain('is linked to this shipment yet')
    await none.show({ papers: null })
    expect(none.text()).toBe('')
    await none.leave()
  })
})
