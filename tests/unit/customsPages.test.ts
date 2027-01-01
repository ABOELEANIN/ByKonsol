// @vitest-environment jsdom
// Customs custody and landed cost as a person uses them.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, downloadCsv } = vi.hoisted(() => ({ client: { db: {} as object }, downloadCsv: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/shared/lib/download', () => ({ downloadCsv }))
import CustodyClient from '@/features/customs/components/custody/CustodyClient'
import type { Home as Custody } from '@/features/customs/lib/custody'
import { LandedClient } from '@/features/landed/components/LandedClient'
import type { CostFile, Home, LotCost, Offer } from '@/features/landed/lib/landed'

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
beforeEach(() => {
  vi.restoreAllMocks()
  Element.prototype.scrollIntoView = vi.fn()
})
afterEach(() => page.leave())

const sent = (fn: string) => server.last(`rpc.${fn}`, 'call')
const count = (fn: string) => server.calls.filter(c => c.on === `rpc.${fn}`).length
/** The box in the field with this heading. */
const box = (heading: string) => {
  const found = [...page.at.querySelectorAll<HTMLInputElement>('input,select')].find(b =>
    document.getElementById(b.getAttribute('aria-labelledby') || '')?.textContent?.startsWith(heading),
  )
  if (!found) throw new Error(`No box "${heading}"`)
  return found
}
const fill = async (heading: string, value: string) => {
  box(heading).setAttribute('data-now', '')
  await page.type(value, '[data-now]')
  page.at.querySelector('[data-now]')?.removeAttribute('data-now')
}
const key = (heading: string, name: string) =>
  act(async () => void box(heading).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))
const rest = (ms: number) => act(() => new Promise(done => setTimeout(done, ms)))
const click = (text: string) =>
  act(async () => {
    const at = [...page.at.querySelectorAll<HTMLElement>('td,span,button')].find(e => e.textContent === text)
    if (!at) throw new Error(`Nothing says "${text}"`)
    at.click()
  })

