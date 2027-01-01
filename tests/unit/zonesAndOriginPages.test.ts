// @vitest-environment jsdom
// Free and economic zones, proofs of origin and qualified zones as a person uses them.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OriginClient } from '@/features/origin/components/OriginClient'
import type { ExportUse, Home as OriginHome, Proof } from '@/features/origin/lib/origin'
import type { Answer, Check } from '@/features/origin/lib/questions'
import type { AgreementRule, RuleBook } from '@/features/origin/lib/rules'
import { Qiz } from '@/features/qiz/components/Qiz'
import type { Entry, Exception, Home as QizHome, Period as QizPeriod, Product } from '@/features/qiz/lib/qiz'
import { ZonesClient } from '@/features/zones/components/ZonesClient'
import type { Certificate, Home, Period, Rule } from '@/features/zones/lib/zones'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { backend, downloadCsv } = vi.hoisted(() => ({ backend: { is: {} as object }, downloadCsv: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('@/shared/lib/download', () => ({ downloadCsv }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  downloadCsv.mockClear()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T09:00:00Z') })
})
afterEach(async () => {
  await page.leave()
  vi.useRealTimers()
})
const sent = (fn: string) => server.last(`rpc.${fn}`, 'call') as { p: Record<string, unknown> }
const named = (label: string, value: string) => page.type(value, `[aria-label="${label}"]`)
const options = (box: Element) => [...box.querySelectorAll('option')].map(o => o.textContent)
const open = () => !!page.at.querySelector('[role=dialog]')
/** Presses the button of this name in the row that says this. */
const inRow = (says: string, name: string) =>
  act(async () => {
    const row = [...page.at.querySelectorAll('tr')].find(r => r.textContent?.includes(says))
    const button = [...(row?.querySelectorAll('button') ?? [])].find(b => b.textContent === name)
    if (!button) throw new Error(`No "${name}" beside "${says}"`)
    button.click()
  })
const search = async (heading: string, text: string, pick: string) => {
  await page.fill(heading, text)
  await act(() => new Promise(done => setTimeout(done, 270)))
  const hit = [...page.at.querySelectorAll('[role=option]')].find(o => o.textContent?.startsWith(pick))
  await act(async () => void hit?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
}

describe('free and economic zones', () => {
  const period = {
    ...{ id: 'p1', regime: 'FREE_ZONE', first_day: '2026-10-01', last_day: '2026-10-31', status: 'OPEN' },
    ...{ reference: null, note: 'October', prepared_by: 'Mona', closed_by: null, closed_at: null, last: true },
  } as Period
  const closed = {
    ...{ ...period, id: 'p0', regime: 'ECONOMIC_ZONE', status: 'CLOSED', closed_by: 'Omar', closed_at: '2026-11-02' },
    reference: 'Letter 5',
  } as Period
  const line = {
    ...{ item_code: 'YARN', lot_no: 'L1', description: 'Yarn', uom: 'KGM', opening: 0, received: 10, used: 2 },
    ...{ released: 0, destroyed: 0, book: 8, counted: null, reason: null },
  }
  const rule = {
    ...{
      id: 'r1',
      regime: 'ECONOMIC_ZONE',
      jurisdiction: 'EG',
      basis: 'FOREIGN_PARTS',
      with_costs: true,
      capped: true,
    },
    ...{ source_id: 's1', effective_from: '2020-01-01', effective_to: null, note: null, regulation: 'Law 1' },
    ...{ article: '40', verified_on: null, url: null },
  } as Rule
  const money = { foreign_value: 50, local_value: 20, margin: 30, basis: null, customs_basis: 50, duty: 5 }
  const certificate = {
    ...{ id: 'c1', certificate_no: 'CC-1', regime: 'ECONOMIC_ZONE', item_code: 'SHIRT', quantity: 10, uom: 'EA' },
    ...{ made_on: '2026-12-01', currency: 'EGP', manufacturing_cost: 10, operating_cost: 5, selling_price: 100 },
    ...{ rule_id: 'r1', status: 'DRAFT', money: { ...money, duty_product: null } },
    lines: [{ kind: 'FOREIGN', item_code: 'DYE', lot_no: 'USED', quantity: 2, value: 4 }],
    taxes: [
      {
        ...{ place: 1, tax_type: 'EXCISE', base: 'CUSTOMS_VALUE', rate_pct: 4, paper: 'Letter 7' },
        ...{ base_amount: 50, amount: 2 },
      },
    ],
  } as unknown as Certificate
  const HOME: Home = {
    ...{ is_admin: true, on: true, periods: [period, closed], certificates: [certificate], licences: [] },
    unlicensed: [{ regime: 'FREE_ZONE', item_code: 'YARN', lot_no: 'L1', balance: 8, why: 'NO_LICENCE' }],
    rules: [rule],
    sources: [{ id: 's1', module: 'EZN', regulation: 'Law 1', article: '40' }],
    lots: [
      {
        ...{ regime: 'ECONOMIC_ZONE', item_code: 'YARN', lot_no: 'E1', left: 4, uom: 'KGM' },
        ...{ unit_value: 2.5, rate_pct: 10, currency: 'EGP' },
      },
    ],
  }
  const zones = async (home: Partial<Home> = {}, tab = '') => {
    server.answers['rpc.fn_zone_home'] = { ...HOME, ...home }
    page = await partOf(ZonesClient, { zone: 'FREE_ZONE' as const })
    if (tab) await page.press(tab)
  }

  it('says why nothing can be shown, and asks again', async () => {
    server.answers['rpc.fn_zone_home'] = NO
    page = await partOf(ZonesClient, { zone: 'FREE_ZONE' as const })
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_zone_home'] = { ...HOME, periods: [], certificates: [], rules: [], unlicensed: [] }
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('No periods yet.')
    await page.press('COMPONENT CERTIFICATES')
    expect(page.text()).toContain('No certificates yet.')
    await page.press('LICENCES')
    expect(page.text()).toContain('No licences yet.')
    expect(page.text()).not.toContain('GOODS IN A ZONE WITHOUT A LICENCE')
    await page.press('VALUATION RULES')
    expect(page.text()).toContain('No valuation rules yet.')
  })

  it('a new period begins the day after the last one of its regime', async () => {
    await zones()
    await page.press('+ NEW PERIOD')
    expect((page.box('FIRST DAY') as HTMLInputElement).disabled).toBe(true)
    await page.fill('REGIME', 'BONDED')
    expect(page.box('FIRST DAY').value).toBe('')
    await page.fill('FIRST DAY', '2026-12-01')
    await page.fill('LAST DAY', '2026-12-31')
    await page.fill('NOTE', 'First')
    server.answers['rpc.fn_zone_period_save'] = NO
    await page.press('SAVE')
    expect([page.text().includes('Not allowed'), open()]).toEqual([true, true])
    delete server.answers['rpc.fn_zone_period_save']
    await page.press('SAVE')
    expect(open()).toBe(false)
    expect(sent('fn_zone_period_save').p).toMatchObject({ regime: 'BONDED', first_day: '2026-12-01', note: 'First' })
  })

  it('a count that differs asks for its reason, and is saved before the period is closed', async () => {
    server.answers['rpc.fn_zone_period_lines'] = NO
    await zones()
    await page.press('COUNT')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_zone_period_lines'] = [line]
    await page.press('TRY AGAIN')
    const reason = () => page.at.querySelector<HTMLInputElement>('[aria-label="Reason for lot L1"]')
    expect(reason()?.disabled).toBe(true)
    await named('Counted in lot L1', '7.5')
    expect(page.text()).toContain('-0.5')
    expect(page.button('CLOSE PERIOD')?.disabled).toBe(true)
    await named('Reason for lot L1', 'Wet')
    await named('Shortage of lot L1', 'LOSS_REPORT')
    await named('Accepted quantity of lot L1', '0.2')
    await named('Share of loss for lot L1', '3')
    await named('Paper for lot L1', 'ICA-7')
    await page.press('SAVE')
    const paper = { accepted_as: 'LOSS_REPORT', accepted_qty: '0.2', accepted_pct: '3', accepted_ref: 'ICA-7' }
    expect(sent('fn_zone_period_save').p).toEqual({
      ...{ id: 'p1', note: 'October' },
      lines: [{ item_code: 'YARN', lot_no: 'L1', counted: '7.5', reason: 'Wet', ...paper }],
    })
    await page.press('COUNT')
    await page.fill('REFERENCE', 'Letter 6')
    await page.press('CLOSE PERIOD')
    expect(sent('fn_zone_period_close')).toEqual({ p_period: 'p1', p_reference: 'Letter 6' })
    expect(open()).toBe(false)
  })

  it('a closed period is read, downloaded, and opened again only with a reason', async () => {
    server.answers['rpc.fn_zone_period_lines'] = [{ ...line, counted: 7, reason: 'Wet' }]
    await zones()
    await page.press('SHOW')
    expect(page.at.querySelector('[aria-label="Counted in lot L1"]')).toBeNull()
    expect(page.text()).toContain('Wet')
    await page.press('DOWNLOAD')
    expect(downloadCsv.mock.calls[0][0]).toBe('custody-economic_zone-2026-10-31')
    expect(downloadCsv.mock.calls[0][1][0]).toMatchObject({ COUNTED: 7, DIFFERENCE: -1 })
    await page.press('OPEN AGAIN')
    await named('Reason', 'Miscounted')
    await page.press('OPEN AGAIN')
    expect(sent('fn_zone_period_reopen')).toEqual({ p_period: 'p0', p_reason: 'Miscounted' })
    expect(open()).toBe(false)
  })

  it('a certificate takes the value of a foreign part from its import, that of a local part from the person', async () => {
    server.answers['rpc.fn_bom_item_search'] = [{ item_code: 'COAT', name: 'Coat' }]
    await zones({}, 'COMPONENT CERTIFICATES')
    await page.press('+ NEW CERTIFICATE')
    expect(page.text()).toContain('No parts yet.')
    await search('PRODUCT', 'coat', 'COAT')
    await page.fill('CERTIFICATE NUMBER', 'CC-2')
    await page.fill('QUANTITY', '3')
    await page.press('+ FOREIGN PART')
    await page.press('+ LOCAL PART')
    const [first] = page.at.querySelectorAll<HTMLSelectElement>('td select')
    expect(options(first)).toEqual(['Choose a lot', 'YARN · E1 · 4 KGM'])
    await page.type('YARN|E1', 'td select')
    await named('Quantity of the part', '2')
    expect(page.text()).toContain('510REMOVE') // 2 at 2.50, and 10 % duty
    await named('Local part', 'BOX')
    await named('Value of the part', '9')
    await page.press('SAVE')
    expect(sent('fn_zone_certificate_save').p).toMatchObject({
      ...{ certificate_no: 'CC-2', item_code: 'COAT', quantity: '3', made_on: '2026-12-24' },
      lines: [
        { kind: 'FOREIGN', item_code: 'YARN', lot_no: 'E1', quantity: '2' },
        { kind: 'LOCAL', item_code: 'BOX', value: '9' },
      ],
    })
  })

  it('a lot that is used up since stays shown on its certificate; without lots there is no foreign part', async () => {
    await zones({}, 'COMPONENT CERTIFICATES')
    await page.press('EDIT')
    const lot = page.at.querySelector<HTMLSelectElement>('td select')
    expect([lot?.value, lot?.selectedOptions[0]?.textContent]).toEqual(['DYE|USED', 'DYE · USED'])
    await page.press('REMOVE')
    expect(page.text()).toContain('No parts yet.')
    await page.leave()
    await zones({ lots: [] }, 'COMPONENT CERTIFICATES')
    await page.press('EDIT')
    await page.press('REMOVE')
    expect(page.text()).toContain('There are no goods in custody in this zone.')
    expect(page.button('+ FOREIGN PART')?.disabled).toBe(true)
  })

  it('an approval shows the rule behind it, and asks why while the law is not confirmed', async () => {
    await zones({}, 'COMPONENT CERTIFICATES')
    await page.press('APPROVE')
    expect(page.text()).toContain('Law 1 · 40')
    expect(page.text()).toContain('The legal source of this rule is not confirmed.')
    await page.fill('REASON', 'Asked customs')
    await page.press('SAVE')
    expect(sent('fn_zone_certificate_step').p).toMatchObject({ id: 'c1', action: 'APPROVE', note: 'Asked customs' })
  })

  it('taxes beside the duty: each with its rate and its paper, and one that is unknown leaves the sum unknown', async () => {
    await zones({}, 'COMPONENT CERTIFICATES')
    await page.press('EDIT')
    await page.press('+ TAX')
    const [, second] = page.at.querySelectorAll<HTMLSelectElement>('[aria-label="Tax"]')
    second.setAttribute('data-second', '')
    await page.type('VAT', '[data-second]')
    const last = [...page.at.querySelectorAll('tr')].at(-1)!
    last.setAttribute('data-row', '')
    await page.type('WITH_DUTY_AND_TAXES', '[data-row] [aria-label="Worked out on"]')
    await page.type('9', '[data-row] [aria-label="Rate of the tax"]')
    await page.type('Law 5', '[data-row] [aria-label="Law or paper of the rate"]')
    await page.press('SAVE')
    expect(sent('fn_zone_certificate_save').p).toMatchObject({
      taxes: [
        { tax_type: 'EXCISE', base: 'CUSTOMS_VALUE', rate_pct: '4', paper: 'Letter 7' },
        { tax_type: 'VAT', base: 'WITH_DUTY_AND_TAXES', rate_pct: '9', paper: 'Law 5' },
      ],
    })
    await page.leave()
    await zones({}, 'COMPONENT CERTIFICATES')
    await page.press('APPROVE')
    expect(page.text()).toContain('DUTY AND THE TAXES ENTERED7 EGP')
    expect(page.text()).toContain('Letter 7')
    await page.leave()
    const [tax] = certificate.taxes
    await zones(
      { certificates: [{ ...certificate, taxes: [tax, { ...tax, place: 2, amount: null }] }] },
      'COMPONENT CERTIFICATES',
    )
    await page.press('APPROVE')
    expect(page.text()).toContain('DUTY AND THE TAXES ENTERED— EGP')
    await page.leave()
    await zones({ certificates: [{ ...certificate, taxes: [] }] }, 'COMPONENT CERTIFICATES')
    await page.press('APPROVE')
    expect(page.text()).toContain('No taxes beside the duty were entered.')
  })

  it('an approval without a rule says so', async () => {
    await zones({ rules: [] }, 'COMPONENT CERTIFICATES')
    await page.press('APPROVE')
    expect(page.text()).toContain('There is no valuation rule for this regime and day.')
  })

  it('a release names the declaration and its day; sending it back brings the parts back', async () => {
    const approved = { ...certificate, id: 'c2', certificate_no: 'CC-3', status: 'APPROVED' } as Certificate
    const released = { ...approved, id: 'c3', certificate_no: 'CC-4', status: 'RELEASED', release_ref: 'D-9' }
    const list = [approved, { ...released, released_on: '2026-12-20', manufacturing_cost: null } as Certificate]
    await zones({ certificates: list }, 'COMPONENT CERTIFICATES')
    expect(page.text()).toContain('D-9 · 2026-12-20')
    await inRow('CC-3', 'RELEASE FROM CUSTODY')
    await page.fill('CUSTOMS DECLARATION', 'D-10')
    await page.fill('DAY', '2026-12-23')
    await page.press('SAVE')
    expect(sent('fn_zone_certificate_step').p).toMatchObject({
      action: 'RELEASE',
      reference: 'D-10',
      day: '2026-12-23',
    })
    await inRow('CC-4', 'SEND BACK')
    expect(page.text()).toContain('The foreign parts come back into customs custody.')
  })

  it('goods without a licence are listed; a licence names its goods once', async () => {
    server.answers['rpc.fn_bom_item_search'] = [{ item_code: 'YARN', name: 'Yarn' }]
    const licence = {
      ...{ id: 'l1', regime: 'FREE_ZONE', licence_no: 'LIC-1', zone_name: 'Port zone', zone_kind: 'PUBLIC' },
      ...{ activity: 'Dyeing', customs_office: null, valid_from: '2026-01-01', valid_to: '2027-01-10' },
      ...{ document_ref: null, note: null, goods: ['DYE'] },
    } as Home['licences'][number]
    await zones(
      { licences: [licence, { ...licence, id: 'l2', goods: [], valid_to: null, zone_kind: null }] },
      'LICENCES',
    )
    expect(page.text()).toContain('No licence holds today')
    expect(page.text()).toContain('Ends soon')
    expect(page.text()).toContain('Not named')
    await page.press('EDIT')
    await search('ADD GOODS', 'yarn', 'YARN')
    await page.press('DYE ×')
    await page.fill('KIND OF ZONE', 'PRIVATE')
    await page.fill('CUSTOMS OFFICE', 'Suez')
    await page.fill('VALID TO', '2028-01-01')
    await page.press('SAVE')
    expect(sent('fn_zone_licence_save').p).toMatchObject({
      ...{ id: 'l1', goods: ['YARN'], zone_kind: 'PRIVATE', regime: 'FREE_ZONE', customs_office: 'Suez' },
      valid_to: '2028-01-01',
    })
    await page.press('+ NEW LICENCE')
    expect(page.box('LICENCE NUMBER').value).toBe('')
  })

  it('a rule that a certificate used changes only its last day', async () => {
    const used = { ...certificate, status: 'RELEASED' } as Certificate
    await zones({ certificates: [used] }, 'VALUATION RULES')
    await page.press('EDIT')
    expect((page.box('NOTE') as HTMLInputElement).disabled).toBe(true)
    await page.fill('VALID TO', '2026-12-31')
    await page.press('SAVE')
    expect(sent('fn_zone_rule_end')).toEqual({ p_rule: 'r1', p_last_day: '2026-12-31' })
    await page.press('+ NEW RULE')
    await page.fill('LEGAL SOURCE', 's1')
    await page.fill('VALID FROM', '2027-01-01')
    await page.fill('NOTE', 'New law')
    await page.press('The law counts')
    await page.press('Never more')
    await page.fill('DUTY IS WORKED OUT ON', 'PRODUCT_PRICE')
    expect(page.text()).not.toContain('The law counts manufacturing')
    await page.press('SAVE')
    expect(sent('fn_zone_rule_save').p).toMatchObject({ source_id: 's1', capped: true, basis: 'PRODUCT_PRICE', id: '' })
  })
})

describe('proof of origin', () => {
  const sold = {
    consumption_id: 7,
    item_code: 'SHIRT',
    quantity: 10,
    uom: 'EA',
    as_of: '2026-12-01',
    declaration_no: null,
  }
  const proof = {
    ...{
      id: 'o1',
      direction: 'ISSUED',
      kind: 'CERTIFICATE',
      proof_no: 'CO-1',
      scheme_code: 'EUR1',
      origin_country: 'EG',
    },
    ...{ issued_on: '2026-12-01', valid_until: '2027-01-05', status: 'DRAFT', state: 'UNDER_REVIEW', days_left: 12 },
    lines: [{ item_code: 'SHIRT', quantity: 4, uom: 'EA', lot_no: null, consumption_id: 3, determination_id: 1 }],
    ...{ answers: [], checks: [], third_party_invoice: false, triangular_trade: false, issued_afterwards: false },
  } as Partial<Proof> as Proof
  const unsaid = { third_party_invoice: null, triangular_trade: null, issued_afterwards: null }
  const ORIGIN: OriginHome = {
    schemes: [{ scheme_code: 'EUR1', short: 'EU', name: 'Europe', marks: { ...unsaid, triangular_trade: true } }],
    ...{ on: true, exports: [sold as ExportUse] },
    lots: [
      { item_code: 'YARN', lot_no: 'L1', quantity: 5, origin_country: 'CN', origin_basis: 'PAPER', proven: true },
      { item_code: 'DYE', lot_no: 'L2', quantity: 1, origin_country: null, origin_basis: 'NONE', proven: false },
    ],
    proofs: [proof],
  }
  const origin = async (home: Partial<OriginHome> = {}, tab = '') => {
    server.answers['rpc.fn_coo_home'] = { ...ORIGIN, ...home }
    page = await partOf(OriginClient, {})
    if (tab) await page.press(tab)
  }

  const agreed = {
    ...{ scheme_code: 'TR', rule_code: 'CLOTH', hs_prefix: '62', effective_from: '2025-03-11', effective_to: null },
    ...{ protocol_version: 'ORIGINAL', group_code: 'NON_ORIGINATING', measure: 'MAX_PCT', pct: 8, basis: 'VALUE' },
    ...{ rule_set: 'A', requirement: 'Manufacture from yarn', excludes: 'Linings', condition: null },
    ...{ source: 'Note 6.1', provisional: false, hs_digits: null },
  } as AgreementRule
  const later = {
    ...{ ...agreed, rule_code: 'ADDED', protocol_version: null, hs_prefix: '', effective_from: '2027-01-01' },
    ...{ measure: 'MIN_PCT', group_code: 'VALUE_ADDED', basis: 'QUANTITY', provisional: true, source: null },
    ...{ requirement: null, excludes: null, scheme_code: 'GAFTA', hs_digits: 4 },
  } as AgreementRule
  const book: RuleBook = {
    is_admin: true,
    agreements: [
      {
        ...{ scheme_code: 'TR', name: 'Turkey', law: 'Protocol III', url: 'https://example.com', confirmed_on: null },
        ...{ short: 'TUR', marks: { ...unsaid, issued_afterwards: true } },
        countries: [
          {
            ...{ cumulation: 'BILATERAL', protocol_version: null, codes: 'EG TR' },
            ...{ effective_from: '2007-03-01', effective_to: null },
          },
          {
            ...{ cumulation: 'DIAGONAL', protocol_version: 'REVISED', codes: 'DE' },
            ...{ effective_from: '2026-02-26', effective_to: '2027-12-31' },
          },
        ],
      },
      {
        ...{ scheme_code: 'GAFTA', name: 'Arab area', law: null, url: null, confirmed_on: '2026-12-24' },
        ...{ short: 'GAFTA', marks: unsaid, countries: [] },
      },
      {
        ...{ scheme_code: 'UK', short: 'UK', name: 'Kingdom', law: null, url: null, confirmed_on: null },
        ...{ marks: unsaid, countries: [] },
      },
      {
        ...{ scheme_code: 'NONE', short: null, name: 'No rules', law: null, url: null, confirmed_on: null },
        ...{ marks: unsaid, countries: [] },
      },
    ],
    rules: [agreed, later],
  }

  it('the rules of an agreement: version, HS code, limit, days, and whose materials count', async () => {
    server.answers['rpc.fn_coo_rules'] = NO
    await origin({}, 'AGREEMENT RULES')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_coo_rules'] = book
    await page.press('TRY AGAIN')
    for (const says of ['Original rules (2012)', 'Diagonal cumulation', 'EG TR', 'Not in force today', 'All goods'])
      expect(page.text()).toContain(says)
    expect(page.text()).toContain('Work required: Manufacture from yarn')
    expect(page.text()).not.toContain('NONE')
    await page.fill('AGREEMENT', 'GAFTA')
    expect(page.text()).not.toContain('EG TR')
    expect(page.text()).toContain('Rule not confirmed')
  })

  it('a portal admin changes a rule or adds another version beside it', async () => {
    server.answers['rpc.fn_coo_rules'] = book
    await origin({}, 'AGREEMENT RULES')
    await inRow('CLOTH', 'EDIT')
    await page.fill('LIMIT IN %', '9')
    server.answers['rpc.fn_coo_rule_save'] = NO
    await page.press('SAVE')
    expect([page.text().includes('Not allowed'), open()]).toEqual([true, true])
    await page.press('CANCEL')
    delete server.answers['rpc.fn_coo_rule_save']
    await inRow('CLOTH', 'COPY')
    expect([page.box('VALID FROM').value, page.box('WHERE IT WAS READ').value]).toEqual(['', ''])
    await page.fill('CODE', 'cloth_2023')
    await page.fill('VERSION OF THE RULES', 'REVISED')
    await page.fill('LIMIT IN %', '15')
    await page.fill('VALID FROM', '2026-02-26')
    await page.fill('WHERE IT WAS READ', 'Letter 1')
    await page.press('SAVE')
    expect(open()).toBe(false)
    expect(sent('fn_coo_rule_save').p).toMatchObject({
      ...{ copy: true, provisional: true, rule_code: 'CLOTH_2023', pct: '15', protocol_version: 'REVISED' },
      key: { scheme_code: 'TR', rule_code: 'CLOTH', hs_prefix: '62', effective_from: '2025-03-11' },
    })
  })

  it('a portal admin says which marks an agreement accepts, and writes its first rule', async () => {
    server.answers['rpc.fn_coo_rules'] = book
    await origin({}, 'AGREEMENT RULES')
    expect(page.text()).toContain('The certificate was issued after the export: Accepted')
    expect(page.text()).toContain('Only material of the same heading (4 digits)')
    await page.fill('AGREEMENT', 'UK')
    expect(page.text()).toContain('No rule yet, so the app never says that goods qualify.')
    await page.press('CHANGE WHAT IS ACCEPTED')
    await page.fill('The invoice was written by another company', 'false')
    await page.press('SAVE')
    expect(sent('fn_coo_agreement_save').p).toEqual({
      ...{ scheme_code: 'UK', third_party_invoice: 'false', triangular_trade: '', issued_afterwards: '' },
    })
    await page.press('+ NEW RULE')
    await page.fill('CODE', 'first')
    await page.fill('LIMIT IN %', '40')
    await page.fill('WHICH FOREIGN MATERIAL COUNTS', '2')
    await page.fill('VALID FROM', '2027-01-01')
    await page.fill('WHERE IT WAS READ', 'Annex II')
    await page.press('SAVE')
    expect(sent('fn_coo_rule_save').p).toMatchObject({
      ...{ key: { scheme_code: 'UK', rule_code: '' }, rule_code: 'FIRST', hs_digits: '2', provisional: true },
    })
  })

  const good = { ...proof, id: 'o2', proof_no: 'CO-9', status: 'CONFIRMED', state: 'QUALIFIED' } as Proof
  const said = {
    ...{ topic: 'DIRECT_TRANSPORT', answer: 'YES', paper: 'BL-7', note: null, answered_on: '2026-12-20' },
    by_name: 'Mona',
  } as Answer
  const asked = {
    ...{ id: 'c1', asked_on: '2026-12-10', asked_by: 'Customs of Italy', reference: 'IT-5', last_day: '2027-02-10' },
    ...{ note: null, answered_on: null, answer: null, answer_ref: null, answer_note: null },
  } as Check

  it('a person answers what the app cannot see: a yes with a paper, a no with a reason', async () => {
    await origin({ proofs: [{ ...good, answers: [said] }] })
    await page.press('QUESTIONS 1/4')
    expect(page.text()).toContain('BL-7 · Mona · 2026-12-20')
    expect(page.button('SAVE ANSWER')?.disabled).toBe(true)
    await page.fill('ANSWER', 'YES')
    await page.fill('REASON', 'Grown here')
    expect(page.button('SAVE ANSWER')?.disabled).toBe(true)
    await page.fill('PAPER', 'Farm letter')
    server.answers['rpc.fn_coo_answer_save'] = NO
    await page.press('SAVE ANSWER')
    expect(page.box('PAPER').value).toBe('Farm letter')
    delete server.answers['rpc.fn_coo_answer_save']
    await page.press('SAVE ANSWER')
    expect(sent('fn_coo_answer_save').p).toEqual({
      ...{ proof_id: 'o2', topic: 'WHOLLY_OBTAINED', answer: 'YES', paper: 'Farm letter', note: 'Grown here' },
    })
    expect(page.box('PAPER').value).toBe('')
  })

  it('an authority asks about a proof, and its answer is written down', async () => {
    await origin({ proofs: [good] })
    await page.press('QUESTIONS 0/4')
    expect(page.text()).toContain('No authority has asked about this proof.')
    await page.press('+ NEW CHECK')
    await page.fill('WHO ASKED', 'Customs of Italy')
    await page.fill('NUMBER OF THE LETTER', 'IT-5')
    await page.fill('LAST DAY FOR THE ANSWER', '2027-02-10')
    server.answers['rpc.fn_coo_home'] = { ...ORIGIN, proofs: [{ ...good, checks: [asked] }] }
    const saves = [...page.at.querySelectorAll('button')].filter(b => b.textContent === 'SAVE')
    await act(async () => saves.at(-1)?.click())
    expect(sent('fn_coo_check_save').p).toMatchObject({
      ...{ id: '', proof_id: 'o2', asked_by: 'Customs of Italy', reference: 'IT-5', asked_on: '2026-12-24' },
    })
    expect(page.text()).toContain('The authority waits for an answer')
    // one check at a time
    expect(page.button('+ NEW CHECK')).toBeUndefined()
    await inRow('IT-5', 'EDIT')
    expect(page.text()).toContain('EDIT CHECK')
    await page.press('CANCEL')
  })

  it('the answer of the authority, and a proof that has ended asks nothing more', async () => {
    await origin({ proofs: [{ ...good, checks: [asked] }] })
    await page.press('QUESTIONS 0/4')
    await page.press('ENTER THE ANSWER')
    const dialog = [...page.at.querySelectorAll('[role=dialog]')].at(-1)!
    const last = async (what: string, value: string) => {
      const box = [...dialog.querySelectorAll<HTMLInputElement>(what)][0]!
      await page.type(value, `[aria-labelledby="${box.getAttribute('aria-labelledby')}"]`)
    }
    await last('select', 'NOT_CONFIRMED')
    await page.fill('REFERENCE OF THE ANSWER', 'IT-6')
    const save = [...dialog.querySelectorAll('button')].find(b => b.textContent === 'SAVE')
    await act(async () => save?.click())
    expect(sent('fn_coo_check_answer').p).toMatchObject({
      ...{ id: 'c1', answer: 'NOT_CONFIRMED', answer_ref: 'IT-6', answered_on: '2026-12-24' },
    })
    await page.leave()
    const answered = { ...asked, answered_on: '2026-12-22', answer: 'CONFIRMED', answer_ref: 'IT-7' } as Check
    await origin({ proofs: [{ ...good, status: 'REVOKED', state: 'REVOKED', checks: [answered] }] })
    await page.press('QUESTIONS 0/4')
    expect(page.text()).toContain('IT-7 · 2026-12-22')
    expect(page.button('SAVE ANSWER')).toBeUndefined()
  })

  it('a certificate with another company on its invoice names it, and shows what the agreement says', async () => {
    await origin()
    await page.press('EDIT')
    await page.press('The goods were sold through a third country')
    expect(page.text()).toContain('Accepted')
    await page.press('The invoice was written by another company')
    expect(page.text()).toContain('Not confirmed')
    await page.fill('COMPANY THAT WROTE THE INVOICE', 'Trader in Dubai')
    await page.press('SAVE')
    expect(sent('fn_coo_proof_save').p).toMatchObject({
      ...{ third_party_invoice: true, third_party: 'Trader in Dubai', triangular_trade: true },
    })
  })

  it('a manager reads the rules without buttons; an empty book says so', async () => {
    server.answers['rpc.fn_coo_rules'] = { ...book, is_admin: false }
    await origin({}, 'AGREEMENT RULES')
    expect(page.button('EDIT')).toBeFalsy()
    await page.press('PROOFS')
    server.answers['rpc.fn_coo_rules'] = { is_admin: false, agreements: [], rules: [] }
    await page.press('AGREEMENT RULES')
    expect(page.text()).toContain('No rules yet.')
  })

  it('says why nothing can be shown; without the module nothing is added', async () => {
    server.answers['rpc.fn_coo_home'] = NO
    page = await partOf(OriginClient, {})
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_coo_home'] = { on: false, schemes: [], exports: [], lots: [], proofs: [] }
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('This module is switched off for this organization.')
    expect(page.button('+ NEW PROOF')?.disabled).toBe(true)
    await page.press('COMPARE AGREEMENTS')
    expect(page.text()).toContain('No exports have been written off yet.')
    await page.press('RECEIVED GOODS')
    expect(page.text()).toContain('No received goods yet.')
  })

  it('an issued proof under an agreement needs the ex-works value of each line', async () => {
    await origin()
    await page.press('+ NEW PROOF')
    await page.fill('PROOF NUMBER', 'CO-2')
    await page.fill('KIND OF PROOF', 'ORIGIN_DECLARATION')
    await page.fill('COUNTRY OF ORIGIN', 'eg')
    await page.press('+ LINE OF GOODS')
    expect(page.at.querySelector('[aria-label="Ex-works value"]')).toBeNull()
    await page.fill('TRADE AGREEMENT', 'EUR1')
    await page.type('7', 'td select')
    await named('Quantity on the proof', '10')
    await named('Ex-works value', '900')
    server.answers['rpc.fn_coo_proof_save'] = NO
    await page.press('SAVE')
    expect([page.text().includes('Not allowed'), open()]).toEqual([true, true])
    delete server.answers['rpc.fn_coo_proof_save']
    await page.press('SAVE')
    expect(sent('fn_coo_proof_save').p).toMatchObject({
      ...{ proof_no: 'CO-2', kind: 'ORIGIN_DECLARATION', origin_country: 'EG', issued_on: '2026-12-24' },
      lines: [{ consumption_id: '7', quantity: '10', ex_works: '900' }],
    })
  })

  it('a received proof names lots; a change of direction starts without lines', async () => {
    await origin()
    await page.press('EDIT')
    const line = page.at.querySelector<HTMLSelectElement>('td select')
    // an export that is no longer in the list of the newest ones is still the one of this proof
    expect([line?.value, line?.selectedOptions[0]?.textContent]).toEqual(['3', 'SHIRT'])
    await page.fill('DIRECTION', 'RECEIVED')
    expect(page.text()).toContain('No goods yet.')
    await page.press('+ LINE OF GOODS')
    await page.press('+ LINE OF GOODS')
    await page.press('REMOVE')
    await page.type('DYE|L2', 'td select')
    await named('Quantity on the proof', '1')
    await page.press('SAVE')
    expect(sent('fn_coo_proof_save').p).toMatchObject({
      ...{ id: 'o1', direction: 'RECEIVED' },
      lines: [{ item_code: 'DYE', lot_no: 'L2', quantity: '1' }],
    })
  })

  it('each step asks for what it needs; a proof is replaced by a new one', async () => {
    const good = {
      ...{ ...proof, id: 'o2', proof_no: 'CO-9', status: 'CONFIRMED', state: 'QUALIFIED', replaces_no: 'CO-0' },
      verified_ref: 'V-1',
    } as Proof
    const plain = {
      ...good,
      id: 'o3',
      proof_no: 'CO-8',
      scheme_code: null,
      days_left: null,
      status: 'SUSPENDED',
    } as Proof
    await origin({ proofs: [proof, good, plain] })
    expect(page.text()).toContain('CO-9 (2027-01-05)')
    expect(page.text()).toContain('Without preference')
    await inRow('CO-1', 'CONFIRM')
    expect(page.text()).toContain('You confirm that you compared the paper with this record.')
    await page.press('SAVE')
    expect(sent('fn_coo_proof_step').p).toEqual({ id: 'o1', action: 'CONFIRM', note: '' })
    await inRow('CO-9', 'AUTHORITY ANSWERED')
    await page.fill('REFERENCE OF THE ANSWER', 'V-2')
    await page.press('SAVE')
    expect(sent('fn_coo_proof_step').p).toEqual({ id: 'o2', action: 'VERIFY', reference: 'V-2' })
    await inRow('CO-8', 'RESUME')
    await page.fill('REASON', 'Cleared')
    await page.press('SAVE')
    expect(sent('fn_coo_proof_step').p).toEqual({ id: 'o3', action: 'RESUME', note: 'Cleared' })
    await inRow('CO-9', 'REPLACE')
    await page.fill('PROOF NUMBER', 'CO-10')
    await page.press('SAVE')
    expect(sent('fn_coo_proof_save').p).toMatchObject({ id: '', proof_no: 'CO-10', replaces_id: 'o2', valid_until: '' })
    await page.press('DOWNLOAD CSV')
    expect(downloadCsv.mock.calls[0][1]).toHaveLength(3)
  })

  it('compares an export under every agreement; an answer never stands beside another question', async () => {
    const rule = { rule_set: 'A', rule_code: 'R1', group_code: 'NON_ORIGINATING', measure: 'MAX_PCT', actual_pct: 50 }
    const answer = {
      unknown: [{ item_code: 'DYE', lot_no: 'L2', qty: 1 }],
      agreements: [
        {
          ...{ scheme_code: 'EUR1', name: 'Europe', state: 'NOT_QUALIFIED' },
          rules: [
            { ...rule, threshold: 40, passed: false, provisional: true },
            {
              ...rule,
              rule_set: 'B',
              rule_code: 'R2',
              group_code: 'OTHER',
              measure: 'MIN_PCT',
              threshold: 20,
              passed: true,
            },
            { ...rule, rule_set: '*', rule_code: 'R3', group_code: 'FREE_ZONE', measure: 'EQUALS', passed: true },
          ],
        },
        {
          scheme_code: 'AFR',
          name: 'Africa',
          state: 'NOT_ASSESSED',
          why: 'No rule for these goods',
          rules: [],
          source: { law: 'Annex 2 · 6', url: 'https://example.com/a', confirmed_on: null },
        },
      ],
    }
    await origin({}, 'COMPARE AGREEMENTS')
    expect(page.button('COMPARE')?.disabled).toBe(true)
    await page.fill('EXPORT', '7')
    await page.fill('EX-WORKS VALUE', '900')
    server.answers['rpc.fn_coo_compare'] = NO
    await page.press('COMPARE')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_coo_compare'] = answer
    await page.press('COMPARE')
    expect(sent('fn_coo_compare')).toEqual({ p_consumption: 7, p_ex_works: 900 })
    for (const said of [
      'at most 40 %',
      'at least 20 %',
      'One of these rules is enough',
      'No rule for these goods',
      'DYE · L2',
      'Annex 2 · 6',
      'Not confirmed',
      'No source found',
    ])
      expect(page.text()).toContain(said)
    await page.fill('EX-WORKS VALUE', '800')
    expect(page.text()).not.toContain('Europe')

    // the value is changed while the answer is still on its way
    let come = (_: unknown) => {}
    server.db.rpc = () => new Promise(done => (come = data => done({ data, error: null }))) as never
    await page.press('COMPARE')
    await page.fill('EX-WORKS VALUE', '700')
    await act(async () => come(answer))
    expect(page.text()).not.toContain('Europe')
  })

  it('shows which goods have a paper', async () => {
    await origin({}, 'RECEIVED GOODS')
    expect(page.text()).toContain('Proof on file')
    expect(page.text()).toContain('Unknown')
  })
})

describe('qualified zones', () => {
  const result = {
    ...{ rule_code: 'ISRAELI_CONTENT', counts: ['ISRAEL'], min_pct: 10.5, counted: 5, open: 1, needed: 10.5 },
    ...{ difference: -5.5, share: 5, base: 100, state: 'NOT_MET' },
  }
  const period = {
    ...{
      id: 'q1',
      facility_id: 'f1',
      facility: 'Mill',
      first_day: '2026-10-01',
      last_day: '2026-12-31',
      currency: 'USD',
    },
    ...{ status: 'OPEN', note: 'Buy more', days_left: 7 },
    ...{ method: 'EXPORT_VALUE', production_cost: null, production_cost_ref: null },
    result: { exports: 100, exports_outside: 2, inputs_unproven: 0, rules: [result], state: 'NOT_MET' },
  } as QizPeriod
  const sale = {
    ...{ id: 'e1', kind: 'EXPORT', content: null, day: '2026-11-01', partner: 'Shop', document_ref: 'INV-1' },
    ...{ amount: 90, currency: 'EUR', fx_rate: 1.1, value: 99, state: 'DOES_NOT_COUNT', missing: ['TRANSPORT'] },
    declaration_line_id: 'old',
  } as Entry
  const QIZ: QizHome = {
    ...{ on: true, is_admin: true, sources: [{ id: 's1', name: 'Protocol' }], periods: [period] },
    facilities: [{ id: 'f1', name: 'Mill', state: 'QUALIFIED' } as QizHome['facilities'][number]],
    rules: [
      {
        ...{ id: 'r1', rule_code: 'ISRAELI_CONTENT', counts: ['ISRAEL'], min_pct: 10.5, source_id: 's1' },
        ...{ source: 'Protocol', url: 'https://example.org', verified_on: null, effective_from: '2005-01-01' },
        ...{ effective_to: null, note: null, method: 'ALL' },
      },
    ],
    ...{ products: [], addresses: [], exceptions: [] },
    exports: [
      { id: 'x1', declaration_no: 'ECD-1', item_code: 'SHIRT', day: '2026-11-05', amount: 40, currency: 'USD' },
    ],
  }
  const made = {
    ...{ id: 'a1', facility_id: 'f1', address: 'Plot 5', approval_ref: 'AP-1', approved_on: '2026-01-01' },
    ...{ ended_on: null, note: null },
  }
  const shirt: Product = {
    ...{ id: 'g1', item_code: 'SHIRT', basis: 'Letter 9', valid_from: '2026-01-01', valid_to: null, note: null },
  }
  const qiz = async (home: Partial<QizHome> = {}, entries: unknown = [sale]) => {
    server.answers['rpc.fn_qiz_home'] = { ...QIZ, ...home }
    server.answers['rpc.fn_qiz_entries'] = entries
    page = await partOf(Qiz, {})
  }

  it('says why nothing can be shown; a module that is off is only read', async () => {
    server.answers['rpc.fn_qiz_home'] = NO
    page = await partOf(Qiz, {})
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_qiz_home'] = { ...QIZ, on: false, facilities: [], rules: [], periods: [] }
    await page.press('TRY AGAIN')
    for (const said of ['switched off', 'No periods yet.']) expect(page.text()).toContain(said)
    expect(page.button('+ NEW PERIOD')?.disabled).toBe(true)
    await page.press('FACTORIES AND ADDRESSES')
    for (const said of ['No factories yet.', 'No production addresses yet.']) expect(page.text()).toContain(said)
    await page.press('REQUIRED SHARES')
    expect(page.text()).toContain('No rules yet.')
    await page.press('ELIGIBLE PRODUCTS')
    expect(page.text()).toContain('No eligible products yet.')
    await page.press('EXCEPTIONS (0)')
    expect(page.text()).toContain('Nothing stands in the way.')
  })

  it('a factory, a rule and a period are entered in their windows', async () => {
    await qiz()
    expect(page.text()).toContain('7 days left to correct it')
    await page.press('FACTORIES AND ADDRESSES')
    await page.press('+ NEW FACTORY')
    await page.fill('NAME', 'Second mill')
    await page.fill('VALID FROM', '2026-01-01')
    await page.press('SAVE')
    expect(sent('fn_qiz_facility_save').p).toMatchObject({ id: '', name: 'Second mill', valid_from: '2026-01-01' })
    await page.press('REQUIRED SHARES')
    await page.press('+ NEW RULE')
    await page.fill('CODE', 'local')
    await page.fill('AT LEAST', '35')
    await page.fill('SHARE OF WHAT', 'PRODUCTION_COST')
    await page.fill('LEGAL SOURCE', 's1')
    await page.press('Egyptian content')
    await page.press('Israeli content')
    await page.press('Egyptian content')
    await page.press('SAVE')
    expect(sent('fn_qiz_rule_save').p).toMatchObject({ rule_code: 'LOCAL', min_pct: '35', counts: ['ISRAEL'] })
    expect(sent('fn_qiz_rule_save').p).toMatchObject({ method: 'PRODUCTION_COST' })
    await page.press('PERIODS')
    await page.press('+ NEW PERIOD')
    expect(page.box('FIRST DAY').value).toBe('2027-01-01')
    await page.fill('LAST DAY', '2027-03-31')
    await page.fill('CURRENCY', 'eur')
    await page.press('SAVE')
    expect(sent('fn_qiz_period_save').p).toMatchObject({ facility_id: 'f1', currency: 'EUR', last_day: '2027-03-31' })
  })

  it('an export is filled in from its declaration, content needs its supplier', async () => {
    await qiz({}, NO)
    await page.press('SHOW')
    expect(page.text()).toContain('Exports lie outside the days')
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_qiz_entries'] = []
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('Nothing entered yet.')
    await page.press('+ EXPORT')
    await page.fill('EXPORT DECLARATION', 'x1')
    expect(page.box('AMOUNT').value).toBe('40')
    await page.fill('BUYER', 'Shop')
    await page.press('The goods went')
    await page.press('SAVE')
    expect(sent('fn_qiz_entry_save').p).toMatchObject({
      ...{ kind: 'EXPORT', declaration_line_id: 'x1', day: '2026-11-05', partner: 'Shop', direct_shipment: 'true' },
      period_id: 'q1',
    })
    await page.press('+ CONTENT')
    await page.fill('WHICH CONTENT', 'ISRAEL')
    await page.fill('CURRENCY', 'ils')
    await page.fill('EXCHANGE RATE', '0.27')
    await page.fill('SUPPLIER', 'Zip')
    await page.press('SAVE')
    expect(sent('fn_qiz_entry_save').p).toMatchObject({ content: 'ISRAEL', currency: 'ILS', fx_rate: '0.27' })
  })

  it('an export has five questions, each with its own answer and what it stands on', async () => {
    const checks = [{ topic: 'ORIGIN', answer: 'YES', basis: 'EUR-1', answered_on: '2026-11-02', by: 'Mona' }]
    const route = { declaration_no: 'ECD-1', pof: 'Cairo', pol: 'Alexandria', pod: null }
    await qiz({}, [{ ...sale, checks, route }])
    await page.press('SHOW')
    await page.press('QUESTIONS 1/5')
    const shown = () => document.body.textContent
    for (const word of ['EUR-1 · Mona · 2026-11-02', 'Is the customs value right?', 'No answer yet', 'Alexandria'])
      expect(shown()).toContain(word)
    expect(shown()).not.toContain('PORT OF DISCHARGE')
    await page.fill('ANSWER', 'NO')
    await page.fill('WHAT IT STANDS ON', 'Another exporter')
    await page.press('SAVE ANSWER')
    expect(sent('fn_qiz_check_save').p).toEqual({
      ...{ entry_id: 'e1', topic: 'ORIGIN', answer: 'NO', basis: 'Another exporter' },
    })
    await page.press('CLOSE')
    expect(shown()).not.toContain('No answer yet')
  })

  it('an entry keeps the declaration it was made from, and can be removed', async () => {
    await qiz()
    await page.press('SHOW')
    expect(page.text()).toContain('90.00 EUR')
    expect(page.text()).toContain('Transport document')
    await page.press('EDIT')
    expect((page.box('EXPORT DECLARATION') as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('INV-1')
    await page.press('REMOVE')
    expect(sent('fn_qiz_entry_remove')).toEqual({ p_id: 'e1' })
    await page.press('DOWNLOAD')
    expect(downloadCsv.mock.calls[0][1]).toHaveLength(2)
    await page.press('ALL PERIODS')
    expect(page.button('+ NEW PERIOD')).toBeTruthy()
  })

  it('a period that fails is closed only with a word on what is done', async () => {
    await qiz({ periods: [{ ...period, days_left: -1 }] })
    await page.press('SHOW')
    expect(page.button('CLOSE PERIOD')?.disabled).toBe(true)
    await named('What is done about it', 'Told the zone')
    server.answers['rpc.fn_qiz_period_close'] = NO
    await page.press('CLOSE PERIOD')
    expect(page.text()).toContain('Not allowed')
    expect(sent('fn_qiz_period_close')).toEqual({ p_period: 'q1', p_note: 'Told the zone' })
  })

  it('a closed period is opened again with a reason', async () => {
    await qiz({ periods: [{ ...period, status: 'CLOSED', result: { ...period.result, rules: [] } }] })
    await page.press('SHOW')
    expect(page.text()).toContain('No rule holds on the last day of this period.')
    await page.press('OPEN AGAIN')
    await named('Reason', 'A late invoice')
    await page.press('OPEN AGAIN')
    expect(sent('fn_qiz_period_reopen')).toEqual({ p_period: 'q1', p_reason: 'A late invoice' })
    expect(page.button('+ EXPORT')).toBeUndefined()
  })

  it('a product and an approved address are entered, and the export names both', async () => {
    server.answers['rpc.fn_goods_search'] = [{ item_code: 'SHIRT', item_desc_en: 'Shirt' }]
    await qiz({ addresses: [made], products: [shirt] })
    await page.press('ELIGIBLE PRODUCTS')
    expect(page.text()).toContain('Letter 9')
    await inRow('SHIRT', 'EDIT')
    await page.fill('VALID TO', '2027-12-31')
    await page.press('SAVE')
    expect(sent('fn_qiz_product_save').p).toMatchObject({ id: 'g1', item_code: 'SHIRT', valid_to: '2027-12-31' })
    await page.press('+ NEW PRODUCT')
    await page.fill('WHY IT IS ELIGIBLE', 'Letter 10')
    await page.press('CANCEL')
    await page.press('FACTORIES AND ADDRESSES')
    await inRow('Plot 5', 'EDIT')
    expect((page.box('FACTORY') as HTMLSelectElement).disabled).toBe(true)
    await page.press('CANCEL')
    await page.press('+ NEW ADDRESS')
    await page.fill('ADDRESS', 'Plot 6')
    await page.fill('NUMBER OF THE APPROVAL', 'AP-2')
    await page.fill('APPROVED ON', '2026-06-01')
    await page.press('SAVE')
    expect(sent('fn_qiz_address_save').p).toMatchObject({ facility_id: 'f1', address: 'Plot 6', approval_ref: 'AP-2' })
    await page.press('PERIODS')
    await page.press('SHOW')
    await page.press('+ EXPORT')
    await page.fill('EXPORT DECLARATION', 'x1')
    await page.fill('MADE AT', 'a1')
    await page.fill('DECLARATION OF THE MANUFACTURER', 'DM-1')
    await page.fill('DAY OF THIS DECLARATION', '2026-11-01')
    await page.press('SAVE')
    expect(sent('fn_qiz_entry_save').p).toMatchObject({
      ...{ item_code: 'SHIRT', address_id: 'a1', maker_ref: 'DM-1', maker_on: '2026-11-01' },
    })
  })

  it('the invoices between the factory and the importer follow one another', async () => {
    const first = { step: 1, seller: 'Mill', buyer: 'Trader', invoice_no: 'F-1', day: '2026-11-01' }
    await qiz({}, [{ ...sale, invoices: [{ ...first, amount: 80, currency: 'USD' }] }])
    await page.press('SHOW')
    await page.press('INVOICES 1')
    await page.press('+ INVOICE')
    const sellers = () => page.at.querySelectorAll<HTMLInputElement>('[aria-label="Seller"]')
    expect(sellers()[1]?.value).toBe('Trader')
    await page.type('Somebody', 'tr:nth-child(2) [aria-label="Seller"]')
    expect(page.text()).toContain('did not buy the goods before: 2')
    await page.type('trader ', 'tr:nth-child(2) [aria-label="Seller"]')
    expect(page.text()).not.toContain('did not buy the goods before')
    await page.type('eur', 'tr:nth-child(2) [aria-label="Currency"]')
    await page.press('SAVE')
    expect(sent('fn_qiz_invoices_save').p).toMatchObject({
      ...{ entry_id: 'e1', invoices: [{ invoice_no: 'F-1', amount: '80' }, { currency: 'EUR' }] },
    })
    await page.press('INVOICES 1')
    await page.press('REMOVE')
    expect(page.text()).toContain('No invoices yet.')
  })

  it('one list shows what stands in the way, and leads to its period', async () => {
    const about = { period_id: 'q1', facility: 'Mill', first_day: '2026-10-01', last_day: '2026-12-31' }
    const invoice = { ...about, document_ref: 'INV-1', day: '2026-11-01' }
    const exceptions: Exception[] = [
      { ...about, kind: 'PERIOD_NOT_MET', document_ref: null, day: null },
      { ...invoice, kind: 'PRODUCT' },
      { ...invoice, kind: 'CHAIN' },
    ]
    await qiz({ exceptions })
    await page.press('EXCEPTIONS (3)')
    for (const said of ['Whole period', 'INV-1 · 2026-11-01', 'Product in the list of eligible products'])
      expect(page.text()).toContain(said)
    await page.press('DOWNLOAD CSV')
    expect(downloadCsv.mock.calls[0]?.[1]).toHaveLength(3)
    await page.press('SHOW')
    expect(page.button('+ EXPORT')).toBeTruthy()
  })

  it('a period by the cost of production needs the cost and its paper', async () => {
    const cost = { method: 'PRODUCTION_COST', production_cost: 1000, production_cost_ref: 'Book 4' } as const
    const open = { ...result, base: null, needed: null, difference: null, share: null, state: 'COST_MISSING' }
    await qiz({ periods: [{ ...period, ...cost, result: { ...period.result, rules: [open], state: 'COST_MISSING' } }] })
    await page.press('SHOW')
    expect(page.text()).toContain('1,000.00 USD · Book 4')
    expect(page.text()).toContain('Cost of production is missing')
    await page.press('EDIT PERIOD')
    await page.fill('COST OF PRODUCTION', '1200')
    await page.fill('PAPER THAT SHOWS THE COST', 'Book 5')
    await page.press('SAVE')
    expect(sent('fn_qiz_period_save').p).toMatchObject({
      ...{ id: 'q1', method: 'PRODUCTION_COST', production_cost: '1200', production_cost_ref: 'Book 5' },
    })
  })
})
