// @vitest-environment jsdom
// The new password from a mail, the choice of a director at sign-in, the import of a workbook and the website assistant.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const { client, router, at, leaked, workbook } = vi.hoisted(() => ({
  client: { db: {} as object },
  router: { replace: vi.fn(), refresh: vi.fn() },
  at: { path: '/home' },
  leaked: { is: false },
  workbook: { sheets: {} as Record<string, unknown[][]> },
}))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('next/navigation', () => ({ usePathname: () => at.path, useRouter: () => router }))
vi.mock('@/shared/lib/password', async original => ({
  ...(await original<object>()),
  leakedPassword: async () => leaked.is,
}))
vi.mock('@/features/master-data/components/masterTablesShared', async original => ({
  ...(await original<object>()),
  loadXLSX: async () => ({
    read: () => ({ SheetNames: Object.keys(workbook.sheets), Sheets: workbook.sheets }),
    utils: { sheet_to_json: (sheet: unknown) => sheet },
  }),
}))
import { AuthRetryableFetchError } from '@supabase/supabase-js'
import DirectorHome from '@/features/director/components/DirectorHome'
import { ImportDrawer } from '@/features/master-data/components/ImportDrawer'
import AssistantPanel from '@/features/platform/components/website/AssistantPanel'
import ResetClient from '@/features/signup/components/ResetClient'

let part: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
let server: ReturnType<typeof fakeDb>
const NO = { error: { message: 'Not allowed' } }
const OFFLINE = { error: new AuthRetryableFetchError('offline', 0) }
const flash = vi.fn()
beforeEach(() => {
  vi.clearAllMocks()
  sessionStorage.clear()
  leaked.is = false
  at.path = '/home'
})
afterEach(() => part.leave())

describe('a new password from the link in a mail', () => {
  const TYPED = ['invented', 'words', '1'].join(' ')
  const auth = {
    verifyOtp: vi.fn(),
    updateUser: vi.fn(),
    signOut: vi.fn(),
    mfa: { getAuthenticatorAssuranceLevel: vi.fn(), listFactors: vi.fn(), challengeAndVerify: vi.fn() },
  }
  async function open(address = '/reset?token_hash=abc') {
    window.history.replaceState(null, '', address)
    for (const f of [auth.verifyOtp, auth.updateUser, auth.signOut, auth.mfa.challengeAndVerify])
      f.mockReset().mockResolvedValue({ error: null })
    auth.mfa.getAuthenticatorAssuranceLevel.mockReset().mockResolvedValue({ data: null })
    auth.mfa.listFactors.mockReset().mockResolvedValue({ data: { totp: [{ id: 'f1', status: 'verified' }] } })
    server = fakeDb()
    client.db = { ...server.db, auth }
    part = await partOf(ResetClient, {})
  }
  const submit = () =>
    act(
      async () =>
        void part.at.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
    )
  const type = async (one = TYPED, two = one) => {
    await part.type(one, '[aria-label="New password"]')
    await part.type(two, '[aria-label="Confirm new password"]')
    await submit()
  }

  it('without a link there is only the way to a new one', async () => {
    await open('/reset')
    expect(part.text()).toContain('This link no longer works')
    expect(part.at.querySelector('a[href="/forgot"]')).not.toBeNull()
  })

  it('takes the link out of the address, and spends it only for a good password', async () => {
    await open()
    expect(window.location.search).toBe('')
    await type('short')
    expect(part.text()).toContain('Use at least 8 characters, with letters and numbers')
    await type(TYPED, 'something else 1')
    expect(part.text()).toContain('The two passwords do not match')
    leaked.is = true
    await type()
    expect(part.text()).toContain('found in a data leak')
    expect(auth.verifyOtp).not.toHaveBeenCalled()
    leaked.is = false
    auth.updateUser.mockResolvedValueOnce({
      error: new Error('New password should be different from the old password'),
    })
    await type()
    expect(part.text()).toContain('Choose a password you have not used before')
    await type()
    expect(auth.verifyOtp).toHaveBeenCalledTimes(1)
    expect(server.calls.map(c => c.on)).toEqual(['rpc.fn_password_changed'])
    expect(auth.signOut).toHaveBeenCalledWith({ scope: 'others' })
  })

  it('a lost connection is not a used link', async () => {
    await open()
    auth.verifyOtp.mockResolvedValueOnce(OFFLINE).mockResolvedValueOnce({ error: new Error('expired') })
    await type()
    expect(part.text()).toContain('Something went wrong. Please try again')
    await type()
    expect(part.text()).toContain('This link no longer works')
  })

  it('a person with two-step sign-in gives the code first', async () => {
    await open()
    auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({ data: { nextLevel: 'aal2', currentLevel: 'aal1' } })
    await type()
    expect(auth.updateUser).not.toHaveBeenCalled()
    auth.mfa.challengeAndVerify.mockResolvedValueOnce(OFFLINE).mockResolvedValueOnce({ error: new Error('wrong') })
    await part.type('12x3 456')
    await submit()
    expect(part.text()).toContain('Something went wrong')
    expect(part.at.querySelector('input')?.value).toBe('123 456')
    await submit()
    expect(part.text()).toContain('That code did not work')
    expect(part.at.querySelector('input')?.value).toBe('')
    await part.type('654321')
    await submit()
    expect(auth.mfa.challengeAndVerify).toHaveBeenLastCalledWith({ factorId: 'f1', code: '654321' })
    expect(auth.updateUser).toHaveBeenCalledWith({ password: TYPED })
  })
})

