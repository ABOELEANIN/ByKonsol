// @vitest-environment jsdom
// Picking from a table, price lists, e-mails of a shipment, the register, steps of a template, the signature under a stamp,
// the cost of AI, WhatsApp of a person, calls to data services, and the paper of a document.
import { act, type FunctionComponent } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({
  usePathname: () => '/',
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
import { renderDocument, withDefaults, type DocSettings } from '@/features/documents/lib/doc-letterhead'
import { Signature } from '@/features/documents/components/letterhead/Signature'
import { AiSpending } from '@/features/flows/components/AiSpending'
import PhaseStep from '@/features/flows/components/PhaseStep'
import StepBadges from '@/features/flows/components/StepBadges'
import { redact, request } from '@/features/intel/lib/http'
import { PricesTab } from '@/features/items/components/setup/PricesTab'
import { LinkPanel } from '@/features/messaging/components/whatsapp/LinkPanel'
import ShipmentRegister from '@/features/reports/components/ShipmentRegister'
import ShipmentEmails from '@/features/shipments/components/ShipmentEmails'
import { LookupInput, LookupSettings } from '@/features/work/components/Lookup'

const NO = { error: { message: 'Not allowed' } }
let server: ReturnType<typeof fakeDb>
let page: { leave: () => Promise<unknown> } | null
const start = (answers: Record<string, unknown> = {}) => {
  server = fakeDb(answers)
  now.db = server.db
}
const wait = (ms: number) => act(async () => void (await new Promise(r => setTimeout(r, ms))))
/** A part drawn with only the values that it reads. */
const draw = async (Part: unknown, props: object = {}) => {
  const p = await partOf(Part as FunctionComponent<object>, props)
  page = p
  await p.unfold()
  return p
}
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click())
const key = (el: Element | null, name: string) =>
  act(async () => void el?.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true })))
