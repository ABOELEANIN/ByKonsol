import { describe, expect, it } from 'vitest'
import type { Dec, PickLine } from '@/features/customs/lib/customs'
import {
  addInvoiceLines,
  agreed,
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
      ...[{ invoice_line_id: 'l1', quantity: 6, value: 300, invoice_no: 'INV-9', line_no: 1, description: 'Charger' }],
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

describe('an invoice line that is declared already', () => {
  const [open, part, full] = [
    row(),
    row({ id: 'l2', declared_qty: 4 }),
    row({ id: 'l3', line_no: 3, declared_qty: 10 }),
  ]
  it('comes in with what is left, and its share of the value', () => {
    const lines = addInvoiceLines(newDeclaration('ICD'), [open, part]).lines
    expect(lines.map(l => [l.quantity, l.customs_value])).toEqual([
      [10, 500],
      [6, 300],
    ])
    expect(lines[1]!.invoice_links![0]).toMatchObject({ quantity: 6, value: 300 })
  })
  it('is asked about only when nothing is left', () => {
    const asked: string[] = []
    const say = (yes: boolean) => (q: string) => (asked.push(q), yes)
    expect(agreed([open, part], say(false))).toEqual([open, part])
    expect(asked).toEqual([])
    expect(agreed([open, full], say(false))).toEqual([open])
    expect(agreed([open, full], say(true))).toEqual([open, full])
    expect(asked[0]).toBe('Already fully declared. Add it again?\nINV-9 / 3 · Charger')
  })
  it('comes in whole once more after a yes', () => {
    expect(addInvoiceLines(newDeclaration('ICD'), [full]).lines[0]).toMatchObject({ quantity: 10, customs_value: 500 })
  })
  it('without a quantity is never held back', () => {
    const none = row({ quantity: null, declared_qty: 0 })
    expect(agreed([none], () => false)).toEqual([none])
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

describe('records with gaps', () => {
  it('of a declaration without lines, or lines without values', () => {
    expect(forForm({ direction: 'IMPORT' } as Dec).lines).toEqual([])
    const { lines } = forForm({ direction: 'IMPORT', lines: [{ hs_code: '1' }] } as Dec)
    expect(lines[0]).toEqual({ hs_code: '1', quantity: '', customs_value: '', invoice_links: [] })
  })
  it('of an invoice line without words or numbers', () => {
    const bare = row({
      hs_code: undefined,
      description: undefined,
      origin_country: undefined,
      uom: undefined,
      quantity: null,
      line_value: null,
    })
    const [line] = addInvoiceLines(newDeclaration('ICD'), [bare]).lines
    expect(line).toMatchObject({
      hs_code: '',
      description: '',
      origin_country: '',
      uom: '',
      quantity: '',
      customs_value: '',
    })
    const half = addInvoiceLines(newDeclaration('ICD'), [row({ declared_qty: 5, line_value: null })]).lines[0]
    expect([half.quantity, half.customs_value]).toEqual([5, 0])
  })
  it('a line with only one thing typed is in use', () => {
    for (const typed of [{ hs_code: '1' }, { description: 'x' }, { origin_country: 'EG' }, { uom: 'KG' }]) {
      const d = withLine(newDeclaration('ICD'), 0, { hs_code: '', ...typed })
      expect(addInvoiceLines(d, [row()]).lines).toHaveLength(2)
    }
  })
})
