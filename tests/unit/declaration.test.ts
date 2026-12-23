import { describe, expect, it } from 'vitest'
import type { Dec, PickLine } from '@/features/customs/lib/customs'
import {
  addInvoiceLines,
  addLine,
  afterSave,
  forForm,
  hsOptions,
  hsWorthAsking,
  invoiceSide,
  linkable,
  linkLine,
  newDeclaration,
  portOptions,
  removeLine,
  taxOf,
  unlink,
  withLine,
  withLink,
  withType,
} from '@/features/customs/lib/declaration'

const row = (p: Partial<PickLine> = {}): PickLine => ({
  ...{ id: 'l1', direction: 'PURCHASE', invoice_id: 'i1', invoice_no: 'INV-9', invoice_date: null, currency: 'USD' },
  ...{ line_no: 1, hs_code: '850440', description: 'Charger', origin_country: 'CN', uom: 'PCE' },
  ...{ quantity: 10, line_value: 500, declared_qty: 0 },
  ...p,
})

describe('a declaration', () => {
  it('starts as a draft with one empty line and the usual regime of its type', () => {
    expect(newDeclaration('ICD')).toMatchObject({ regime: 'HOME_USE', status: 'DRAFT', currency: 'USD' })
    expect(newDeclaration('ECD')).toMatchObject({ regime: 'EXPORT', decl_type: 'ECD' })
    expect(newDeclaration('ICD').lines).toHaveLength(1)
  })
  it('of an older record gets its type from its direction, and no empty values', () => {
    const d = forForm({ direction: 'EXPORT', lines: [{ hs_code: '1', quantity: null, customs_value: 0 }] })
    expect(d.decl_type).toBe('ECD')
    expect(d.lines[0]).toEqual({ hs_code: '1', quantity: '', customs_value: 0, invoice_links: [] })
    expect(forForm({ direction: 'IMPORT', lines: [] }).decl_type).toBe('ICD')
    expect(forForm({ decl_type: 'ICD', direction: 'EXPORT', lines: [] }).decl_type).toBe('ICD')
  })
  it('of another type loses its links, because it links to the other kind of invoice', () => {
    const icd = addInvoiceLines(newDeclaration('ICD'), [row()])
    const ecd = withType(icd, 'ECD')
    expect(ecd).toMatchObject({ regime: 'EXPORT', lines: [{ hs_code: '850440', invoice_links: [] }] })
    expect([invoiceSide(icd), invoiceSide(ecd), invoiceSide(null)]).toEqual(['PURCHASE', 'SALE', 'PURCHASE'])
  })
})

describe('its lines', () => {
  it('are added, changed and removed one at a time', () => {
    const d = withLine(addLine(newDeclaration('ICD')), 1, { hs_code: '22' })
    expect(d.lines.map(l => l.hs_code)).toEqual(['', '22'])
    expect(removeLine(d, 0).lines.map(l => l.hs_code)).toEqual(['22'])
  })
  it.each([
    [{ quantity: '7' }],
    [{ customs_value: 0 }],
    [{ uom: 'KGM' }],
    [{ origin_country: 'CN' }],
    [{ description: 'x' }],
  ])('stay when an invoice is added, once something is typed: %o', part => {
    const d = addInvoiceLines(withLine(newDeclaration('ICD'), 0, part), [row()])
    expect(d.lines).toHaveLength(2)
    expect(d.lines[1]).toMatchObject({ hs_code: '850440', quantity: 10, customs_value: 500, preference: 'NONE' })
  })
  it('that are empty go when an invoice is added', () => {
    expect(addInvoiceLines(newDeclaration('ICD'), [row(), row({ id: 'l2' })]).lines).toHaveLength(2)
    expect(addInvoiceLines(withLine(newDeclaration('ICD'), 0, { quantity: '' }), [row()]).lines).toHaveLength(1)
  })
  it('show the estimate of a tax', () => {
    expect(taxOf({ hs_code: '1', taxes: [{ tax_type: 'VAT', amount: 14 }] }, 'VAT')).toBe(14)
    expect(taxOf({ hs_code: '1' }, 'DUTY')).toBeUndefined()
  })
})

describe('a link to an invoice line', () => {
  const start = withLine(newDeclaration('ICD'), 0, { description: 'Mine' })
  it('takes what is not declared yet and fills only the empty fields', () => {
    const l = linkLine(start, 0, row({ declared_qty: 4 })).lines[0]!
    expect(l).toMatchObject({ hs_code: '850440', description: 'Mine', origin_country: 'CN', uom: 'PCE' })
    expect(l.invoice_links).toEqual([
      ...[{ invoice_line_id: 'l1', quantity: 6, value: 500, invoice_no: 'INV-9', line_no: 1, description: 'Charger' }],
    ])
  })
  it('is made once, can be changed and removed', () => {
    const once = linkLine(start, 0, row())
    expect(linkLine(once, 0, row())).toEqual(once)
    expect(linkable(once.lines[0]!, [row(), row({ id: 'l2' })]).map(v => v.id)).toEqual(['l2'])
    const two = linkLine(once, 0, row({ id: 'l2' }))
    expect(withLink(two, 0, 1, { quantity: '3' }).lines[0]!.invoice_links!.map(k => k.quantity)).toEqual([10, '3'])
    expect(unlink(two, 0, 0).lines[0]!.invoice_links!.map(k => k.invoice_line_id)).toEqual(['l2'])
  })
})

describe('after a save', () => {
  const sent: Dec = newDeclaration('ICD')
  const saved = { ...sent, id: 'd1', declaration_no: 'X' }
  it('the form shows the stored record', () => expect(afterSave(sent, sent, saved)).toBe(saved))
  it('a closed form stays closed', () => expect(afterSave(null, sent, saved)).toBeNull())
  it('what was typed meanwhile stays, with the id of the stored record', () => {
    expect(afterSave({ ...sent, remark: 'late' }, sent, saved)).toEqual({ ...sent, remark: 'late', id: 'd1' })
  })
})

describe('suggestions', () => {
  it('for an HS code need two digits or three letters', () => {
    expect(['8', '85', 'te', 'tea', '8 5'].map(hsWorthAsking)).toEqual([false, true, false, true, true])
  })
  it('show the code first', () => {
    expect(hsOptions([{ code: '85', description: null }])).toEqual([{ value: '85', label: '85 · ' }])
    const port = { code: 'EGALY', name: 'Alexandria', country: 'EG' }
    expect(portOptions([port])[0]!.label).toBe('EGALY · Alexandria, EG')
    expect(portOptions([{ ...port, country_name: 'Egypt' }])[0]!.label).toBe('EGALY · Alexandria, Egypt')
  })
})
