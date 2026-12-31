// @vitest-environment jsdom
// CUSTOMS FILES as a person uses it (docs/adr/0074): the first question, a route with its reason, the checklist, what customs did, the modules.
import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { FilesClient } from '@/features/clearance'
import {
  codeWords,
  eventName,
  factOptions,
  itemFields,
  firstPurpose,
  movementOf,
  notGone,
  purposeOptions,
  reportOf,
  say,
  sentMovement,
  summary,
  type CustomsFile,
  type Home,
  type Item,
  type Listed,
  type Route,
  type State,
} from '@/features/clearance/lib/files'
import * as words from '@/features/clearance/lib/words'

const listed: Listed = {
  ...{ id: 'f1', shipment_id: 's1', reference: 'DEMO-FIN-FCL-0001', part_no: 1, parts: 2, flow: 'FIN', mode: 'OFR' },
  ...{ route: null, purpose: null, verdict: null, state: 'QUESTION', holds: 0, opened_on: '2026-12-01', days: 3 },
  ...{ eta: null, due_on: '2026-12-02', owner: null, office: null, next: null, open_items: 0 },
}
const HOME: Home = {
  ...{ organization: 'o1', may_approve: true, may_prepare: true, people: [{ id: 'u1', name: 'Mona' }] },
  files: [listed, { ...listed, id: 'f2', part_no: 2, state: 'RELEASED', holds: 1, due_on: null }],
}
const source = {
  ...{ code: 'EG-LAW', regulation: 'Customs law', article: '1', says: 'What it says', url: 'https://example.com' },
  ...{ evidence: 'OFFICIAL', status: 'DRAFT' },
}
const route: Route = {
  ...{ code: 'IM01', regime: 'HOME_USE', built: 'LEDGER', sources: [source], needs_earlier: false },
  fits: { IP01: 'ALLOWED', IP06: 'CONDITIONAL', IP03: 'PENDING', EP08: 'OUT' },
}
const item: Item = {
  ...{ id: 5, step: 'INVOICE', kind: 'DOC', stage: 'PREPARE', only_when: false, who: 'IMPORTER', status: 'OPEN' },
  ...{ reference: null, valid_until: null, note: null, by: null, on: null },
}
const none = {
  ...{ submitted: false, registered: false, released: false, released_packages: null, left_customs: false },
  ...{ left_packages: null, holds: 0 },
}
const FILE: CustomsFile = {
  ...{ state: 'QUESTION', facts: none, routes: [], items: [], events: [], reports: [], declarations: [], papers: [] },
  ...{ rules_changed: false, modules: [], checks: [] },
  file: {
    ...{ id: 'f1', shipment_id: 's1', reference: 'DEMO-FIN-FCL-0001', part_no: 1, covers: null, from_place: null },
    ...{ to_place: null, use_code: null, earlier: null, earlier_ref: null, purpose: null, route: null, verdict: null },
    ...{ rules: null, regime: null, built: null, owner_id: null, due_on: null, ready_at: null },
  },
}
const answered = { ...FILE.file, from_place: 'OVERSEAS', to_place: 'MAINLAND', use_code: 'USE' }
const event = {
  ...{ id: 9, kind: 'RELEASED', on: '2026-12-05', reference: 'R-1', packages: 10, note: null, takes_back: null },
  ...{ by: 'Mona', back: false },
}

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>>
afterEach(() => page?.leave())
async function open(file: Partial<CustomsFile> | null, more: object = {}) {
  server = fakeDb({ 'rpc.fn_file_home': HOME, 'rpc.fn_file_get': { ...FILE, ...file }, ...more })
  client.db = server.db
  page = await partOf(FilesClient, {})
  if (file) await page.press('OPEN')
}
const sent = (fn: string) => server.last(`rpc.${fn}`, 'call')
const shown = () => document.body.textContent ?? ''