describe('custody', () => {
  const HOME: Custody = {
    can_edit: true,
    sites: [
      { site_code: 'HOME', name_en: 'Store', customs_regime: 'DOMESTIC' },
      { site_code: 'FREE', name_en: 'Zone store', customs_regime: 'FREEZONE', place: 'UNL:EGPSD' },
    ],
    schemes: [{ scheme_code: 'EG-TAD', kind: 'TEMPORARY_ADMISSION' }],
    custody: [{ item_code: 'YARN', lot_no: 'L1', balance_qty: 5, uom: 'KGM', deadline: '2026-12-30', days_left: 6 }],
    alerts: [{ item_code: 'YARN', lot_no: 'L1', balance_qty: 5, uom: 'KGM', level: 'D30', scheme_code: 'EG-TAD' }],
    releases: [
      { release_id: 4, kind: 'RELEASE', item_code: 'YARN', lot_no: 'L1', reason: 'LOCAL_USE_DUTY_PAID', qty: 2 },
      { release_id: 5, kind: 'REVERSAL', reverses_id: 3, item_code: 'YARN', lot_no: 'L1', qty: 1 },
    ],
    consumptions: [{ consumption_id: 7, output_item: 'SHIRT', qty: 10, uom: 'EA', scheme_codes: ['EG-TAD'] }],
  }
  const DECLARED: Custody = {
    icds: [
      {
        ...{ declaration_id: 'd1', declaration_no: 'ICD-9', regime: 'HOME', status: 'RELEASED' },
        lines: [
          { line_id: 'a', line_no: 1, item_code: 'YARN', quantity: 5, received: false },
          {
            ...{ line_id: 'b', line_no: 2, item_code: 'DYE', quantity: 3, received: true, lot_no: 'ICD-9/2' },
            ...{ origin_country: 'CN', preference: 'EUR1', used_by: [{ consumption_id: 7, qty: 1 }] },
          },
        ],
      },
    ],
  }
  async function open(home: Custody | typeof NO = HOME, given: Record<string, unknown> = {}) {
    server = fakeDb({ 'rpc.fn_cmp_home': home, 'rpc.fn_cmp_icd_home': DECLARED, ...given })
    client.db = server.db
    page = await partOf(CustodyClient, { companyName: 'Nile' })
    if (page.button('EXPAND')) await page.unfold()
  }

  it('says why nothing can be shown, and asks again', async () => {
    await open(NO)
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_cmp_home'] = HOME
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('CUSTODY & DUTY RECOVERY')
  })

  it('a supplier that was typed but not picked is not saved as an opening balance', async () => {
    const found = [
      { partner_uid: 'p1', name: 'Delta', country_code: 'CN' },
      { partner_uid: 'p2', name: 'Delta Two', country_code: 'TR' },
    ]
    await open(HOME, { 'rpc.fn_cmp_partner_search': found })
    await page.press('+ NEW IMPORTED LOT')
    expect(box('SITE').value).toBe('FREE')
    await fill('LOT NO', 'l2')
    await fill('SUPPLIER', 'Del')
    await page.press('SAVE')
    expect(page.text()).toContain('Pick the supplier from the list, or leave the field empty')
    expect(count('fn_cmp_lot_save')).toBe(0)
    await rest(300)
    expect(page.at.querySelectorAll('[role=option]')).toHaveLength(2)
    await key('SUPPLIER', 'ArrowDown')
    await key('SUPPLIER', 'ArrowDown')
    await key('SUPPLIER', 'Enter')
    expect(box('SUPPLIER').value).toBe('Delta Two')
    expect(box('ORIGIN COUNTRY').value).toBe('TR')
    await page.press('SAVE')
    expect(sent('fn_cmp_lot_save')).toMatchObject({ p: { lot_no: 'L2', partner_uid: 'p2', site_code: 'FREE' } })
    expect(page.text()).not.toContain('NEW IMPORTED LOTGOODS')
  })

  it('a search that is refused says why, and the mouse picks as well', async () => {
    await open(HOME, { 'rpc.fn_bom_item_search': NO })
    await page.press('+ NEW IMPORTED LOT')
    await fill('GOODS/SERVICE', 'ya')
    await rest(300)
    expect(page.at.querySelector('[role=alert]')?.textContent).toBe('Not allowed')
    server.answers['rpc.fn_bom_item_search'] = [{ item_code: 'YARN', name: 'Yarn', base_uom: 'KGM' }]
    await fill('GOODS/SERVICE', 'yar')
    await rest(300)
    const line = page.at.querySelector('[role=option]')
    await act(async () => void line?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(box('GOODS/SERVICE').value).toBe('YARN')
    expect(box('QUANTITY (KGM)')).toBeDefined()
    expect(page.at.querySelector('[role=option]')).toBeNull()
  })

  it('without a customs site there is nowhere to put a lot', async () => {
    await open({ ...HOME, sites: [HOME.sites![0]] })
    await page.press('+ NEW IMPORTED LOT')
    expect(page.text()).toContain('Add a customs site first')
  })

  it('takes a quantity out of custody, and brings it back only after a yes', async () => {
    await open()
    await page.press('RELEASE')
    await fill('QUANTITY (MAX 5 KGM)', '3')
    await page.press('SAVE')
    expect(sent('fn_cmp_release_save')).toMatchObject({ p: { item_code: 'YARN', lot_no: 'L1', qty: '3' } })
    const sure = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await page.press('REVERSE')
    expect(count('fn_cmp_release_reverse')).toBe(0)
    sure.mockReturnValue(true)
    await page.press('REVERSE')
    expect(sent('fn_cmp_release_reverse')).toMatchObject({ p_release_id: 4 })
  })

  it('opens a site by its line; its code and first day stay', async () => {
    await open()
    await click('Zone store')
    expect(box('SITE CODE').disabled).toBe(true)
    await fill('NAME', 'Big store')
    await page.press('SAVE')
    expect(sent('fn_cmp_site_save')).toMatchObject({ p: { site_code: 'FREE', name_en: 'Big store' } })
    await page.press('+ NEW SITE')
    await fill('SITE CODE', 'new site!')
    expect(box('SITE CODE').value).toBe('NEWSITE')
  })

  it('receives a declaration, and opens the export that used a line', async () => {
    await open(HOME, {
      'rpc.fn_cmp_consumption_get': { ...HOME.consumptions![0], allocations: [], lines: [], recipe_id: 1 },
    })
    await page.press('IMPORT DECLARATIONS (ICD)')
    expect(page.text()).toContain('NOT RECEIVED')
    expect(page.text()).toContain('CN · EUR1')
    await page.press('RECEIVE INTO CUSTODY')
    await fill('SITE', 'FREE')
    server.answers['rpc.fn_cmp_icd_receive'] = { icds: [] }
    await page.press('SAVE')
    expect(sent('fn_cmp_icd_receive')).toMatchObject({ p_declaration_id: 'd1', p_site_code: 'FREE' })
    expect(page.text()).toContain('NO IMPORT DECLARATIONS YET')
    await page.press('EXPORT CONSUMPTION (1)')
    await click('SHIRT')
    expect(page.text()).toContain('#7 · SHIRT')
    expect(page.text()).toContain('No lot under customs custody was used.')
    await page.press('CLOSE')
    expect(page.text()).not.toContain('#7 · SHIRT')
  })

  it('declarations that cannot be read are not called missing', async () => {
    await open(HOME, { 'rpc.fn_cmp_icd_home': NO })
    await page.press('IMPORT DECLARATIONS (ICD)')
    expect(page.text()).toContain('Not allowed')
    expect(page.text()).not.toContain('NO IMPORT DECLARATIONS YET')
  })

  it('a reader sees the loss rules, a manager changes them', async () => {
    await open()
    await page.press('LOSS RULES')
    const [first] = page.at.querySelectorAll('select')
    expect(first.selectedOptions[0].textContent).toBe('NOT SET')
    await page.type([...first.options].at(-1)!.value, 'select')
    expect(sent('fn_cmp_loss_rule_save')).toMatchObject({ p_scheme: 'EG-TAD', p_confirmed_ref: null })
    await page.leave()
    await open({ ...HOME, can_edit: false })
    await page.press('LOSS RULES')
    expect(page.at.querySelector('select')).toBeNull()
    expect(page.button('+ NEW SITE')).toBeUndefined()
  })

  it('takes stock for an order only when somebody says so', async () => {
    const lot = { line_no: 1, item_code: 'YARN', qty: 5, customs_regime: 'FREEZONE' }
    await open(HOME, {
      'rpc.fn_bom_item_search': [{ item_code: 'SHIRT', name: 'Shirt', has_recipe: true }],
      'rpc.fn_export_consumption_build': {
        ...{ item_code: 'SHIRT', qty: 10, uom: 'EA', recipe_id: 1, recipe_version: 2, lines: [], totals_by_item: {} },
        allocations: [
          { ...lot, lot_no: 'L1', for_order: true },
          { ...lot, lot_no: 'L2', for_order: false },
        ],
        not_in_custody: [{ item_code: 'YARN', qty_not_in_custody: 2, for_order: true }],
      },
    })
    await page.press('EXPORT CONSUMPTION (1)')
    await fill('EXPORTED GOODS', 'shi')
    await rest(300)
    await key('EXPORTED GOODS', 'ArrowDown')
    await key('EXPORTED GOODS', 'Enter')
    await fill('QUANTITY', '10')
    await page.press('PREVIEW')
    expect(page.text()).toMatch(/BOUGHT.*L1.*TO ORDER.*L2.*TO STOCK/)
    expect(page.text()).toContain('Stock was not touched')
    expect(sent('fn_export_consumption_build')).toMatchObject({ p_from_stock: false })
    await page.press('TAKE THE REST FROM STOCK')
    await page.press('PREVIEW')
    expect(sent('fn_export_consumption_build')).toMatchObject({ p_from_stock: true })
  })

  it('shows what an export would use before it is frozen', async () => {
    const line = { line_no: 1, depth: 2, item_code: 'YARN', line_role: 'INPUT', net_qty: 4, gross_qty: 5, leaf: false }
    await open(HOME, {
      'rpc.fn_bom_item_search': [{ item_code: 'SHIRT', name: 'Shirt', has_recipe: true }],
      'rpc.fn_export_consumption_build': {
        ...{ item_code: 'SHIRT', qty: 10, uom: 'EA', recipe_id: 1, recipe_version: 2, approval_id: 9 },
        totals_by_item: { YARN: { uom: 'KGM', treatment: null } },
        allocations: [{ line_no: 1, item_code: 'YARN', lot_no: 'L1', qty: 5, customs_regime: 'FREEZONE' }],
        not_in_custody: [{ item_code: 'DYE', qty_not_in_custody: 2 }],
        lines: [{ ...line, losses: [{ loss_class: 'WASTE', loss_pct: 3, qty: 1 }], treatment: { WRITE_OFF: 5 } }],
      },
    })
    await page.press('EXPORT CONSUMPTION (1)')
    expect(page.button('SAVE')?.disabled).toBe(true)
    await fill('EXPORTED GOODS', 'shi')
    await rest(300)
    await key('EXPORTED GOODS', 'ArrowDown')
    await key('EXPORTED GOODS', 'Enter')
    await fill('QUANTITY', '10')
    await page.press('EG-TAD')
    await page.press('PREVIEW')
    expect(page.text()).toContain('CUSTOMS NORM 9')
    expect(page.text()).toContain('DYE: 2')
    expect(page.text()).toContain('SUB-ASSEMBLY')
    const sure = vi.spyOn(window, 'confirm').mockReturnValue(false)
    await page.press('SAVE')
    expect(count('fn_export_consumption_build')).toBe(1)
    sure.mockReturnValue(true)
    await page.press('SAVE')
    expect(count('fn_export_consumption_build')).toBe(2)
  })
})

describe('landed cost', () => {
  const lot = (more: Partial<LotCost> = {}): LotCost => ({
    ...{ item_code: 'YARN', lot_no: 'L1', quantity: 5, uom: 'KGM', received_on: '2026-12-01', origin_country: 'CN' },
    ...{
      net_kg: 5,
      goods: 100,
      charges: [],
      packing: null,
      containers: [],
      duty: null,
      final: true,
      total: 100,
      per_unit: 20,
      ...more,
    },
  })
  const charge = {
    fx_rate: null,
    invoice_ref: null,
    item_code: null,
    note: null,
    reason: null,
    ...{ source: null, also: 0, reversed: false },
  }
  const OFFER: Offer = {
    ...{ price_id: 'p1', charge_code: 'FREIGHT', contract: 'SEA 2026', basis: 'TEU', price: 600, units: 2 },
    ...{ amount: 1200, currency: 'USD', running: false, booked: null, booked_stage: null },
  }
  const FILE: CostFile = {
    ...{ consignment: 'BL-1', currency: 'EGP', recalculate: true, shipments: [], offers: [OFFER], parts: [] },
    lots: [
      lot({
        charges: [
          {
            charge_code: 'FREIGHT',
            estimate: 9,
            actual: 10,
            amount: 10,
            variance: 1,
            treatment: 'STOCK',
            budget: 8,
            stage: 'ACTUAL',
          },
          {
            charge_code: 'VAT',
            estimate: 5,
            actual: null,
            amount: 5,
            variance: null,
            treatment: 'RECOVERABLE',
            budget: null,
            stage: 'ESTIMATE',
          },
        ],
        duty: { state: 'PAID', amount: 7, refunded: 2, refund_due: 1, currency: 'EGP' },
      }),
      lot({ lot_no: 'L2', total: null, per_unit: null, final: false }),
    ],
    charges: [
      {
        ...charge,
        id: 1,
        charge_code: 'FREIGHT',
        stage: 'ACTUAL',
        amount: 10,
        currency: 'EGP',
        charge_date: '2026-12-02',
        lot_no: null,
      },
      {
        ...{ ...charge, id: 2, charge_code: 'VAT', stage: 'ESTIMATE', amount: 5, currency: 'EGP', lot_no: 'L1' },
        ...{ charge_date: '2026-12-02', reversed: true, reason: 'Twice' },
      },
    ],
  }
  const ALEXANDRIA = { code: 'EGALY', name: 'Alexandria' }
  const HOME: Home = {
    ...{ on: true, currency: 'EGP', shipments: [{ id: 's1', reference: 'FOU-1', units: 1 }] },
    types: [
      {
        ...{ charge_code: 'FREIGHT', name: 'Freight', basis: 'VALUE', treatment: 'STOCK', volumetric: null, mix: null },
        ...{
          effective_from: '2026-01-01',
          effective_to: null,
          used: true,
          service: 'SRV-1',
          service_name: 'Sea freight',
        },
      },
    ],
    services: [{ code: 'SRV-1', name: 'Sea freight' }],
    contracts: [{ id: 'c1', name: 'SEA 2026', currency: 'USD', valid_to: null }],
    sizes: [],
    prices: [
      {
        ...{ id: 'p1', contract_id: 'c1', contract: 'SEA 2026', charge_code: 'FREIGHT', basis: 'TEU', price: 600 },
        ...{
          minimum: null,
          port_code: null,
          port_role: 'POD',
          feet: null,
          free_days: null,
          valid_from: null,
          valid_to: null,
          used: null,
          currency: 'USD',
          steps: null,
          step_way: null,
          tax_pct: null,
          ...{ mot_codes: ['OFCL'], freight_code: null, country_code: null, product_code: null },
        },
      },
    ],
    categories: [
      { code: 'OFRT', name: 'Ocean Freight' },
      { code: 'AFRT', name: 'Air Freight' },
      { code: 'DRFT', name: 'Mainland Road Freight' },
    ],
    consignments: [
      {
        consignment: 'BL-1',
        received_on: '2026-12-01',
        lots: 2,
        goods: 200,
        no_value: false,
        charges: 2,
        categories: ['DRFT', 'OFRT'],
        ports: [ALEXANDRIA],
      },
      {
        consignment: 'BL-2',
        received_on: '2026-12-02',
        lots: 1,
        goods: null,
        no_value: true,
        charges: 0,
        categories: ['AFRT'],
        ports: [],
      },
    ],
  }
  const BOX = {
    ...{
      unit_id: 'u1',
      container_no: 'MSCU1',
      size_type: 'CNDYGP-40HC',
      arrived_on: '2026-12-01',
      running: true,
      days: 23,
    },
    ...{ free_days: 10, charged_days: 13, port_charged: 4, amount: null, currency: 'USD' },
  }
  const DAYS = { charge_code: 'FREIGHT', stage: 'ACCRUED', amount: 60, consignments: ['BL-1'], current: false }
  async function open(home: Home | typeof NO = HOME) {
    server = fakeDb({
      'rpc.fn_lcm_home': home,
      'rpc.fn_lcm_file': FILE,
      'rpc.fn_lcm_units': {
        shipment: 's1',
        currency: 'USD',
        units: [BOX],
        unknown: 1,
        totals: [{ currency: 'USD', amount: 90 }],
        booked: DAYS,
      },
    })
    client.db = server.db
    page = await partOf(LandedClient, {})
  }

  it('shows each part of the cost, and no total while a part is missing', async () => {
    await open()
    await page.press('OPEN')
    expect(page.text()).toContain('Difference to the estimate 1.00')
    expect(page.text()).toContain('Comes back, such as a tax')
    expect(page.text()).toContain('Came back 2.00')
    expect(page.text()).toContain('Approved, not received yet 1.00')
    expect(page.text()).toContain('Landed cost of the consignment — EGP')
    expect(page.text()).toContain('Taken backTwice')
    await page.press('DOWNLOAD CSV')
    expect(downloadCsv.mock.lastCall?.[0]).toBe('landed-cost-BL-1')
    await page.press('DIVIDE AGAIN')
    expect(sent('fn_lcm_recalculate')).toEqual({ p_consignment: 'BL-1' })
    await page.press('ALL CONSIGNMENTS')
    expect(page.text()).toContain('LINES OF GOODS')
  })

  it('filters the consignments by master category and port of discharge, also after one was opened', async () => {
    const shown = () => ['BL-1', 'BL-2'].filter(ref => page.text().includes(ref)).join(' ')
    const port = () => page.at.querySelector<HTMLSelectElement>('select[aria-label="Port of discharge"]')!
    await open()
    expect(page.text()).toContain('OFRT Ocean Freight')
    expect([...port().options].map(o => o.text)).toEqual(['All ports of discharge', 'EGALY · Alexandria'])
    await page.press('AFRT')
    expect(shown()).toBe('BL-2')
    await page.type('EGALY', 'select[aria-label="Port of discharge"]')
    expect(page.text()).toContain('No consignment fits this filter.')
    await page.press('DRFT')
    expect(shown()).toBe('BL-1')
    await page.press('OPEN')
    await page.press('ALL CONSIGNMENTS')
    expect(shown()).toBe('BL-1')
    await page.press('All')
    await page.type('', 'select[aria-label="Port of discharge"]')
    expect(shown()).toBe('BL-1 BL-2')
  })

  it('adds a cost in another currency to one lot, and keeps the window when it is refused', async () => {
    await open()
    await page.press('OPEN')
    await page.press('+ ADD COST')
    await fill('KIND OF COST', 'FREIGHT')
    await fill('AMOUNT', '12.5')
    await fill('CURRENCY', 'usd')
    await fill('EXCHANGE RATE', '50')
    await fill('GOODS', 'YARN|L1')
    server.answers['rpc.fn_lcm_charge_save'] = NO
    await page.press('SAVE')
    expect(page.text()).toContain('Not allowed')
    expect(box('AMOUNT').value).toBe('12.5')
    server.answers['rpc.fn_lcm_charge_save'] = 3
    await page.press('SAVE')
    expect(sent('fn_lcm_charge_save')).toMatchObject({
      p: { consignment: 'BL-1', item_code: 'YARN', lot_no: 'L1', currency: 'USD', fx_rate: '50', amount: '12.5' },
    })
    expect(() => box('AMOUNT')).toThrow()
  })

  it('takes a cost back only with a reason', async () => {
    await open()
    await page.press('OPEN')
    await page.press('TAKE BACK')
    expect(page.button('TAKE BACK')?.disabled).toBe(true)
    await page.type('Wrong invoice', '[aria-label=Reason]')
    await page.press('TAKE BACK')
    expect(sent('fn_lcm_charge_reverse')).toEqual({ p_id: 1, p_reason: 'Wrong invoice' })
  })

  it('a consignment that is not there says so instead of loading for ever', async () => {
    await open()
    server.answers['rpc.fn_lcm_file'] = null
    await page.press('OPEN')
    expect(page.text()).toContain('Something went wrong. Please try again.')
    server.answers['rpc.fn_lcm_file'] = FILE
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('ENTERED COSTS')
  })

  it('counts the days of the containers of a shipment', async () => {
    await open()
    await page.press('CONTAINER DAYS')
    expect(page.button('+ CONTAINER')?.disabled).toBe(true)
    await fill('SHIPMENT', 's1')
    expect(page.text()).toContain('Not returned yet')
    expect(page.text()).toContain('not in the total: 1')
    await page.press('EDIT')
    await fill('RETURNED ON', '2026-12-20')
    await fill('PRICE PER DAY', '75')
    await page.press('SAVE')
    expect(sent('fn_lcm_unit_save')).toMatchObject({
      p: { shipment: 's1', id: 'u1', returned_on: '2026-12-20', per_day: '75' },
    })
  })

  it('a shipment without containers says so, and the first one takes the currency of the shipment', async () => {
    await open()
    server.answers['rpc.fn_lcm_units'] = NO
    await page.press('CONTAINER DAYS')
    await fill('SHIPMENT', 's1')
    expect(page.text()).toContain('Not allowed')
    const none = { shipment: 's1', currency: null, units: [], unknown: 0, totals: [], booked: null }
    server.answers['rpc.fn_lcm_units'] = none
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('No containers yet.')
    await page.press('+ CONTAINER')
    await fill('CONTAINER NUMBER', 'MSCU2')
    await fill('SIZE', 'CNDYGP-20ST')
    await fill('ARRIVED ON', '2026-12-01')
    await fill('LEFT THE PORT ON', '2026-12-09')
    await fill('FREE DAYS', '7')
    await fill('CURRENCY', 'usd')
    const back = { ...BOX, size_type: null, arrived_on: null, running: false, ended_on: '2026-12-20', amount: 65 }
    server.answers['rpc.fn_lcm_units'] = {
      ...none,
      currency: 'EGP',
      units: [back, { ...back, unit_id: 'u2', ended_on: null }],
    }
    await page.press('SAVE')
    expect(sent('fn_lcm_unit_save')).toMatchObject({
      p: { shipment: 's1', id: '', container_no: 'MSCU2', left_on: '2026-12-09', free_days: '7', currency: 'USD' },
    })
    expect(page.text()).toContain('65.00 USD')
    expect(page.text()).toContain('2026-12-20')
    expect(page.text()).not.toContain('Not returned yet')
    // nothing is booked yet, and all is in the currency of the organization
    expect(() => box('EXCHANGE RATE')).toThrow()
    expect(page.button('ADD AS COST')?.disabled).toBe(true)
    await fill('KIND OF COST', 'FREIGHT')
    await page.press('BL-2')
    await page.press('BL-1')
    await page.press('BL-2')
    await page.press('ADD AS COST')
    expect(JSON.stringify(sent('fn_lcm_days_save'))).toContain('["BL-1"]')
  })

  it('a kind of cost in use changes only its name and its service; a new one by weight needs its factor', async () => {
    await open()
    await page.press('KINDS OF COST')
    await page.press('EDIT')
    expect(box('CODE').disabled).toBe(true)
    expect(box('DIVIDED BY').disabled).toBe(true)
    expect(page.text()).toContain('only its name and its service can be changed')
    expect(box('SERVICE').disabled).toBe(false)
    expect(box('SERVICE').value).toBe('SRV-1')
    await fill('SERVICE', '')
    await page.press('SAVE')
    expect(sent('fn_lcm_type_save')).toMatchObject({ p: { charge_code: 'FREIGHT', service: '' } })
    await page.press('+ NEW KIND')
    await fill('CODE', 'air')
    await fill('NAME', 'Air freight')
    expect(() => box('KG PER CUBIC METRE')).toThrow()
    await fill('DIVIDED BY', 'CHARGEABLE_WEIGHT')
    await fill('KG PER CUBIC METRE', '167')
    await page.press('SAVE')
    expect(sent('fn_lcm_type_save')).toMatchObject({
      p: { charge_code: 'AIR', volumetric: '167', treatment: 'STOCK', service: '+' },
    })
  })

  it('takes a price of a contract as a planned cost, and says how a lot came', async () => {
    await open()
    await page.press('OPEN')
    expect(page.text()).toContain('1,200.00 USD')
    expect(page.text()).toContain('Budget 8.00')
    await page.press('ADD AS COST')
    expect(sent('fn_lcm_price_use')).toMatchObject({ p: { price_id: 'p1', stage: 'ESTIMATE' } })
    await page.press('PACKING')
    await page.press('+ CONTAINER')
    expect(box('QUANTITY IN IT').value).toBe('5')
    await fill('CONTAINER NUMBER', 'CSQU3054383')
    await fill('SIZE', '40')
    await fill('QUANTITY IN IT', '3')
    expect(page.text()).toContain('Not in a container yet: 2 KGM')
    await page.press('REMOVE')
    await fill('PALLETS', '2')
    await page.press('SAVE')
    expect(sent('fn_lcm_packing_save')).toMatchObject({ p: { lot_no: 'L1', pallets: '2', containers: [] } })
  })

  it('one invoice goes to several consignments, but not when it is for one lot', async () => {
    await open()
    await page.press('OPEN')
    await page.press('+ ADD COST')
    await page.press('BL-2')
    await page.press('SAVE')
    expect(sent('fn_lcm_charge_save')).toMatchObject({ p: { also: ['BL-2'] } })
  })

  it('container days become a cost, and say when it is no longer right', async () => {
    await open()
    await page.press('CONTAINER DAYS')
    await fill('SHIPMENT', 's1')
    expect(page.text()).toContain('The days have changed since')
    await fill('EXCHANGE RATE', '50')
    await page.press('UPDATE COST')
    expect(JSON.stringify(sent('fn_lcm_days_save'))).toContain('"BL-1"')
  })

  it('a price per container day asks for its free days, and can be deleted', async () => {
    await open()
    await page.press('PRICES OF CONTRACTS')
    await page.press('+ NEW PRICE')
    expect(() => box('FREE DAYS')).toThrow()
    await fill('CONTRACT', 'c1')
    await fill('KIND OF COST', 'FREIGHT')
    await fill('PRICE FOR', 'CONTAINER_DAY')
    await fill('PRICE*', '75')
    await fill('FREE DAYS', '10')
    await fill('PORT', 'egaly')
    await page.press('SAVE')
    expect(sent('fn_lcm_price_save')).toMatchObject({
      p: { basis: 'CONTAINER_DAY', free_days: '10', port_code: 'EGALY' },
    })
    await page.press('DELETE')
    expect(JSON.stringify(sent('fn_lcm_price_delete'))).toContain('p1')
  })

  it('a kind of cost can mix ways', async () => {
    await open()
    await page.press('KINDS OF COST')
    await page.press('+ NEW KIND')
    await fill('CODE', 'HAND')
    await fill('DIVIDED BY', 'MIX')
    await fill('WAY 1', 'VALUE')
    await fill('SHARE 1 IN PERCENT', '60')
    await page.press('SAVE')
    const kind = JSON.stringify(sent('fn_lcm_type_save'))
    expect(kind).toContain('60')
  })

  it('a module that is off can be read but not changed', async () => {
    await open({ ...HOME, on: false, consignments: [] })
    expect(page.text()).toContain('This module is switched off for this organization.')
    expect(page.text()).toContain('No received goods yet.')
    await page.press('KINDS OF COST')
    expect(page.button('+ NEW KIND')?.disabled).toBe(true)
    await page.leave()
    await open(NO)
    expect(page.text()).toContain('Not allowed')
    expect(page.text()).not.toContain('switched off')
  })
})