const sent = (name: string) => server.calls.filter(c => c.on === `rpc.${name}`).map(c => c.value)
beforeEach(() => {
  page = null
  localStorage.clear()
  start()
})
afterEach(async () => {
  await page?.leave()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('picking from a table', () => {
  const cfg = { table: 'CUS', value: 'CODE', show: ['NAME', 'CITY'], filter: null, fill: [] }
  const rows = [
    { row_key: 'k1', data: { CODE: 'C1', NAME: 'North', CITY: '' } },
    { row_key: 'k2', data: { NAME: 'South', CITY: 'Aswan' } },
  ]
  const focus = (p: { at: Element }) => act(async () => p.at.querySelector('input')?.focus())

  it('with the keyboard, the mouse, and back to nothing', async () => {
    start({ 'rpc.mdx_lookup': rows })
    const onChange = vi.fn()
    const p = await draw(LookupInput, { cfg, value: 'C1', onChange })
    const input = p.at.querySelector('input') as HTMLInputElement
    expect(input.value).toBe('C1 — North')
    await focus(p)
    expect(p.text()).toContain('SEARCHING…')
    await wait(260)
    expect([...p.at.querySelectorAll('[role=option]')].map(o => o.textContent)).toEqual(['C1North', 'k2South · Aswan'])
    for (const k of ['ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowDown', 'Enter']) await key(input, k)
    expect(onChange).toHaveBeenLastCalledWith('k2', rows[1])
    await p.type('nor', 'input')
    await wait(260)
    const first = p.at.querySelector('[role=option]') as Element
    await act(async () => {
      first.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
      first.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    })
    expect(onChange).toHaveBeenLastCalledWith('C1', rows[0])
    await click(p.at.querySelector('[aria-label=Clear]'))
    expect(onChange).toHaveBeenLastCalledWith('', null)
    await p.type('x', 'input')
    await key(input, 'Escape')
    expect(p.at.querySelector('[role=listbox]')).toBeNull()
    await p.type('xy', 'input')
    await act(async () => void document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(p.at.querySelector('[role=listbox]')).toBeNull()
  })

  it('waits for the other field, says no matches and no answer', async () => {
    const filtered = { ...cfg, filter: { col: 'CITY', field: 'my_city' } }
    const p = await draw(LookupInput, { cfg: filtered, value: '', onChange: vi.fn(), disabled: false })
    expect(p.at.querySelector('input')?.placeholder).toBe('Choose my city first')
    await p.show({ cfg: filtered, value: 'gone', onChange: vi.fn(), filterVal: 'Aswan' })
    await focus(p)
    await wait(260)
    expect(p.text()).toContain('NO MATCHES FOR Aswan')
    expect(sent('mdx_lookup').at(-1)).toMatchObject({ p_filter_col: 'CITY', p_filter_val: 'Aswan' })
    server.answers['rpc.mdx_lookup'] = NO
    await p.type('q', 'input')
    await wait(260)
    expect(p.at.querySelector('[role=alert]')?.textContent).toBe('Not allowed')
    server.answers['rpc.mdx_lookup'] = Array.from({ length: 30 }, (_, i) => ({ row_key: `k${i}`, data: {} }))
    await p.type('qq', 'input')
    await wait(260)
    expect(p.text()).toContain('SHOWING FIRST 30')
  })

  it('is set up: table, value, columns, filter and what is filled in', async () => {
    const tables = [
      {
        code: 'CUS',
        title: 'Customers',
        grp: 'G',
        cols: [{ n: 'CODE' }, { n: 'CUS_NAME' }],
        key_cols: ['CODE'],
        access: { lm: 'W', int: 'R', ext: 'N' },
      },
    ]
    start({
      mdx_tables: NO,
      'rpc.fn_app_tables': [{ code: 'public.x', title: 'Orders', grp: 'APP', cols: [{ n: 'id' }], key_cols: ['id'] }],
    })
    let kept: Record<string, unknown> = { table: '', value: '', show: [] }
    const props = () => ({
      cfg: kept,
      onChange: (c: typeof kept) => void (kept = c),
      otherFields: [{ key: 'city', label: 'City' }],
      accent: '#fff',
    })
    const p = await draw(LookupSettings, props())
    expect(p.at.querySelector('[role=alert]')).not.toBeNull()
    server.answers.mdx_tables = tables
    await click(p.at.querySelector('[role=alert] button') || p.at.querySelector('button'))
    const fill = async (field: string, value: string) => {
      await p.fill(field, value)
      await p.show(props())
    }
    await fill('SOURCE TABLE', 'CUS')
    expect(kept).toMatchObject({ table: 'CUS', value: 'CODE', show: ['CUS_NAME'] })
    expect(p.text()).toContain('External users have no access to this table')
    await fill('VALUE SAVED IN THE RECORD', 'CUS_NAME')
    const chips = () => p.at.querySelectorAll<HTMLElement>('button[aria-pressed]')
    await click(chips()[0])
    await p.show(props())
    await click(chips()[0])
    await p.show(props())
    const nth = async (i: number, value: string) => {
      const list = p.at.querySelectorAll('select')[i]
      list.id = `s${i}`
      await p.type(value, `#s${i}`)
      await p.show(props())
    }
    await nth(2, 'CODE')
    await nth(3, 'city')
    expect(kept.filter).toEqual({ col: 'CODE', field: 'city' })
    await nth(2, 'CUS_NAME')
    expect(kept.filter).toEqual({ col: 'CUS_NAME', field: 'city' })
    await nth(3, '=')
    await p.type('Y', '[aria-label=Value]')
    await p.show(props())
    expect(kept.filter).toMatchObject({ field: '', is: 'Y' })
    await nth(2, '')
    expect(kept.filter).toBeNull()
    await p.press('+ ADD AUTO-FILL')
    await p.show(props())
    await p.press('+ ADD AUTO-FILL')
    await p.show(props())
    await nth(3, 'CODE')
    await nth(4, 'city')
    expect(kept.fill).toEqual([
      { col: 'CODE', field: 'city' },
      { col: '', field: '' },
    ])
    await click(p.at.querySelector('[aria-label="Remove auto-fill"]'))
    await p.show(props())
    expect(kept.fill).toEqual([{ col: '', field: '' }])
    await fill('SOURCE TABLE', 'public.x')
    expect(p.text()).toContain('Everyone sees only the rows of this table')
  })
})

describe('price lists', () => {
  const list = {
    code: 'WHOLE',
    name: 'Wholesale',
    currency: 'EGP',
    prices: 1,
    is_default: true,
    incl_tax: true,
    active: false,
  }
  const row = {
    id: 'p1',
    item_code: 'Y1',
    item_name: 'Yarn',
    partner_uid: 'c1',
    partner_name: 'North',
    min_qty: 0,
    price: 5,
    per_qty: 1,
    uom: 'KG',
    from: '2026-01-01',
  }
  const flash = vi.fn()
  const reloadMeta = vi.fn()
  const props = (more: object = {}) => ({
    meta: {
      can_write: true,
      currencies: ['EGP', 'USD'],
      price_lists: [list, { code: 'RETAIL', currency: 'USD', prices: 0, active: true }],
      ...more,
    },
    ...{ supabase: server.db, tenant: 't1', flash, reloadMeta },
  })

  it('a price is found, changed, added and removed', async () => {
    start({
      'rpc.fn_itemx_prices': [row, { ...row, id: 'p2', partner_uid: null, to: '2026-02-01' }],
      'rpc.fn_itemx_item_search': [{ code: 'Z9', name: 'Cloth' }],
      'rpc.fn_itemx_partner_search': [{ uid: 'c2', name: 'South' }],
    })
    vi.stubGlobal('confirm', () => true)
    const p = await draw(PricesTab, props())
    await wait(280)
    await p.unfold()
    expect(p.text()).toMatch(
      /WHOLE EGP · 1 PRICES · DEFAULT · INCL. TAX · INACTIVE.*Y1YarnNorth.*—Y1YarnAll customers.*2026-02-01/,
    )
    await click(p.at.querySelector('tbody tr'))
    await p.press('CLEAR')
    for (const [field, value] of [
      ['PRICE (', '7'],
      ['PER QTY', '2'],
      ['FROM QTY', '3'],
      ['TO', '2026-03-01'],
    ])
      await p.fill(field, value)
    await p.press('SAVE')
    expect(sent('fn_itemx_price_save')[0]).toMatchObject({
      p_price: { id: 'p1', partner_uid: '', price: '7', per_qty: '2', min_qty: '3', to: '2026-03-01' },
    })
    await click(p.at.querySelector('tbody tr'))
    await p.press('REMOVE')
    expect(sent('fn_itemx_price_remove')).toEqual([{ p_tenant: 't1', p_id: 'p1' }])
    await p.press('+ ADD PRICE')
    expect(p.button('SAVE')?.disabled).toBe(true)
    const pick = async (field: string, words: string) => {
      await p.type(words, `[placeholder="${field}"]`)
      await wait(400)
      const hit = [...p.at.querySelectorAll('button,[role=option],[role=button],li')].find(b =>
        /^(Z9Cloth|Southc2)$/.test(b.textContent || ''),
      )
      await act(async () => void hit?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true })))
      await click(hit)
    }
    await pick('Code or words…', 'clo')
    await pick('All customers', 'sou')
    await p.fill('PRICE (', '9')
    await p.fill('FROM', '2026-01-05')
    await p.press('SAVE')
    expect(sent('fn_itemx_price_save')[1]).toMatchObject({
      p_price: { id: null, list: 'WHOLE', item_code: 'Z9', partner_uid: 'c2', price: '9' },
    })
    server.answers['rpc.fn_itemx_prices'] = NO
    await p.type('yarn', '[placeholder^="Search goods"]')
    await wait(280)
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  })

  it('a list is made, changed and removed with its prices', async () => {
    vi.stubGlobal('confirm', () => true)
    const p = await draw(PricesTab, props())
    await p.press('+ NEW PRICE LIST')
    await p.fill('PRICE LIST CODE', 'new list')
    await p.fill('NAME', 'New')
    await p.fill('CURRENCY', 'USD')
    await p.press('SAVE')
    expect(sent('fn_itemx_price_list_save')[0]).toMatchObject({
      p_is_new: true,
      p_pl: { name: 'New', currency: 'USD', active: true },
    })
    await click([...p.at.querySelectorAll('[role=button]')].find(b => b.textContent === 'EDIT'))
    expect((p.box('CURRENCY') as HTMLSelectElement).disabled).toBe(true)
    for (const box of p.at.querySelectorAll('input[type=checkbox]')) await click(box)
    await p.press('SAVE')
    expect(sent('fn_itemx_price_list_save')[1]).toMatchObject({
      p_is_new: false,
      p_pl: { incl_tax: false, is_default: false, active: true },
    })
    await click([...p.at.querySelectorAll('[role=button]')].find(b => b.textContent === 'EDIT'))
    await p.press('REMOVE WITH ITS PRICES')
    expect(sent('fn_itemx_price_list_remove')).toEqual([{ p_tenant: 't1', p_code: 'WHOLE' }])
    await click([...p.at.querySelectorAll('[role=button]')].find(b => b.textContent?.startsWith('RETAIL')))
    await wait(280)
    expect(p.text()).toMatch(/PRICES · RETAIL.*NO PRICES/)
    await p.show(props({ price_lists: undefined, can_write: false }))
    expect(p.text()).toContain('NO PRICE LISTS YET')
  })
})

