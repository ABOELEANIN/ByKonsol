// @vitest-environment jsdom
// The WeCom page and the reports as a person uses them.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, downloadCsv } = vi.hoisted(() => ({ client: { db: {} as object }, downloadCsv: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/shared/lib/download', () => ({ downloadCsv }))
import WecomClient from '@/features/messaging/components/WecomClient'
import type { ChatMessage, Conversation } from '@/features/messaging/lib/wecomScreen'
import ReportsClient from '@/features/reports/components/ReportsClient'
import type { Rep, ReportArgs } from '@/features/reports/data/reports'

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'No connection' } }
beforeEach(() => {
  vi.restoreAllMocks()
  downloadCsv.mockClear()
  localStorage.clear()
})
afterEach(async () => {
  await page.leave()
  vi.unstubAllGlobals()
})

describe('WeCom', () => {
  const talk = (more: Partial<Conversation> = {}): Conversation => ({
    ...{ id: 'c1', organization_id: 'nile', organization: 'Nile', name: 'Li Wei', nickname: 'wei', last_body: 'Hello' },
    ...{ partner_contact_id: null, shipment_id: null, shipment: null, last_direction: 'in' as const, replies_left: 3 },
    ...{ last_inbound_at: new Date().toISOString(), last_at: new Date().toISOString(), can_answer: true, ...more },
  })
  const words = (id: string, more: Partial<ChatMessage> = {}): ChatMessage => ({
    ...{ id, direction: 'in' as const, kind: 'text', body: id, status: 'received', error: null, event: null },
    ...{ created_at: '2026-12-24T07:00:00Z', media_id: null, media_name: null, media_path: null, users: null, ...more },
  })
  async function open(list: unknown = [talk()], given: Record<string, unknown> = {}) {
    Element.prototype.scrollTo = vi.fn()
    server = fakeDb({ 'rpc.fn_wecom_conversations': list, wa_messages: [words('Good morning')], ...given })
    client.db = server.db
    page = await partOf(WecomClient, { isPlatformAdmin: true, isManager: false })
  }
  const choose = (name: string) =>
    act(async () => [...page.at.querySelectorAll('button')].find(b => b.textContent?.startsWith(name))?.click())

  it('conversations that cannot be read are not called empty', async () => {
    await open(NO)
    expect(page.text()).toContain('The conversations cannot be read now')
    expect(page.text()).not.toContain('NO WECOM MESSAGES YET')
    server.answers['rpc.fn_wecom_conversations'] = []
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('NO WECOM MESSAGES YET')
  })

  it('finds a conversation and shows who sent what', async () => {
    await open([talk(), talk({ id: 'c2', name: null, shipment: 'FOU-1', shipment_id: 's1', last_direction: 'out' })], {
      wa_messages: [
        words('Lost', { direction: 'out', status: 'failed', error: 'Too late', users: { full_name: 'Mona' } }),
        words('Sent there', { direction: 'out', event: 'wecom_app' }),
        words('Photo', { media_id: 'm1' }),
        words('Paper', { media_id: 'm2', media_path: 'nile/x', media_name: 'x.pdf' }),
      ],
    })
    await page.type('fou')
    expect(page.text()).not.toContain('Li Wei')
    await choose('Somebody in WeChat')
    expect(page.text()).toContain('NOT SENTToo late')
    expect(page.text()).toContain('SENT IN THE WECOM APP')
    expect(page.text()).toContain('could not be fetched from WeCom')
    expect(page.button('📎 x.pdf')).toBeDefined()
    expect(page.at.querySelector('a')?.getAttribute('href')).toBe('/shipments/s1')
    await page.type('nobody')
    expect(page.text()).toContain('NOTHING MATCHES')
  })

  it('messages that cannot be read say why, and older ones stay in sight', async () => {
    await open(undefined, { wa_messages: NO })
    await choose('Li Wei')
    expect(page.text()).toContain('No connection')
    server.answers.wa_messages = [words('Good morning')]
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('Good morning')
    expect(page.text()).not.toContain('No connection')
    server.answers.wa_messages = NO
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')))
    expect(page.text()).toContain('No connection')
    expect(page.text()).toContain('Good morning')
  })

  it('an answer that was not sent stays in the box', async () => {
    await open()
    await choose('Li Wei')
    const reply = vi.fn(async () => Response.json({ error: 'Too late' }, { status: 400 }))
    vi.stubGlobal('fetch', reply)
    expect(page.button('SEND')?.disabled).toBe(true)
    await page.type('你'.repeat(700), 'textarea')
    expect(page.text()).toContain('This message is too long for WeChat')
    await page.type('On the way', 'textarea')
    await page.press('SEND')
    expect(page.text()).toContain('Too late')
    expect(page.at.querySelector('textarea')?.value).toBe('On the way')
    reply.mockResolvedValue(Response.json({ ok: true }))
    await page.press('SEND')
    expect(page.at.querySelector('textarea')?.value).toBe('')
  })

  it.each([
    [{ last_inbound_at: null }, 'WeChat takes no more answers now.'],
    [{ replies_left: 0 }, 'All 5 answers are used.'],
    [{ can_answer: false }, 'Only the managers of the organization answer.'],
    [{}, '3 of 5 answers left'],
  ])('says what WeChat still takes: %o', async (more, text) => {
    await open([talk(more)])
    await choose('Li Wei')
    expect(page.text()).toContain(text)
  })

  it('says who the person is, and files the conversation on a shipment', async () => {
    await open([talk({ shipment_id: 's1', shipment: 'FOU-1' })], { partner_contacts: NO })
    await choose('Li Wei')
    await page.press('PERSON AND SHIPMENT')
    expect(page.text()).toContain('No connection')
    server.answers.partner_contacts = [{ id: 'p1', full_name: 'Li Wei Chen', email: 'li@example.com' }]
    await page.press('TRY AGAIN')
    await page.type('p1', 'select')
    await page.press('SAVE')
    expect(server.last('rpc.fn_wecom_contact_save', 'call')).toEqual({
      ...{ p_contact: 'c1', p_name: 'Li Wei Chen', p_partner_contact: 'p1' },
    })
    await page.press('FILE ON THIS SHIPMENT')
    expect(server.last('rpc.fn_wecom_file', 'call')).toEqual({ p_contact: 'c1', p_reference: 'FOU-1' })
    await page.press('STOP FILING')
    expect(server.last('rpc.fn_wecom_file', 'call')).toEqual({ p_contact: 'c1', p_reference: '' })
    await page.press('CLOSE')
    expect(page.button('PERSON AND SHIPMENT')).toBeDefined()
  })
})