describe('the list', () => {
  it('counts what is open, at customs, held and late', async () => {
    await open(null)
    expect(page.text()).toContain('DEMO-FIN-FCL-0001 / 1')
    expect(page.text()).toContain('Held by an authority')
    expect(summary(HOME.files, '2026-12-03')).toEqual({ open: 2, before: 1, atCustoms: 1, held: 1, late: 1 })
  })
  it('says that only a shipment opens a file, and why nothing came', async () => {
    await open(null, { 'rpc.fn_file_home': { ...HOME, files: [] } })
    expect(page.text()).toContain('it is never opened without a shipment')
    await page.leave()
    await open(null, { 'rpc.fn_file_home': { error: { message: 'No connection' } } })
    expect(page.text()).toContain('No connection')
  })
  it('shows every route with its sources and says that no lawyer approved them', async () => {
    const rule = { ...route, direction: 'IN', version: 1, modules: ['LCM'] }
    await open(null, {
      'rpc.fn_file_rules': { routes: [rule, { ...rule, code: 'TR02', regime: null, built: 'COUNT', fits: {} }] },
    })
    await page.press('ROUTES AND RULES')
    for (const word of [
      'Resale or trading',
      'Waits for a legal review',
      'Customs law',
      'Not approved by a reviewer yet',
      'on the tab GOODS, no money',
    ])
      expect(page.text().toLowerCase()).toContain(word.toLowerCase())
    expect(page.text()).not.toContain('Supplies to ships')
    await page.press('CUSTOMS FILES')
    expect(page.text()).toContain('DEMO-FIN-FCL-0001')
  })
})

describe('checked by Customs', () => {
  const check = { subject: 's', title: null, detail: null, print: 'p1', why: null, by: null, on: null }
  it('confirms a number, and sends a paper back only with a reason', async () => {
    await open({
      checks: [
        { ...check, kind: 'INVOICE', title: 'INV-7', state: 'OPEN' },
        { ...check, kind: 'ACID', title: '1000000000000000001', state: 'CHANGED', by: 'Mona', on: '2026-12-05' },
      ],
    })
    await page.press('CHECKED BY CUSTOMS')
    expect(page.text()).toContain('Changed since the check')
    await page.press('SEND BACK')
    await page.type('Weights are missing', '[aria-label="Reason"]')
    await page.press('SEND BACK')
    expect(sent('fn_data_check_save')).toEqual({
      p: { id: 'f1', kind: 'INVOICE', subject: 's', print: 'p1', ok: false, why: 'Weights are missing' },
    })
    await page.press('CONFIRM')
    expect(sent('fn_data_check_save')).toMatchObject({ p: { ok: true } })
  })
  it('decides the HS code: a confirmed one waits for another code', async () => {
    await open({ checks: [{ ...check, kind: 'HS', title: 'SHIRT', detail: '610910', state: 'OK', by: 'Mona' }] })
    await page.press('CHECKED BY CUSTOMS')
    expect(page.button('CONFIRM')).toHaveProperty('disabled', true)
    await page.type('6109', '[aria-label="HS code of the goods"]')
    expect(page.button('CONFIRM')).toHaveProperty('disabled', true)
    await page.type('610990', '[aria-label="HS code of the goods"]')
    await page.press('CONFIRM')
    expect(sent('fn_data_check_save')).toMatchObject({ p: { kind: 'HS', ok: true, hs: '610990' } })
  })
  it('says that nothing is there to check', async () => {
    await open({})
    await page.press('CHECKED BY CUSTOMS')
    expect(page.text()).toContain('This shipment has no data to check yet.')
  })
})

describe('the movement and the route', () => {
  it('asks the first question and sends unknown as unknown, never as no', async () => {
    await open({})
    expect(page.text()).toContain('WHAT WILL HAPPEN TO THEM')
    await page.fill('WHERE ARE THE GOODS NOW', 'OVERSEAS')
    await page.press('SAVE')
    expect(sent('fn_file_answer')).toEqual({
      p: expect.objectContaining({ id: 'f1', from_place: 'OVERSEAS', earlier: null, earlier_ref: '' }),
    })
    const yes = { ...movementOf({ ...FILE, file: { ...FILE.file, earlier: true, earlier_ref: 'D-1' } }) }
    expect(sentMovement(yes)).toMatchObject({ earlier: true, earlier_ref: 'D-1' })
  })
  it('opens with the purpose that the capacity of the shipment proposes', () => {
    const file = { ...FILE, capacity: { code: 'IPD', purposes: ['IP02'] } }
    const options = [{ code: 'IP01' }, { code: 'IP02' }]
    expect(firstPurpose(file, 'IM01', options)).toBe('IP02')
    expect(firstPurpose(file, 'IM01', [{ code: 'IP01' }])).toBeNull()
    expect(firstPurpose({ ...FILE, capacity: null }, 'IM01', options)).toBeNull()
    const taken = { ...file, file: { ...FILE.file, route: 'IM01', purpose: 'IP01' } }
    expect(firstPurpose(taken, 'IM01', options)).toBe('IP01')
  })
  it('takes a route only with a purpose, and shows the answer of the rules beside it', async () => {
    await open({ file: answered, routes: [route] })
    expect(page.button('TAKE THIS ROUTE')?.disabled).toBe(true)
    await page.type('IP03', 'select[aria-label^="Purpose for"]')
    expect(page.text()).toContain(words.REASONS.PENDING)
    await page.press('TAKE THIS ROUTE')
    expect(sent('fn_file_choose')).toEqual({ p: { id: 'f1', route: 'IM01', purpose: 'IP03' } })
  })
  it('asks for a review when nothing fits, never the ordinary release', async () => {
    await open({ file: answered })
    expect(page.text()).toContain('No route covers this movement')
    await page.type('Which way?', 'input[aria-label="Question for the reviewer"]')
    await page.press('ASK FOR A LEGAL REVIEW')
    expect(sent('fn_file_step')).toEqual({ p: { id: 'f1', action: 'REVIEW_ASKED', note: 'Which way?' } })
  })
  it('a route without known purposes waits for a review; one that needs an earlier declaration offers nothing', () => {
    expect(purposeOptions(route).map(p => p.code)).toEqual(['IP01', 'IP06', 'IP03'])
    expect(purposeOptions({ ...route, fits: {} }).every(p => p.verdict === 'PENDING')).toBe(true)
    expect(purposeOptions({ ...route, fits: {}, needs_earlier: true })).toEqual([])
  })
})