describe('the e-mails of a shipment', () => {
  it('say how many need a person; when they cannot be read, that is told', async () => {
    start({ shipment_email_links: NO })
    const p = await draw(ShipmentEmails, { shipmentId: 's1' })
    expect(p.at.querySelector('[role=alert]')?.textContent).toContain('Not allowed')
    server.answers.shipment_email_links = []
    await p.press('Try again')
    expect(p.text()).toContain('No emails linked yet.')
    await p.press('+ Link another email')
    expect(p.button('+ Link another email')).toBeUndefined()
    await p.leave()
    start({
      shipment_email_links: [{ id: 'l1', thread_id: 'e1' }],
      agent_email_threads: [{ id: 'a1', thread_id: 'e1', status: 'escalated', intent: null }],
      email_threads: [{ id: 'e1', subject: 'Late', from_address: 'a@b.c' }],
    })
    const some = await draw(ShipmentEmails, { shipmentId: 's1' })
    expect(some.text()).toMatch(/⚠️ 1 NEED A PERSON.*Late/)
  })
})

describe('the register of shipments', () => {
  it('shows what is known, a dash for the rest, and loads more', async () => {
    const bare = {
      id: 'abcdefghij',
      module: 'FIN',
      status: 'ON_HOLD',
      steps_done: 0,
      steps_total: 0,
      created_at: '2026-01-01',
      completed_at: null,
      days: null,
    }
    const full = {
      ...bare,
      id: 's2',
      reference: 'IM-2',
      is_test: true,
      pol: 'CNSHA',
      pod: 'EGALY',
      incoterm: 'FOB',
      steps_done: 1,
      steps_total: 2,
      status: 'COMPLETED',
    }
    start({ 'rpc.fn_reports': { shipments: [{ ...bare, id: 's3', reference: 'IM-3' }], shipments_total: 3 } })
    const p = await draw(ShipmentRegister, { rep: { shipments: [bare, full], shipments_total: 3 }, args: {} })
    const rows = () => [...p.at.querySelectorAll('tbody tr')].map(r => [...r.children].map(c => c.textContent))
    expect(rows()[0].slice(0, 5)).toEqual(['abcdefgh', 'FIN', 'ON HOLD', '—', '—'])
    expect(rows()[1].slice(0, 5)).toEqual(['IM-2TEST', 'FIN', 'COMPLETED', 'CNSHA → EGALY', 'FOB'])
    await p.press('Load more')
    expect(rows()).toHaveLength(3)
    server.answers['rpc.fn_reports'] = NO
    await p.type('zz', 'input')
    await wait(500)
    expect(p.at.querySelector('[role=alert]')?.textContent).toBe('Not allowed')
  })
})

