// Exact answers of the small shared rules: registration, calls to our own routes, texts and values for the page.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { callingCode, phoneLocal } from '@/features/signup/lib/phone'
import type { FormCountry } from '@/features/signup/lib/phone'
import { post } from '@/features/signup/lib/post'
import {
  addedTo,
  EMPTY_ORG,
  FUNCTIONS,
  isEmail,
  isPortalAddress,
  MAX_ORGS,
  newPasswordProblem,
  stepProblem,
  MODULE_GROUPS,
} from '@/features/signup/lib/rules'
import type { OrgForm, PersonForm } from '@/features/signup/lib/rules'
import { blankLine, money, qtyFmt, STATUS, today } from '@/features/orders/lib/ordersShared'
import { cssColor, cssNum } from '@/shared/lib/cssSafe'
import { errorText, escapeHtml, formatSize, todayIso } from '@/shared/lib/format'
import { setOffice } from '@/shared/lib/when'
import { tempPasswordProblem } from '@/shared/lib/password'

// the colours only; the component file itself is not needed here
vi.mock('@/shared/ui/kit', () => ({ C: {} }))

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const country = (code: string, dial: string | null, no_tax = false): FormCountry => ({
  code,
  name: code,
  dial,
  phone_format: null,
  tax_format: null,
  no_tax,
  flag: null,
})

describe('phone', () => {
  it.each([
    ['+20', '+20'],
    ['+1 268', '+1'],
    ['+1,+44', '+1'],
    [null, ''],
  ])('the calling code of %s is %s', (dial, code) => expect(callingCode(country('X', dial))).toBe(code))
  it('takes the calling code off a stored number', () => {
    expect(callingCode(undefined)).toBe('')
    expect(phoneLocal(country('EG', '+20'), '+201001234567')).toBe('1001234567')
    expect(phoneLocal(country('EG', '+20'), '1001234567+20')).toBe('1001234567+20')
    expect(phoneLocal(country('X', null), '+2010')).toBe('+2010')
    expect(phoneLocal(undefined, '+2010')).toBe('+2010')
  })
})