describe('a director who is also a manager', () => {
  async function open(given: Record<string, unknown> = {}) {
    server = fakeDb({
      'rpc.fn_act_as_current': { director: true, manager_customer_id: 'nile', internal_user_id: 'x' },
      'rpc.fn_director_overview': [
        { id: 'nile', name: 'Nile', i_am_lm: true },
        { id: 'delta', name: 'Delta' },
      ],
      'rpc.fn_act_as_internal_stop': true,
      'rpc.fn_act_as_manager_stop': true,
      'rpc.fn_act_as_manager_start': NO,
      ...given,
    })
    client.db = server.db
    part = await partOf(DirectorHome, {})
  }
  const choose = (name: string) =>
    act(async () => [...part.at.querySelectorAll('button')].find(b => b.textContent?.includes(name))?.click())
  const asked = () => server.calls.map(c => c.on.replace('rpc.fn_', '')).slice(2)

  it('chooses once; a refusal is told and nothing is chosen', async () => {
    at.path = '/inbox'
    await open()
    expect(part.text()).not.toContain('Delta')
    await choose('Nile')
    expect(part.text()).toContain('Not allowed')
    expect(sessionStorage).toHaveLength(0)
    await choose('LOGISTICS DIRECTOR')
    expect(asked()).toContain('act_as_manager_stop')
    expect(router.replace).toHaveBeenCalledWith('/director')
    expect(part.text()).toBe('')
    await part.leave()
    await open()
    expect(server.calls).toEqual([])
  })

  it('without a seat as manager goes to the page of the directors', async () => {
    await open({ 'rpc.fn_act_as_current': { director: true }, 'rpc.fn_director_overview': [] })
    expect(router.replace).toHaveBeenCalledWith('/director')
  })

  it('what could not be read is asked again on the next page', async () => {
    await open({ 'rpc.fn_director_overview': NO })
    expect(part.text()).toBe('')
    expect(sessionStorage).toHaveLength(0)
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('anybody else stays where they are', async () => {
    await open({ 'rpc.fn_act_as_current': { director: false } })
    expect(server.calls).toHaveLength(1)
    expect(router.replace).not.toHaveBeenCalled()
  })
})

describe('the import of a workbook', () => {
  const onDone = vi.fn()
  async function open(given: Record<string, unknown> = {}) {
    workbook.sheets = {
      IDX: [
        ['CODE', 'TABLE', 'GROUP', 'TYPE', 'KEY'],
        ['CNT', 'Countries', 'Core', 'Lookup', 'CODE'],
        ['ORD', 'Orders', 'Core', 'Transaction', 'NO'],
      ],
      CNT: [['CODE', 'NAME'], ...Array.from({ length: 501 }, (_, i) => [`C${i}`, 'x'])],
      ORD: [['NO'], ['1']],
    }
    server = fakeDb({
      'rpc.mdx_access_defaults': [{ code: 'ORD', lm: 'O', int: 'N', ext: 'N' }],
      ...given,
    })
    client.db = server.db
    part = await partOf(ImportDrawer, {
      ...{ supabase: server.db as never, flash, companies: [{ id: 'nile', name: 'Nile' }], onClose: vi.fn(), onDone },
    })
  }
  const give = () =>
    act(async () => {
      const box = part.at.querySelector<HTMLInputElement>('input[type=file]')!
      Object.defineProperty(box, 'files', { value: [new File(['x'], 'book.xlsx')], configurable: true })
      Object.defineProperty(box, 'value', { value: '', writable: true, configurable: true })
      box.dispatchEvent(new Event('change', { bubbles: true }))
      await new Promise(done => setTimeout(done, 20))
    })
  const sent = () => server.calls.filter(c => c.on.endsWith('mdx_import')).map(c => c.value as Record<string, unknown>)

  it('rows of one organization need that organization; the others go to everybody', async () => {
    await open()
    await give()
    expect(part.text()).toContain('book.xlsx')
    await part.press('ALL')
    await part.press('IMPORT 2 TABLES')
    expect(flash).toHaveBeenLastCalledWith('Choose the organization that owns the per-organization tables', false)
    expect(sent()).toEqual([])
    await part.type('nile', 'select')
    await part.press('IMPORT 2 TABLES')
    expect(sent().map(s => [(s.p_rows as unknown[]).length, s.p_tenant])).toEqual([
      [500, null],
      [1, null],
      [1, 'nile'],
    ])
    expect(part.text()).toContain('Done: 2 tables, 502 rows imported.')
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('nothing is imported while it is not known whose tables they are', async () => {
    await open({ 'rpc.mdx_access_defaults': NO })
    await give()
    await part.press('ALL')
    expect(part.text()).toContain('Not allowed')
    expect(part.button('IMPORT 2 TABLES')?.disabled).toBe(true)
  })

  it('a refused table is named, and a workbook without tables says so', async () => {
    await open({ 'rpc.mdx_import': NO })
    await give()
    await part.press('NONE')
    await part.press('MASTER DATA ONLY')
    await part.press('IMPORT 1 TABLE')
    expect(flash).toHaveBeenLastCalledWith('CNT: Not allowed', false)
    expect(onDone).not.toHaveBeenCalled()
    workbook.sheets = { notes: [['x']] }
    await give()
    expect(part.text()).toContain('No table sheets found in this workbook.')
  })
})

describe('the website assistant', () => {
  const asked = (id: string, more = {}) => ({
    ...{ id, created_at: '2026-12-24T07:00:00Z', question: `${id}?`, reply: 'So', verdict: 'suspicious', reason: null },
    ...{ alert_status: null, alert_error: null, reviewed: false, visitor_hash: 'h', ...more },
  })
  async function open(given: Record<string, unknown> = {}) {
    server = fakeDb({
      site_content: { content: { title: 'Ask us', alert_email: 'a@example.com' } },
      site_assistant_log: [
        asked('Keys', { reason: 'Probing', alert_error: 'No mailbox' }),
        asked('Rules', { reviewed: true, alert_status: 'sent' }),
        asked('Price', { verdict: 'answer' }),
      ],
      'site_assistant_log.update': [{ id: 'Keys' }],
      ...given,
    })
    client.db = server.db
    part = await partOf(AssistantPanel, { flash })
  }

  it('shows the flagged questions first, and marks one as reviewed only when that was kept', async () => {
    await open({ 'site_assistant_log.update': [] })
    expect(part.text()).toContain('Flagged (1 new)')
    expect(part.text()).toContain('Email not sent: No mailbox')
    expect(part.text()).not.toContain('Price?')
    await part.press('Mark as reviewed')
    expect(flash).toHaveBeenLastCalledWith('Not saved', false)
    expect(part.text()).toContain('Flagged (1 new)')
    server.answers['site_assistant_log.update'] = [{ id: 'Keys' }]
    await part.press('Mark as reviewed')
    expect(part.text()).not.toContain('1 new')
    await part.press('All (3)')
    expect(part.text()).toContain('Price?')
  })

  it('checks the address, saves, and takes changes back', async () => {
    await open()
    await part.type('nobody', '[type=email]')
    await part.press('Save assistant settings')
    expect(flash).toHaveBeenLastCalledWith('Check the alert email address', false)
    await part.press('Undo changes')
    expect(part.button('Save assistant settings')?.disabled).toBe(true)
    await part.type('We help', 'textarea')
    server.answers['site_content.upsert'] = NO
    await part.press('Save assistant settings')
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    server.answers['site_content.upsert'] = null
    await part.press('Save assistant settings')
    expect(server.last('site_content', 'upsert')).toMatchObject({ content: { title: 'Ask us', knowledge: 'We help' } })
    expect(part.button('Undo changes')).toBeUndefined()
  })

  it('settings that cannot be read are not overwritten with the standard ones', async () => {
    await open({ site_content: NO })
    await part.type('We help', 'textarea')
    expect(part.text()).toContain('Not allowed')
    expect(part.text()).not.toContain('No flagged questions.')
    expect(part.button('Save assistant settings')?.disabled).toBe(true)
  })
})
