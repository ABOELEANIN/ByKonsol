// @vitest-environment jsdom
// The legal registry page as the platform owner uses it: numbers, lists, the engine, sources and search words.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const client = vi.hoisted(() => ({ db: {} as object }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('next/navigation', () => ({
  ...{ usePathname: () => '/platform/legal', useRouter: () => ({ push: vi.fn() }) },
  useSearchParams: () => new URLSearchParams(),
}))
import LegalClient from '@/features/platform/components/legal/LegalClient'

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
const inDays = (n: number) => new Date(Date.now() + n * 86400000).toISOString()

const SOURCE = {
  ...{ id: 5, name: 'Port news', url: 'https://port.example', tier: 'B', kind: 'monitor', lang: ['ar', 'en'] },
  ...{ cadence: 'daily', active: true, notes: 'circulars', failures: 0, last_success_at: '2026-12-01' },
}
const DASH = {
  ...{ seen_at: null, growth: [], heatmap: [], domains: [], gaps: [], inbox: [], runs: [], signals: [] },
  ...{ since: [], changes: [], questions: [], glossary_count: 1, topics_count: 0, totals: {}, state: {} },
  phases: [{ phase: 1, label: 'Now', from: 2016, to: 2026, registered: 5, full_text: 1, estimate: null }],
  deadlines: [
    { id: 1, what: 'Register again', due_date: inDays(3), inst_id: 'LAW-1' },
    { id: 2, what: 'Report', due_date: inDays(20) },
    { id: 3, what: 'Renew', due_date: inDays(90) },
    { id: 4, what: 'Long ago', due_date: inDays(-5) },
  ],
  sources: [SOURCE, { ...SOURCE, id: 6, name: 'Old site', active: false, lang: 'fr', notes: null }],
  queries: [
    { id: 8, query: 'customs law', lang: 'en', retired: false, note: 'basics', hits: 2, tries: 9 },
    { id: 9, query: 'قرار', lang: 'ar', retired: true, note: null, hits: 0, tries: 4, owner_added: true },
  ],
}
const LAW = {
  ...{ inst_id: 'LAW-1', title_ar: 'قانون', title_en: 'Customs law', title_fr: 'Loi', status: 'partly_repealed' },
  ...{ domain_tags: ['P1'], depth: 2, coverage: 'full_text', source_tier: 'A', confidence: 'high' },
  ...{ last_verified: '2026-12-01', authoritative_lang: 'ar', source_urls: ['https://law.example'] },
  ...{ amends: ['LAW-0'], amended_by: ['LAW-2'], repeals: ['LAW-3'], repealed_by: ['LAW-4'] },
}
const IDLE = { state: 'idle', run: null, next_check_at: null, activity: [] }

const open = async (given: object = {}, dash: object = {}) => {
  const answers = { 'rpc.fn_lex_dashboard': { ...DASH, ...dash }, 'rpc.fn_lex_live': IDLE }
  server = fakeDb({ ...answers, 'rpc.fn_lex_search': { total: 1, rows: [LAW] }, ...given })
  client.db = server.db
  page = await partOf(LegalClient, {})
  await page.unfold()
}
const last = (fn: string) => server.last(`rpc.${fn}`, 'call')
/** The button of this name in the row with this text. */
const pressIn = async (row: string, name: string) => {
  const found = [...page.at.querySelectorAll('button')].filter(b => b.textContent === name)
  const target = found.find(b => (b.closest('tr') ?? b.parentElement)?.textContent?.includes(row))
  if (!target) throw new Error(`No ${name} beside ${row}`)
  await act(async () => target.click())
}
beforeEach(() => void vi.useRealTimers())
afterEach(async () => {
  await page.leave()
  vi.useRealTimers()
})

it('a page that cannot be read says why, and is read again', async () => {
  await open({ 'rpc.fn_lex_dashboard': NO })
  expect(page.text()).toContain('Not allowed')
  expect(page.text()).not.toContain('KNOWLEDGE BASE')
  server.answers['rpc.fn_lex_dashboard'] = DASH
  await page.press('TRY AGAIN')
  expect(page.text()).toContain('KNOWLEDGE BASE')
})

it('deadlines that are over are left out, the others lead to the law', async () => {
  await open({ 'rpc.fn_lex_instrument': { current: LAW, note: { body_md: 'Article 1' }, changes: [], history: [1] } })
  expect(page.text()).toContain('DEADLINES · 3')
  expect(page.text()).not.toContain('Long ago')
  await act(async () => [...page.at.querySelectorAll('a')].find(a => a.textContent === 'LAW-1')?.click())
  expect(last('fn_lex_instrument')).toEqual({ p_inst: 'LAW-1' })
  for (const text of ['Amends: LAW-0', 'Amended by: LAW-2', 'Repeals: LAW-3', 'Repealed by: LAW-4', 'Article 1'])
    expect(document.body.textContent).toContain(text)
  expect(document.body.textContent).toContain('1 registry line ·')
})