describe('registration', () => {
  it.each([
    ['a@b.co', true],
    ['first.last+x@mail.example.com', true],
    ['a@b.c', false],
    ['a@b', false],
    ['a b@c.co', false],
    ['x a@b.co', false],
    ['a@b.co x', false],
    ['a@b@c.co', false],
    ['a@b.co>', false],
    ['@b.co', false],
    [`${'a'.repeat(195)}@b.co`, true],
    [`${'a'.repeat(196)}@b.co`, false],
  ])('%s is an e-mail address: %s', (v, yes) => expect(isEmail(v)).toBe(yes))
  it.each([
    [' x@Portal.ByKonsol.com ', true],
    ['x@portal.bykonsol.com.example.com', false],
    ['x@portalxbykonsol.com', false],
    ['x@example.com', false],
  ])('%s is an address of the portal: %s', (v, yes) => expect(isPortalAddress(v)).toBe(yes))
  it.each([
    ['abcdefg1', 'abcdefg1', null],
    ['كلمةسرية1', 'كلمةسرية1', null],
    ['abcdef1', 'abcdef1', 'Use at least 8 characters, with letters and numbers'],
    ['abcdefgh', 'abcdefgh', 'Use at least 8 characters, with letters and numbers'],
    ['12345678', '12345678', 'Use at least 8 characters, with letters and numbers'],
    ['abcdefg1', 'abcdefg2', 'The two passwords do not match'],
  ])('password %s and %s: %s', (a, b, problem) => expect(newPasswordProblem(a, b)).toBe(problem))

  const me: PersonForm = { full_name: 'Ann', phone: '100', phone_country: 'EG', requested_role: 'LM' }
  const org = (over: Partial<OrgForm> = {}): OrgForm => ({
    ...EMPTY_ORG,
    organization_name: 'Nile',
    country_code: 'EG',
    tax_id: '100-200',
    ...{ operating_regime: 'MNLD', org_type: 'MFG', legal_structure: 'SAE' },
    ...over,
  })
  const countries = [country('EG', '+20'), country('AE', '+971', true)]
  it.each([
    [{ full_name: ' An ' }, 'Enter your full name'],
    [{ phone_country: '' }, 'Choose the dial prefix of your country'],
    [{ phone: ' ' }, 'Enter your phone number'],
    [{ requested_role: '' }, 'Choose your function'],
  ] as [Partial<PersonForm>, string][])('person with %j: %s', (over, text) => {
    expect(stepProblem(0, { ...me, ...over }, [], countries)).toEqual({ text })
  })
  it('looks at the organizations from the second step', () => {
    expect(stepProblem(0, me, [org({ organization_name: '' })], countries)).toBeNull()
    expect(stepProblem(1, me, [org()], countries)).toBeNull()
    expect(stepProblem(1, me, [org(), org({ organization_name: ' N ', tax_id: '1' })], countries)).toEqual({
      text: 'Enter the organization name',
      org: 1,
    })
  })
  it.each([
    [[org({ organization_name: 'AB' })], null],
    [[org({ country_code: '' })], { text: 'Choose the country', org: 0 }],
    [[org({ tax_id: ' ' })], { text: 'Enter the organization Tax ID', org: 0 }],
    [[org({ tax_id: '', country_code: 'XX' })], { text: 'Enter the organization Tax ID', org: 0 }],
    [[org({ tax_id: '', country_code: 'AE' })], null],
    [
      [org({ tax_id: 'ab-1' }), org({ organization_name: 'Other', tax_id: 'AB 1' })],
      { text: 'The same organization is listed twice', org: 1 },
    ],
    [[org(), org({ country_code: 'AE' })], null],
    [[org({ org_type: '', country_code: 'AE' })], { text: 'Choose the main business', org: 0 }],
    [[org({ legal_structure: '' })], { text: 'Choose the legal structure', org: 0 }],
    [[org({ legal_structure: '', legal_structure_other: 'Branch' })], null],
    [[org({ legal_structure: '', country_code: 'AE' })], null],
    [[org({ operating_regime: '' })], { text: 'Choose the operating regime', org: 0 }],
    [[org({ operating_regime: '', country_code: 'AE' })], null],
    [[org({ operating_regime: 'PUFZ', zone_name: ' ' })], { text: 'Enter the name of the zone', org: 0 }],
    [[org({ operating_regime: 'SPZN', zone_name: 'Golden Triangle' })], null],
    [[org({ operating_regime: 'SCZN', zone_name: '' })], { text: 'Enter the name of the zone', org: 0 }],
    [[org({ operating_regime: 'SCZN', zone_name: 'Ain Sokhna' })], null],
    [
      [org({ tax_id: '', country_code: 'AE' }), org({ tax_id: '', country_code: 'AE', organization_name: ' NILE ' })],
      { text: 'The same organization is listed twice', org: 1 },
    ],
    [
      [org({ tax_id: '', country_code: 'AE' }), org({ tax_id: '', country_code: 'AE', organization_name: 'Other' })],
      null,
    ],
  ] as const)('organizations %#', (orgs, problem) => expect(stepProblem(1, me, [...orgs], countries)).toEqual(problem))
  it('adds what the chosen modules need', () => {
    expect(addedTo([])).toEqual([])
    expect(addedTo(['FIN', 'LOU'])).toEqual([])
    expect(addedTo(['FIN', 'EDF'])).toEqual(['FOU', 'LIN', 'LOU'])
    expect(addedTo(['FIN', 'TAD'])).toEqual(['FOU', 'LIN', 'LOU', 'CST'])
    expect(addedTo(['CST'])).toEqual(['FIN', 'FOU', 'LIN', 'LOU'])
  })
  it('offers the choices the database accepts', () => {
    expect(FUNCTIONS.map(f => f[0])).toEqual(['LD', 'LM'])
    expect(MODULE_GROUPS.map(g => [g.title, ...g.modules.map(m => m[0])])).toEqual([
      ['LOGISTICS MODULES', 'FOU', 'FIN', 'LOU', 'LIN', 'WMS'],
      [
        'CUSTOMS MODULES',
        ...['CST', 'FNL', 'TAD', 'DRW', 'FZN', 'EZN', 'TMP', 'BWH', 'TRN', 'EXF', 'EXT', 'REX', 'RIM'],
      ],
      ['COMPLIANCE MODULES', 'IDA', 'ICA', 'QIZ', 'COO'],
      ['FINANCE MODULES', 'LCM', 'EDF'],
    ])
    expect(new Set([...FUNCTIONS, ...MODULE_GROUPS.flatMap(g => g.modules)].flat()).size).toBe(54)
    expect(Object.values(EMPTY_ORG).join('')).toBe('')
    expect(MAX_ORGS).toBe(20)
  })
})