describe('the steps of a template', () => {
  it('carry the marks that say what they are', async () => {
    const step = {
      id: 's1',
      is_optional: true,
      is_external: true,
      is_milestone: true,
      sla_hours: 24,
      sender_party: 'CUSTOMS_BROKER',
    }
    const p = await draw(StepBadges, { m: { counts: { s1: { departments: 2, fields: 3 } } }, step })
    expect(p.text()).toMatch(/OPTIONALEXTERNAL◆ MILESTONESLA 24H.*→ 2 DEPTFORM · 3/)
    await p.show({ m: { counts: {} }, step: { id: 's1' } })
    expect(p.text()).toBe('')
  })

  it('are dragged onto each other, not onto themselves', async () => {
    const calls = { setDropHint: vi.fn(), placeStep: vi.fn(), endDrag: vi.fn() }
    const m = {
      ...{
        accent: '#fff',
        editingStepId: null,
        addingStepToPhase: null,
        dragStep: null,
        dropHint: null,
        counts: {},
        steps: {},
        phases: [],
      },
      ...calls,
    }
    const props = (more: object = {}) => ({
      m: { ...m, ...more },
      phase: { id: 'p1' },
      step: { id: 's1', name: 'Book' },
      si: 0,
      count: 2,
    })
    const p = await draw(PhaseStep, props())
    const drag = (type: string) =>
      act(async () => void p.at.firstElementChild?.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })))
    await drag('dragover')
    await drag('drop')
    await p.show(props({ dragStep: { id: 's1' } }))
    await drag('dragover')
    await drag('drop')
    expect([
      calls.setDropHint.mock.calls.length,
      calls.placeStep.mock.calls.length,
      calls.endDrag.mock.calls.length,
    ]).toEqual([0, 0, 1])
    await p.show(props({ dragStep: { id: 's2' }, dropHint: 's:s1', addingStepToPhase: 'p1' }))
    await drag('dragover')
    await drag('drop')
    expect([calls.setDropHint.mock.calls, calls.placeStep.mock.calls]).toEqual([[['s:s1']], [['s2', 'p1', 's1']]])
  })
})