describe('reports', () => {
  const empty: Rep = {
    summary: { total: 0, open: 0, completed: 0, cancelled: 0, avg_days: null, late: 0 },
    ...{ by_module: [], by_month: [], steps: [], overdue: [], forwarders: [], tools: [], shipments: [] },
  }
  async function open(view: string, rep: Partial<Rep> | typeof NO = {}) {
    server = fakeDb({ 'rpc.fn_reports': 'error' in rep ? rep : { ...empty, ...rep } })
    client.db = server.db
    page = await partOf(ReportsClient, { view })
    await page.unfold()
  }
  const asked = () => server.last('rpc.fn_reports', 'call') as ReportArgs
  const cells = () => [...page.at.querySelectorAll('tbody td')].map(c => c.textContent)

  it('asks for the chosen period and type, and remembers them for the next report', async () => {
    await open('overview')
    expect(asked().p_from).toMatch(/^\d{4}-\d\d-\d\d$/)
    expect(page.text()).toContain('Tick “Include test runs” to see the test shipments.')
    await page.type('custom', '[aria-label=Period]')
    await page.type('2026-01-01', '[aria-label=From]')
    await page.type('2026-02-01', '[aria-label=To]')
    await page.type('FOU', 'select:not([aria-label=Period])')
    await page.press('Include test runs')
    const chosen = { p_from: '2026-01-01', p_to: '2026-02-01', p_module: 'FOU', p_test: true }
    expect(asked()).toMatchObject(chosen)
    expect(page.text()).not.toContain('Tick “Include test runs”')
    await page.leave()
    await open('steps')
    expect(asked()).toMatchObject({ ...chosen, p_section: 'steps' })
    await page.type('all', '[aria-label=Period]')
    expect(asked()).toMatchObject({ p_from: null, p_to: null })
  })

  it('a report that cannot be read says why, and is there after asking again', async () => {
    await open('overview', NO)
    expect(page.text()).toContain('No connection')
    expect(page.text()).not.toContain('AVERAGE LEAD TIME')
    server.answers['rpc.fn_reports'] = {
      ...{ ...empty, by_month: [{ month: '2026-12', created: 4, completed: 1 }] },
      ...{ by_module: [{ module: 'FOU', total: 4, open: 3, completed: 1, avg_days: 12 }] },
      summary: { total: 4, open: 3, completed: 1, cancelled: 0, avg_days: 12, late: 1 },
    }
    await page.press('REFRESH')
    await page.unfold()
    expect(page.text()).toContain('AVERAGE LEAD TIME12 d')
    expect(page.text()).toContain('4 · 12 d avg')
  })

  it('a step slower than its limit is marked', async () => {
    const step = { module: 'FOU', phase: 'A', party: null, done: 2, open: 1, skipped: 0, late: 1, overdue_now: 1 }
    await open('steps', {
      steps: [
        { ...step, step: 'Quote', sla_hours: 24, avg_hours: 30 },
        { ...step, step: 'Book', sla_hours: null, avg_hours: 30 },
      ],
    })
    expect(cells().filter(c => c?.includes('▲'))).toHaveLength(1)
  })

  it('shows overdue steps with their shipment, and leaves its internal number out of the file', async () => {
    const late = { module: 'FOU', step: 'Quote', party: null, due_at: '2026-12-20T10:00:00Z', hours_late: 90 }
    await open('overdue', { overdue: [{ ...late, shipment_id: '12345678-9', reference: null }], overdue_total: 700 })
    expect(page.text()).toContain('(700)')
    expect(cells()[0]).toBe('12345678')
    expect(cells()[4]).toContain('12:00')
    await page.press(
      [...page.at.querySelectorAll('button')].find(b => /CSV|DOWNLOAD/i.test(b.textContent || ''))?.textContent || '',
    )
    expect(downloadCsv).toHaveBeenCalledWith('overdue-steps', [{ ...late, reference: null }])
  })

  it('works out how often a provider was chosen and how often a check passed', async () => {
    const rates = { shipments: 3, currency: 'EUR', avg_rate: 1500, min_rate: null, avg_transit: null }
    await open('forwarders', {
      forwarders: [
        { ...rates, lsp: 'Delta', quotes: 3, selected: 1 },
        { ...rates, lsp: 'Sky', quotes: 0, selected: 0, avg_rate: null },
      ],
    })
    expect(cells().slice(0, 7)).toEqual(['Delta', '3', '3', '1', '33%', '1,500 EUR', '—'])
    expect(cells().slice(8, 14)).toEqual(['Sky', '0', '3', '0', '—', '—'])
    await page.leave()
    await open('tools', { tools: [{ tool: 'Papers', code: 'T1', runs: 4, pass: 3, fail: 1, review: 0 }] })
    expect(cells()).toEqual(['Papers T1', '4', '3', '1', '0', '75%'])
  })
})
