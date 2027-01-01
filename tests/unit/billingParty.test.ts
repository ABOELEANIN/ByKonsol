// Somebody else than the shipper bills, or somebody else than the consignee is billed (docs/adr/0122). All data are invented.
import { describe, expect, it } from 'vitest'
import { invOther, proposed, type Billing } from '@/features/customs/lib/invoiceBilling'
import { billingIn, billingOut, billingProblem, freshBilling, pickBilling } from '@/features/orders/lib/billing'
import { checkOrders, exportRowsOf, importPayload } from '@/features/orders/lib/importRules'
import { draftOf, draftProblems, emptyDraft, partyOf, payloadOf } from '@/features/orders/lib/orderRules'
import { rowsToOrders } from '@/features/orders/lib/ordersBulk'
import { buildOrderWorkbook, parseOrderWorkbook, type ParsedOrder } from '@/features/orders/lib/ordersExcel'
import { applyMapping, suggestFromHeader } from '@/features/orders/lib/ordersMapping'
import type { Order } from '@/features/orders/lib/ordersShared'
import { tablesOf } from '@/features/shipments/lib/tabRows'

const mills = partyOf({ stakeholder_id: 'p1', key: 'V1', name: 'Delta Mills', tax_id: '100', country: 'CN' } as never)
const trader = partyOf({ stakeholder_id: 'p2', key: 'V2', name: 'Trade House', tax_id: 'T9', country: 'TR' } as never)
const gone = partyOf({ stakeholder_id: 'p3', key: 'V3', name: 'Gone', tax_id: 'G1', approval: 'rejected' } as never)
const lists = {
  parties: [mills, trader, gone],
  incoterms: [{ code: 'FOB', name: 'FOB' }],
  uoms: [{ code: 'KG', name: 'KG' }],
}
const line = { line_no: 1, item_code: 'X1', description_ar: '', description_en: 'Yarn', uom: 'KG', qty: 1 }
const order = (billing?: ParsedOrder['billing']): ParsedOrder => ({
  ...{ row: 2, problems: [], order_no: 'PO-1', order_date: '2026-12-01', incoterm: 'FOB', currency: 'USD', billing },
  stakeholder: { tax_id: '100', name: 'Delta Mills', country: 'CN' },
  lines: [{ ...line, hs_code: '', unit_price: 1 }],
})
const checked = (billing?: ParsedOrder['billing']) => checkOrders([order(billing)], lists)[0]

describe('the field of the order form', () => {
  it('is one of the list, a new one, or nobody', () => {
    expect(billingOut({ text: '' })).toBeNull()
    expect(billingOut(pickBilling('Trade House', trader))).toEqual({ id: 'p2', key: undefined })
    expect(billingOut(pickBilling('Not used yet', { ...trader, id: '' }))).toEqual({ id: '', key: 'V2' })
    const made = freshBilling('SO', 'New Trader')
    expect(made.fresh).toMatchObject({ name: 'New Trader', category: 'CUSTOMER' })
    expect(billingProblem(made)).toContain('tax ID')
    made.fresh!.tax_id = 'N1'
    expect([billingProblem(made), billingOut(made)]).toEqual(['', { name: 'New Trader', tax_id: 'N1', country: 'EG' }])
  })
  it('does not accept a name that is not in the list', () => {
    const draft = { ...emptyDraft(), billing: pickBilling('Trade', undefined) }
    expect(draftProblems(draft, null, [], []).join()).toContain('organization on the bill')
    expect(draftProblems(emptyDraft(), null, [], []).join()).not.toContain('bill')
  })
  it('an order that is opened and saved keeps it', () => {
    const o = { lines: [], billing_party_id: 'p2', billing: { name: 'Trade House' } } as unknown as Order
    expect(payloadOf(draftOf(o), null)).toMatchObject({ billing: { id: 'p2' } })
    expect(payloadOf(emptyDraft(), null)).toMatchObject({ billing: null })
  })
})