it('a law that cannot be read says so and can be asked again', async () => {
  await open({ 'rpc.fn_lex_instrument': NO })
  await act(async () => page.at.querySelector<HTMLElement>('tr[tabindex]')?.click())
  expect(document.body.textContent).toContain('Not allowed')
})

it('lists what is new, and marking it as seen may be refused', async () => {
  const news = { id: 1, at: '2026-12-01', tier: 'A', kind: 'NEW', summary: 'A new decree', inst_id: 'LAW-1', url: 'u' }
  const lists = {
    ...{ seen_at: '2026-11-01', since: [news], changes: [{ ...news, tier: null }] },
    ...{
      signals: [{ id: 2, tier: 'D', claim: 'Said to change', would_confirm: 'the gazette', created_at: '2026-12-02' }],
    },
    ...{ questions: [{ id: 3, rank: 1, question: 'Which duty?', would_answer: 'the tariff' }] },
    ...{ gaps: [{ id: 4, year: 1999, type: 'LAW', numbers: '4-9' }] },
    ...{
      growth: [
        { registered: 1, depth2: 0, at: '2026-11-01' },
        { registered: 4, depth2: 2, at: '2026-12-01' },
      ],
    },
    ...{ heatmap: [{ year: 2020, type: 'LAW', n: 3 }] },
    inbox: [
      { id: 1, status: 'failed', kind: 'file', file_name: 'law.pdf', result: 'unreadable', uploaded_at: '2026-12-01' },
    ],
    runs: [
      { id: 1, mode: 'daily', items_added: 2, summary: 'Two decrees', started_at: '2026-12-01', finished_at: null },
    ],
    totals: { registered: 40, signals_resolved: 3 },
  }
  await open({ 'rpc.fn_lex_mark_seen': NO }, lists)
  const texts = ['A new decree', 'TIER ?', 'confirm via: the gazette', 'Which duty?', '4-9', 'unreadable', '3 resolved']
  for (const text of [...texts, 'RUNNING OR STOPPED', 'Two decrees']) expect(page.text()).toContain(text)
  expect(page.at.querySelector('[title="LAW 2020: 3"]')).not.toBeNull()
  expect(page.at.querySelectorAll('polyline')).toHaveLength(2)
  await page.press('MARK AS SEEN')
  expect(page.text()).toContain('Not allowed')
  expect(page.text()).toContain('A new decree')
  server.answers['rpc.fn_lex_mark_seen'] = null
  server.answers['rpc.fn_lex_dashboard'] = DASH
  await page.press('MARK AS SEEN')
  expect(page.text()).toContain('NOTHING NEW')
})

it('a question goes to the top of the list, and stays in the box when it is refused', async () => {
  await open({ 'rpc.fn_lex_question_add': NO })
  const box = 'input[placeholder^="Ask the researcher"]'
  await page.type('Which duty?', box)
  await page.press('ADD')
  expect(page.text()).toContain('Not allowed')
  expect(page.at.querySelector<HTMLInputElement>(box)?.value).toBe('Which duty?')
  server.answers['rpc.fn_lex_question_add'] = null
  await page.press('ADD')
  expect(last('fn_lex_question_add')).toEqual({ p_question: 'Which duty?', p_would_answer: null })
  expect(page.at.querySelector<HTMLInputElement>(box)?.value).toBe('')
})

it('the glossary is read when asked for', async () => {
  await open({ 'rpc.fn_lex_glossary': NO })
  await page.press('SHOW')
  expect(page.text()).toContain('PRESS SHOW TO LOAD THE TERMS')
  server.answers['rpc.fn_lex_glossary'] = [
    { id: 1, term_en: 'Duty', term_ar: 'رسم', term_fr: 'Droit', definition: 'A tax' },
  ]
  await page.press('SHOW')
  expect(page.text()).toContain('Droit')
  server.answers['rpc.fn_lex_glossary'] = null
  await page.press('SHOW')
  expect(page.text()).toContain('NO TERMS YET')
})

it('searches the registry by words, year, status and domain', async () => {
  await open()
  expect(page.text()).toContain('1 of 1 shown')
  await page.type('customs', 'input[placeholder^="Number, id"]')
  await page.type('20x24', 'input[placeholder="Year"]')
  expect(last('fn_lex_search')).toMatchObject({ p_q: 'customs', p_year: 2024, p_status: null, p_domain: null })
  server.answers['rpc.fn_lex_search'] = { total: 0, rows: [] }
  await page.type('', 'input[placeholder="Year"]')
  expect(page.text()).toContain('NO INSTRUMENTS MATCH')
  server.answers['rpc.fn_lex_search'] = NO
  await page.type('port', 'input[placeholder^="Number, id"]')
  expect(page.text()).toContain('Not allowed')
})