describe('the signature under a stamp', () => {
  it('has words, a font and a strength', async () => {
    const set = vi.fn()
    const p = await draw(Signature, { m: { v: { stamp: {} }, set } })
    await p.type('Omar', 'input:not([type=range])')
    await p.type('40', 'input[type=range]')
    await p.type('Allura', 'select')
    await p.press('SEE ALL FONTS')
    await click([...p.at.querySelectorAll('button')].find(b => b.textContent?.endsWith('Caveat')))
    expect(set.mock.calls.map(c => c[1])).toEqual([
      { caption: 'Omar' },
      { sigOpacity: 0.4 },
      { font: 'Allura' },
      { font: 'Caveat' },
    ])
    await p.show({ m: { v: { stamp: { caption: 'Omar', font: 'Allura', sigOpacity: 0.5 } }, set } })
    expect(p.button('HIDE FONTS')).toBeTruthy()
    expect(p.text()).not.toContain('Authorized signature')
  })
})

describe('what the AI cost', () => {
  it('the limit is changed, or the general one is taken again', async () => {
    const flash = vi.fn()
    start({ 'rpc.fn_ai_spending': { spent: 17, limit: 20, own: true, can_set: true } })
    const p = await draw(AiSpending, { organization: 't1', flash })
    expect(p.text()).toContain('$17.00 / $20.00')
    expect(p.button('SAVE')?.disabled).toBe(true)
    await p.type('', 'input')
    expect(p.button('SAVE')?.disabled).toBe(true)
    await p.type('30', 'input')
    await p.press('SAVE')
    server.answers['rpc.fn_ai_limit_set'] = NO
    await p.press('USE THE GENERAL LIMIT')
    expect(sent('fn_ai_limit_set')).toEqual([
      { p_tenant: 't1', p_usd: 30 },
      { p_tenant: 't1', p_usd: null },
    ])
    expect(flash.mock.calls).toEqual([['Saved'], ['Not allowed', false]])
    await p.leave()
    start({ 'rpc.fn_ai_spending': { spent: 1, limit: 0, own: false, can_set: false } })
    const none = await draw(AiSpending, { organization: 't1', flash })
    expect(none.at.querySelector('input')).toBeNull()
    await none.leave()
    start({ 'rpc.fn_ai_spending': NO })
    const unread = await draw(AiSpending, { organization: 't1', flash })
    expect(unread.text()).toContain('Not allowed')
  })
})

describe('WhatsApp of one person', () => {
  it('a linked phone, a code that waits, and no phone yet', async () => {
    const calls = { setAlert: vi.fn(), unlink: vi.fn(), cancel: vi.fn() }
    const mine = { phone: '201001234567', verified_at: '2026-01-01', alerts: {} }
    const m = { status: { number: '201000000000' }, mine, pending: null, ...calls }
    const p = await draw(LinkPanel, { m })
    expect(p.text()).toMatch(/✓ LINKED.*Messages come from ByKonsol on/)
    await click(p.at.querySelector('input[type=checkbox]'))
    await p.press('UNLINK')
    expect([calls.setAlert.mock.calls[0][1], calls.unlink.mock.calls.length]).toEqual([false, 1])
    await p.show({ m: { ...m, status: null, mine: { ...mine, alerts: null } } })
    expect(p.text()).not.toContain('Messages come from')
    const pending = { code: 'AB12', phone: '201001234567' }
    await p.show({ m: { ...m, mine: null, pending } })
    expect(p.at.querySelector('a')?.href).toContain('AB12')
    await p.press('CANCEL')
    expect(calls.cancel).toHaveBeenCalled()
    await p.show({ m: { ...m, mine: null, pending, status: null } })
    expect(p.at.querySelector('a')).toBeNull()
  })
})