describe('the work on a file', () => {
  const chosen = { ...answered, route: 'IM01', purpose: 'IP01', verdict: 'ALLOWED' as const }
  it('writes a paper of the checklist down with its number', async () => {
    await open({
      state: 'PREPARE',
      file: chosen,
      items: [item, { ...item, id: 6, only_when: true }],
      rules_changed: true,
    })
    expect(page.text()).toContain('The rules of this route changed')
    await page.press('CHECKLIST')
    await page.press('WRITE DOWN')
    const window = document.body.querySelectorAll<HTMLInputElement>('input[type=text], input:not([type])')
    expect(window.length).toBeGreaterThan(0)
    expect(itemFields(item)[0].options?.map(o => o.value)).toEqual(['OPEN', 'DONE'])
    expect(itemFields({ ...item, only_when: true })[0].options?.map(o => o.value)).toContain('NOT_NEEDED')
  })
  it('sends the decision with its note, and splits a file', async () => {
    await open({ state: 'PREPARE', file: chosen, items: [{ ...item, status: 'DONE' }] })
    await page.type('Broker Ali', 'input[aria-label="Who checked the rules of this route"]')
    await page.press('READY FOR THE DECLARATION')
    expect(sent('fn_file_step')).toEqual({ p: { id: 'f1', action: 'READY', note: 'Broker Ali' } })
    await page.press('SPLIT THE FILE')
    await page.type('400 kg', 'input[aria-label="Which goods go into the new part"]')
    await page.press('NEW PART FOR OTHER GOODS')
    expect(sent('fn_file_step')).toEqual({ p: { id: 'f1', action: 'SPLIT', note: '400 kg' } })
    await page.press('ALL CUSTOMS FILES')
    expect(page.text()).toContain('Open files')
  })
  it('keeps the decision for a person who may take it', async () => {
    await open({ state: 'PREPARE', file: chosen }, { 'rpc.fn_file_home': { ...HOME, may_approve: false } })
    expect(page.button('READY FOR THE DECLARATION')?.disabled).toBe(true)
  })
  it('shows what customs did, what has not left yet, and a declaration under another regime', async () => {
    await open({
      ...{ state: 'LEFT', file: { ...chosen, regime: 'HOME_USE' } },
      facts: {
        ...none,
        submitted: true,
        registered: true,
        released: true,
        released_packages: 10,
        left_customs: true,
        left_packages: 6,
      },
      events: [event, { ...event, id: 10, kind: 'LEFT', packages: 6 }, { ...event, id: 11, kind: 'HOLD', back: true }],
      declarations: [{ id: 'd1', no: null, type: 'ICD', regime: 'DRAWBACK', status: 'DRAFT', fits: false }],
    })
    await page.press('AT CUSTOMS')
    expect(page.text()).toMatch(/have not left:\s*4/)
    expect(page.text()).toContain('This is not the regime of the route.')
    expect(page.text()).toContain('Taken back')
    await page.press('+ WRITE DOWN WHAT HAPPENED')
    expect(shown()).toContain('NUMBER OR PAPER THAT PROVES IT')
    await page.press('HISTORY')
    expect(page.text()).toContain('Goods left customs')
    await page.press('PAPERS')
    expect(page.text()).toContain('No papers yet')
  })
  it('offers only what the order of things allows; a hold comes before the release', () => {
    const next = (state: State, holds = 0) => factOptions({ state, facts: { ...none, holds } }).map(o => o.value)
    expect(next('PREPARE')).toEqual([])
    expect(next('READY')).toEqual(['SUBMITTED'])
    expect(next('REGISTERED')).toContain('RELEASED')
    expect(next('REGISTERED', 1)).toEqual(['HOLD_OVER', 'HOLD', 'INSPECTED', 'ASSESSED', 'CANCELLED'])
    expect(notGone({ ...FILE, facts: { ...none, released_packages: 3 } })).toBeNull()
  })
  it('shows the word of the broker beside the file, and a person checks a line before it counts', async () => {
    const report = {
      ...{ id: 1, code: 'FILED', on: '2026-12-04', reference: 'DEC-77', note: null, broker: 'Safe Broker' },
      job: 'CLR-0001',
    }
    const reports = [report, { ...report, id: 2, code: 'DUTY_PAID' }, { ...report, id: 3, code: 'RELEASED' }]
    await open({ state: 'READY', file: chosen, reports })
    await page.press('AT CUSTOMS')
    expect(page.text()).toContain('Safe Broker · CLR-0001')
    expect(page.text()).toContain('not on one part of it')
    await page.press('CHECK AND WRITE DOWN')
    expect(server.last('rpc.fn_file_event_save', 'call')).toBeUndefined()
    const window = [...document.body.querySelectorAll('input')].map(i => i.value)
    expect(window).toContain('DEC-77')
    expect(window).toContain('2026-12-04')
  })
  it('offers a report only when its turn has come and it is not written down', () => {
    const report = { id: 1, code: 'RELEASED', on: '2026-12-04', reference: null, note: null, broker: 'B', job: 'C' }
    const at = (state: State, events = FILE.events, code = 'RELEASED') =>
      reportOf({ ...report, code }, { state, facts: none, events })
    expect(at('READY').form).toBeNull()
    expect(at('REGISTERED').form).toMatchObject({ kind: 'RELEASED', reference: '' })
    expect(at('REGISTERED', [event])).toEqual({ counts: true, written: true, form: null })
    expect(at('REGISTERED', [{ ...event, back: true }]).written).toBe(false)
    expect(at('REGISTERED', [], 'DUTY_PAID')).toEqual({ counts: false, written: false, form: null })
  })
  it('leads to the modules of the route that are switched on', async () => {
    const modules = [
      { code: 'DRW', on: true, applies: false },
      { code: 'LCM', on: true, applies: true },
      { code: 'COO', on: false, applies: true },
    ]
    await open({ file: chosen, state: 'PREPARE', modules })
    await page.press('COMPLIANCE MODULES')
    const links = [...page.at.querySelectorAll('a')].map(a => a.getAttribute('href'))
    expect(links).toEqual(['/customs/landed-cost'])
    expect(page.text()).toContain('Switched off in the settings')
  })
})

