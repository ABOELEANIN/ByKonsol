// @vitest-environment jsdom
// The tab EXCEPTIONS: what waits for one, writing it down for named records, and another person's decision.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import { SettlementsClient } from '@/features/settlements'
import { newException, toSend, type Exception, type ExceptionsHome } from '@/features/settlements/lib/exceptions'

let server: ReturnType<typeof fakeDb>
let page: Awaited<ReturnType<typeof partOf<object>>>
afterEach(() => page?.leave())

const E: Exception = {
  ...{ id: 'e1', exception_no: 'EX-1', legal_basis: 'Letter 12', reason: 'Asked by the office' },
  ...{ valid_until: '2027-01-31', status: 'PROPOSED', ended: false, mine: false, day: '2026-12-26', by: 'Mona' },
  ...{ decider: null, items: [{ about: 'SETTLEMENT', label: 'ST-1 · SHIRT' }], papers: [] },
  events: [{ id: 1, action: 'PREPARED', day: '2026-12-26', note: null, by: 'Mona' }],
}
const HOME: ExceptionsHome = {
  organization: 'o1',
  exceptions: [E],
  waiting: [
    { about: 'SETTLEMENT', about_id: 's1', rule_name: '1.5 % · Customs Law', label: 'ST-1 · SHIRT', covered: false },
    { about: 'CLAIM', about_id: 'c1', rule_name: null, label: 'DB-1', covered: false },
    { about: 'CERTIFICATE', about_id: 'z1', rule_name: 'Decree 1', label: 'FC-1', covered: true },
  ],
}
const PAGE = { organization: 'o1', settlements: [], rules: [], found: [], lines: [], sources: [] }
async function open(home: object = HOME) {
  server = fakeDb({ 'rpc.fn_stl_home': PAGE, 'rpc.fn_exc_home': home })
  client.db = server.db
  page = await partOf(SettlementsClient, {})
  await page.press('EXCEPTIONS')
}
const because = async (label: string, reason: string) => {
  await page.press(label)
  await page.type(reason, '[aria-label="Reason"]')
  await page.press(label)
}
const step = () => (server.last('rpc.fn_exc_step', 'call') as { p: object }).p

describe('exceptions for unconfirmed rules', () => {
  it('sends only the ticked records, and never a tick as a field', () => {
    expect(toSend({ ...newException(['a', 'b']), 'record:b': 'false', exception_no: 'X' })).toEqual({
      ...{ exception_no: 'X', legal_basis: '', reason: '', valid_until: '', records: ['a'] },
    })
  })

  it('names what waits, and writes one down for the chosen records', async () => {
    await open()
    expect(page.text()).toContain('1.5 % · Customs Law')
    expect(page.text()).not.toContain('FC-1')
    await page.press('WRITE AN EXCEPTION')
    await page.fill('NUMBER OF THIS EXCEPTION', 'EX-2')
    await page.fill('LEGAL BASIS', 'Letter 13')
    await page.fill('REASON', 'Asked')
    await page.fill('LAST DAY', '2027-01-31')
    await page.press('DB-1')
    server.answers['rpc.fn_exc_save'] = { error: { message: 'This number is already used' } }
    await page.press('SAVE')
    expect(page.text()).toContain('This number is already used')
    server.answers['rpc.fn_exc_save'] = 'e2'
    await page.press('SAVE')
    expect(server.last('rpc.fn_exc_save', 'call')).toEqual({
      p: {
        ...{ exception_no: 'EX-2', legal_basis: 'Letter 13', reason: 'Asked', valid_until: '2027-01-31' },
        records: ['s1', 'c1'],
      },
    })
    expect(page.button('SAVE')).toBeUndefined()
    await page.press('+ NEW EXCEPTION')
    await page.press('CANCEL')
  })

  it('is approved, refused and taken back by another person', async () => {
    await open()
    await because('REFUSE', 'no letter')
    expect(step()).toEqual({ id: 'e1', action: 'REFUSE', note: 'no letter' })
    server.answers['rpc.fn_exc_home'] = { ...HOME, exceptions: [{ ...E, status: 'APPROVED', decider: 'Omar' }] }
    await page.press('APPROVE')
    expect(step()).toEqual({ id: 'e1', action: 'APPROVE', note: '' })
    server.answers['rpc.fn_exc_home'] = { waiting: [], exceptions: [{ ...E, status: 'TAKEN_BACK' }] }
    await because('TAKE BACK', 'changed')
    expect(step()).toMatchObject({ action: 'TAKE_BACK' })
    expect(page.text()).toContain('Taken back')
    expect(page.text()).toContain('Nothing waits for an exception.')
    expect(page.button('REFUSE')).toBeUndefined()
  })

  it('does not offer the approval to the one who prepared it, and says when one has ended', async () => {
    await open({ ...HOME, exceptions: [{ ...E, mine: true }] })
    expect(page.text()).toContain('You prepared this: another person has to approve it')
    expect(page.button('APPROVE')).toBeUndefined()
    await page.leave()
    await open({ ...HOME, exceptions: [{ ...E, status: 'APPROVED', ended: true }] })
    expect(page.text()).toContain('Ended')
  })

  it('says why nothing can be read', async () => {
    await open({ error: { message: 'Not allowed' } })
    expect(page.text()).toContain('Not allowed')
    server.answers['rpc.fn_exc_home'] = { exceptions: [], waiting: [] }
    await page.press('TRY AGAIN')
    expect(page.text()).toContain('No exceptions yet.')
  })
})