describe('calls to a data service', () => {
  const ask = (answers: (Response | Error)[], more: object = {}) => {
    const log = vi.fn()
    const waits: number[] = []
    const fetchImpl = vi.fn(async () => {
      const a = answers.shift() as Response | Error
      if (a instanceof Error) throw a
      return a
    })
    const o = {
      provider: 'P',
      endpoint: 'E',
      url: 'https://x.example',
      log,
      fetchImpl,
      sleep: async (ms: number) => void waits.push(ms),
      ...more,
    }
    return { out: request(o as unknown as Parameters<typeof request>[0]).catch((e: Error) => e), log, waits, fetchImpl }
  }
  const status = (code: number, headers: Record<string, string> = {}, body = 'no') =>
    new Response(body, { status: code, headers })

  it('waits as long as the service says', async () => {
    const soon = new Date(Date.now() + 5000).toUTCString()
    const a = ask(
      [
        status(429, { 'Retry-After': '2' }),
        status(503, { 'Retry-After': soon }),
        status(408, { 'Retry-After': 'odd' }),
        status(200, { left: 'x' }, ''),
      ],
      { quotaHeader: 'left' },
    )
    expect(await a.out).toMatchObject({ data: null, status: 200 })
    expect(a.waits[0]).toBe(2000)
    expect(a.waits[1]).toBeGreaterThan(1000)
    expect(a.log.mock.calls.at(-1)?.[0]).toMatchObject({ consumed: 1, quotaRemaining: null, error: null })
    expect(await ask([status(429, { again: '99' })], { retryAfterHeader: 'again' }).out).toMatchObject({
      message: expect.stringContaining('(retry after 99 s)'),
    })
  })

  it('gives up on a refusal, on words that are not JSON, and after its last try', async () => {
    expect(await ask([status(404)]).out).toMatchObject({ status: 404, retryable: false })
    expect(await ask([status(200, {}, '<html>')]).out).toMatchObject({ message: 'Invalid JSON from P/E' })
    expect(await ask([status(200, {}, 'text')], { expect: 'text', quotaHeader: 'q' }).out).toMatchObject({
      data: 'text',
    })
    const late = Object.assign(new Error('x'), { name: 'AbortError' })
    const a = ask([new Error('reset'), late], { retries: 1, log: () => Promise.reject(new Error('log')) })
    expect(await a.out).toMatchObject({ message: 'Timeout calling P/E', status: 0 })
    expect(a.fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('hides keys', () => {
    expect(redact('https://x?api_key=abc&q=1 Bearer a.b-c')).toBe('https://x?api_key=***&q=1 Bearer ***')
  })
})

describe('the paper of a document', () => {
  const logo = 'data:image/png;base64,AA'
  const page_ = (s: DocSettings, more: object = {}) => renderDocument(s, { bodyHtml: '<p>x</p>', ...more })
  it.each([
    [{ header: { name: 'North', name2: 'شمال', logo, logo2: logo, layout: 'center' } }, 'class="hrow center"'],
    [{ footer: { left: 'L', logo } }, 'class="fl"'],
    [
      { stamp: { show: true, image: logo, caption: 'Omar', where: 'every', pos: 'left' } },
      'class="stev" style="justify-content:flex-start',
    ],
    [{ stamp: { show: true, image: logo, pos: 'center' } }, 'class="stend" style="justify-content:center'],
    [
      { watermark: { kind: 'text', text: 'DRAFT', color: 'red', angle: 999 } },
      'rotate(-90deg);font-size:72pt;color:#000',
    ],
    [{ paper: 'Letter', orient: 'landscape', dir: 'rtl' }, '@page{size:letter landscape'],
    [{ paper: 'Legal', accent: 'url(x)' }, '@page{size:legal portrait'],
  ])('%j', (settings, part) => {
    expect(page_(settings as DocSettings)).toContain(part)
  })
  it('says who printed it and how many pages there are', () => {
    const html = page_({}, { printedBy: 'Omar', pages: 3, lang: 'not a language!', labels: { page: 'P' } })
    expect(html).toContain('<span>Printed by: Omar</span><span>P 1 of 3</span>')
    expect(page_({ printedBy: false, pageNo: false, printDate: false }, { printedBy: 'Omar' })).not.toContain(
      'class="mbs"',
    )
    expect(withDefaults({ footer: { date: false }, paper: 'odd' as never })).toMatchObject({
      paper: 'A4',
      printDate: false,
    })
  })
})