describe('words', () => {
  const folder = 'supabase/migrations/'
  const name = readdirSync(folder).find(f => f.endsWith('_customs_file_of_a_shipment.sql'))
  const sql = readFileSync(`${folder}${name}`, 'utf8')
  /** The codes in the first column of the rows that the migration puts into a table of rules */
  const codes = (table: string) => {
    const rows = sql.slice(sql.indexOf(`insert into cst.${table}`)).split(/;\n/)[0]
    return [...rows.matchAll(/^\s*\('([A-Z0-9_]+)'/gm)].map(x => x[1])
  }
  it('every route, purpose and step of the database has words', () => {
    const known: [string, Record<string, string>[]][] = [
      ['file_route', [words.ROUTES, words.CONDITIONS]],
      ['file_step', [words.STEPS]],
    ]
    for (const [table, lists] of known) {
      expect(codes(table).length, table).toBeGreaterThan(30)
      for (const list of lists)
        expect(
          codes(table).filter(c => !(c in list)),
          table,
        ).toEqual([])
    }
    expect(say(words.ROUTES, null)).toBe('—')
    expect(eventName('SOMETHING_NEW')).toBe('SOMETHING_NEW')
    // the history shows words where the database keeps codes
    expect(codeWords('IM01 / IP02')).toEqual([words.ROUTES.IM01, words.PURPOSES.IP02])
    expect(codeWords('OVERSEAS > MAINLAND > PROCESS')).toEqual(['Abroad', 'Mainland Egypt', 'Used in production'])
    expect(codeWords(null)).toEqual(['—'])
  })
})