it('the engine says when it cannot be read, is started, and is stopped while it waits', async () => {
  await open({ 'rpc.fn_lex_live': NO })
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_lex_live'] = { ...IDLE, run: { finished_at: inDays(-0.1), outcome: null } }
  await page.press('TRY AGAIN')
  expect(page.text()).toContain('Last run finished 2 h 24 min ago (ok)')
  server.answers['rpc.fn_lex_request_run'] = NO
  await page.press('RUN NOW')
  expect(page.text()).toContain('The engine is idle')
  server.answers['rpc.fn_lex_request_run'] = {
    ...IDLE,
    state: 'queued',
    requested_at: inDays(0),
    next_check_at: inDays(1),
  }
  server.answers['rpc.fn_lex_live'] = server.answers['rpc.fn_lex_request_run']
  await page.press('RUN NOW')
  expect(page.text()).toContain('Queued just now')
  server.answers['rpc.fn_lex_cancel_request'] = IDLE
  server.answers['rpc.fn_lex_live'] = IDLE
  await page.press('CANCEL')
  expect(page.text()).toContain('No runs yet.')
})

it('when the engine has finished, the page is read again', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  const activity = ['Registered', 'Finished', 'Search'].map((step, id) => ({
    id,
    step,
    detail: `${step} it`,
    at: inDays(0),
  }))
  const run = { mode: 'daily', items_added: 2, started_at: inDays(0) }
  await open({ 'rpc.fn_lex_live': { state: 'running', run, activity } })
  expect(page.button('RUNNING…')?.disabled).toBe(true)
  expect(page.text()).toContain('Registered it')
  const reads = () => server.calls.filter(c => c.on === 'rpc.fn_lex_dashboard').length
  const before = reads()
  server.answers['rpc.fn_lex_live'] = IDLE
  await act(async () => void (await vi.advanceTimersByTimeAsync(5000)))
  expect(page.text()).toContain('The engine is idle')
  expect(reads()).toBe(before + 1)
})

it('a source is stopped, changed and added', async () => {
  await open({ 'rpc.fn_lex_source_save': NO })
  await pressIn('Port news', 'STOP')
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_lex_source_save'] = null
  await pressIn('Old site', 'WATCH')
  expect(last('fn_lex_source_save')).toMatchObject({ p_id: 6, p_langs: ['fr'], p_active: true })
  await pressIn('Port news', 'EDIT')
  await page.press('Arabic')
  await page.press('French')
  await page.press('SAVE SOURCE')
  expect(last('fn_lex_source_save')).toEqual({
    ...{ p_id: 5, p_name: 'Port news', p_url: 'https://port.example', p_tier: 'B', p_kind: 'monitor' },
    ...{ p_langs: ['en', 'fr'], p_cadence: 'daily', p_active: true, p_notes: 'circulars' },
  })
  await page.press('+ ADD SOURCE')
  expect(page.button('ADD SOURCE')?.disabled).toBe(true)
  await page.type('Customs', 'input[placeholder^="e.g. Alexandria"]')
  await page.type('https://customs.example', 'input[placeholder="https://…"]')
  server.answers['rpc.fn_lex_source_save'] = NO
  await page.press('ADD SOURCE')
  expect(page.button('ADD SOURCE')).toBeDefined()
  server.answers['rpc.fn_lex_source_save'] = null
  await page.press('ADD SOURCE')
  expect(last('fn_lex_source_save')).toMatchObject({ p_id: null, p_name: 'Customs', p_langs: ['ar'], p_notes: null })
  expect(page.button('ADD SOURCE')).toBeUndefined()
})

it('search words are added, changed and stopped, and never saved empty', async () => {
  await open({ 'rpc.fn_lex_query_save': NO })
  const words = 'input[placeholder^="مثال"]'
  await page.type('جمارك', words)
  await page.press('+ ADD QUERY')
  expect(page.at.querySelector<HTMLInputElement>(words)?.value).toBe('جمارك')
  server.answers['rpc.fn_lex_query_save'] = null
  await page.press('+ ADD QUERY')
  expect(last('fn_lex_query_save')).toMatchObject({ p_id: null, p_query: 'جمارك', p_lang: 'ar', p_note: null })
  expect(page.at.querySelector<HTMLInputElement>(words)?.value).toBe('')

  await pressIn('customs law', 'EDIT')
  const edited = 'input[dir=auto]'
  await page.type(' ', edited)
  expect(page.button('SAVE')?.disabled).toBe(true)
  await page.type('customs decree', edited)
  await pressIn('قرار', 'USE AGAIN')
  expect(last('fn_lex_query_save')).toMatchObject({ p_id: 9, p_retired: false })
  expect(page.at.querySelector<HTMLInputElement>(edited)?.value).toBe('customs decree')
  await page.press('SAVE')
  expect(last('fn_lex_query_save')).toMatchObject({ p_id: 8, p_query: 'customs decree', p_note: 'basics' })
  expect(page.at.querySelector(edited)).toBeNull()
})