describe('an uploaded order', () => {
  it('says nothing when the file says nothing, so the order keeps what it has', () => {
    expect(billingIn('', '', 'TR')).toBeUndefined()
    expect(importPayload(checked(), 'PO', 'update').billing).toBeUndefined()
  })
  it('finds the organization by tax ID, then by name', () => {
    expect(checked(billingIn('t9', '', ''))).toMatchObject({ billing: { id: 'p2', key: 'V2' }, problems: [] })
    expect(checked(billingIn('', 'trade house', ''))).toMatchObject({ billing: { id: 'p2' }, problems: [] })
  })
  it('the vendor itself is nobody else', () => expect(checked(billingIn('100', '', '')).billing).toBeNull())
  it('takes a new one with its name, and no rejected one', () => {
    expect(checked(billingIn('Z9', 'Zeta', 'cn'))).toMatchObject({ billing: { country: 'CN' }, problems: [] })
    expect(checked(billingIn('Z9', '', '')).problems).toEqual(['New organization on the bill: add the name'])
    expect(checked(billingIn('G1', '', '')).problems).toEqual(['Gone was rejected as an external organization'])
  })
  it('goes out with the Excel form and comes back', async () => {
    const own = { ...order(), status: 'open', stakeholders: null, billing_party_id: 'p2' } as unknown as Order
    const rows = exportRowsOf([{ ...own, billing: { name: 'Trade House', tax_id: 'T9', country_code: 'TR' } }])
    const file = await buildOrderWorkbook('SO', ['FOB'], ['KG'], rows as never)
    const { orders } = await parseOrderWorkbook(new File([file], 'a.xlsx'), 'SO')
    expect(orders[0].billing).toEqual({ tax_id: 'T9', name: 'Trade House', country: 'TR' })
  })
  it('the AI may find it in a file', () => {
    const row = { order_no: 'SO-1', item_code: 'X', qty: 1, billing_name: 'Trade House', billing_country: 'tr' }
    expect(rowsToOrders([row] as never)[0].billing).toEqual({ tax_id: '', name: 'Trade House', country: 'TR' })
  })
  it('a report says it in its columns; "bill to" of a purchase order is the own organization', () => {
    const head = ['SO Number', 'Customer', 'Bill To', 'Bill To Country', 'Bill To Tax ID', 'Country']
    const fields = suggestFromHeader(head, 'SO')
    expect(fields).toMatchObject({ billing_name: { col: 2 }, billing_country: { col: 3 }, billing_tax_id: { col: 4 } })
    expect(fields.stakeholder_country).toEqual({ col: 5 })
    expect(suggestFromHeader(['Bill To'], 'PO')).toEqual({})
    expect(suggestFromHeader(['Billed by'], 'PO')).toEqual({ billing_name: { col: 0 } })
    const map = { fields: { ...fields, order_no: { col: 0 } }, uom: {}, skipNoItemCode: false, headerRow: true }
    const { orders } = applyMapping([head, ['SO-1', 'Mills', 'Trade House', 'TR', 'T9', 'CN']], map)
    expect(orders[0]).toMatchObject({ billing: { name: 'Trade House', country: 'TR' }, stakeholder: { country: 'CN' } })
  })
})

describe('the commercial invoice of a shipment', () => {
  const party = { org_uid: 'u2', name: 'Trade House', country: 'TR', other: true, orders: ['SO-1'] }
  const billing: Billing = { direction: 'SALE', parties: [party] }
  const made = { direction: 'PURCHASE', shipment_id: 's1', lines: [] }
  it('a new one is to the organization that the orders bill', () => {
    const now = proposed(made, 's1', billing)
    expect(now).toMatchObject({ direction: 'SALE', buyer_org_uid: 'u2', other_name: 'Trade House' })
  })
  it('what somebody chose stays, and of several a person chooses', () => {
    expect(proposed({ ...made, id: 'i1' }, 's1', billing)).not.toHaveProperty('buyer_org_uid')
    expect(proposed({ ...made, seller_org_uid: 'u9' }, 's1', billing).seller_org_uid).toBe('u9')
    expect(proposed({ ...made, shipment_id: 's2' }, 's1', billing).direction).toBe('PURCHASE')
    const two = proposed(made, 's1', { ...billing, parties: [party, { ...party, org_uid: 'u3' }] })
    expect([two.direction, invOther(two)]).toEqual(['SALE', null])
  })
  it('the tab ORDERS says it for each order', () => {
    const bills = [{ id: 'o1', order: 'SO-1', kind: 'SO', name: 'Trade House', country: 'TR', other: true }]
    const table = tablesOf('ORDERS', { rows: [], bills })[0]
    expect(JSON.stringify(table.rows)).toMatch(/SO-1.*Bill to.*Trade House.*TR.*Not the consignee/)
  })
})