describe('calls to our own routes', () => {
  const answer = (body: unknown, ok = true) => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => ({ ok, json: async () => body }))
    vi.stubGlobal('fetch', fetch)
    return fetch
  }
  it('sends JSON and passes the answer on', async () => {
    const fetch = answer({ id: 5 })
    expect(await post('/api/x', { a: 1 })).toEqual({ id: 5, ok: true })
    expect(fetch).toHaveBeenCalledWith('/api/x', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{"a":1}',
    })
    await post('/api/x')
    expect(fetch.mock.calls[1][1].body).toBe('{}')
  })
  it.each([
    [{ error: 'no' }, false, { error: 'no', ok: false }],
    [{ ok: true }, false, { ok: false }],
    [{ ok: false }, true, { ok: false }],
    [null, true, { ok: true }],
  ])('answer %j with status ok %s', async (body, ok, out) => {
    answer(body, ok)
    expect(await post('/api/x')).toEqual(out)
  })
  it('says so when there is no connection', async () => {
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('down')))
    expect(await post('/api/x')).toEqual({ ok: false, error: 'No connection. Please try again' })
  })
})

describe('texts and values', () => {
  it('escapes every sign', () => expect(escapeHtml('<a> & <b> &')).toBe('&lt;a&gt; &amp; &lt;b&gt; &amp;'))
  it.each([
    [0, '1 KB'],
    [1535, '1 KB'],
    [1536, '2 KB'],
    [1048576, '1024 KB'],
    [1048577, '1.0 MB'],
    [2621440, '2.5 MB'],
  ])('%i bytes are %s', (n, s) => expect(formatSize(n)).toBe(s))
  it('writes today with two digits', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 0, 5, 0, 30)) // the evening before in UTC
    setOffice('Africa/Cairo')
    expect(todayIso()).toBe('2026-01-05')
    expect(today()).toBe('2026-01-05')
    setOffice(null)
  })
  it.each([
    [new Error('a'), 'a'],
    [{ message: 'b' }, 'b'],
    [{ message: 5 }, '5'],
    ['c', 'c'],
    [null, ''],
    [undefined, ''],
    [0, '0'],
    [{ code: 1 }, '[object Object]'],
  ])('the text of %j is %s', (e, s) => expect(errorText(e)).toBe(s))
  it.each([
    ['#fff', '#fff'],
    [' #A1B2C3D4 ', '#A1B2C3D4'],
    ['rgba(0, 10%, 5 / .5)', 'rgba(0, 10%, 5 / .5)'],
    ['hsl(1,2%,3%)', 'hsl(1,2%,3%)'],
    ['Red', 'Red'],
    ['#ff', 'x'],
    ['#123456789', 'x'],
    ['x #fff', 'x'],
    ['#fff;}', 'x'],
    ['re', 'x'],
    ['red;', 'x'],
    ['a'.repeat(21), 'x'],
    ['url(a)', 'x'],
    ['rgb()', 'x'],
    [undefined, 'x'],
  ])('colour %s becomes %s', (v, out) => expect(cssColor(v, 'x')).toBe(out))
  it.each([
    ['12', 12],
    [0, 0],
    ['1px', 7],
    [Infinity, 7],
  ])('number %s becomes %s', (v, out) => expect(cssNum(v, 7)).toBe(out))
  it.each([
    ['Sommer2026x', true],
    ['Sommer202', false],
    ['sommerzeiten', false],
    ['1234509876', false],
    ...['x123456xyz', 'myPASSWORD1', 'qwertyuiop1', 'ByKonsol2026', 'welcome2026', 'xadministr1'].map(p => [p, false]),
  ] as [string, boolean][])('temporary password %s is good: %s', (p, good) =>
    expect(tempPasswordProblem(p) === null).toBe(good),
  )
  it('shows amounts and orders', () => {
    expect([money(1234.5), money(0.005), qtyFmt(1234.56789), qtyFmt(2)]).toEqual([
      '1,234.50',
      '0.01',
      '1,234.5679',
      '2',
    ])
    expect(blankLine(3)).toEqual({
      line_no: 3,
      item_code: '',
      description_ar: '',
      description_en: '',
      uom: '',
      qty: 0,
      hs_code: '',
      unit_price: 0,
    })
    expect(Object.values(STATUS).map(s => s.label)).toEqual([
      'OPEN',
      'EXTERNAL ORGANIZATION AWAITING APPROVAL',
      'EXTERNAL ORGANIZATION REJECTED',
      'CANCELLED',
    ])
  })
})
