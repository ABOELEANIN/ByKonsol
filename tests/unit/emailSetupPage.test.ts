// @vitest-environment jsdom
// E-MAIL SETUP: the mailboxes of a person and of the functions, and the sign-ins the Portal Super Admin sets up.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import EmailSetupClient from '@/features/messaging/components/EmailSetupClient'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('@/features/messaging/components/Composer', () => ({ default: () => 'WRITING' }))

let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const NO = { error: { message: 'Not allowed' } }
const BOX = {
  ...{ id: 'b1', email_address: 'mona@example.com', provider: 'imap', is_active: true, sync_status: 'ok' },
  ...{ last_synced_at: null, sync_error: null },
}
const open = async (given: object = {}, admin = true) => {
  server = fakeDb({
    ...{ user_mailboxes: BOX, departments: [{ id: 'd1', name: 'Customs', display_order: 1, is_active: false }] },
    functions: [
      { id: 'f1', name: 'Broker', module_code: 'FOU', department_id: 'd1', display_order: 1, is_active: true },
      { id: 'f2', name: 'Archive', module_code: null, department_id: null, display_order: 2, is_active: false },
    ],
    ...given,
  })
  backend.is = server.db
  const who = { companyId: 'c1', companyName: 'Home', isCompanyAdmin: admin, myEmail: 'mona@example.com' }
  page = await partOf(EmailSetupClient, who)
  await page.unfold()
}
const last = (name: string) => [...page.at.querySelectorAll('button')].filter(b => b.textContent === name).at(-1)
beforeEach(() => window.history.replaceState(null, '', '/email-setup'))
afterEach(async () => {
  await page.leave()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('mailboxes that could not be read are not called unconnected', async () => {
  await open({ user_mailboxes: NO })
  expect(page.at.querySelector('[role=alert]')?.textContent).toContain('Not allowed')
  expect(page.text()).not.toContain('No personal mailbox connected yet')
  expect(page.button('CONNECT')).toBeUndefined()
  server.answers.user_mailboxes = null
  await page.press('TRY AGAIN')
  await page.unfold()
  expect(page.text()).toContain('No personal mailbox connected yet')
  expect(page.at.querySelector('[role=alert]')).toBeNull()
})

it('shows one mailbox for each function, under its department', async () => {
  const shared = { ...BOX, id: 'b2', function_id: 'f1', email_address: 'broker@example.com' }
  await open({ organization_mailboxes: [{ ...shared, sync_status: 'error', sync_error: 'Wrong password' }] })
  for (const text of ['1 OF 2 CONNECTED', 'CUSTOMS · SWITCHED OFF', 'NO DEPARTMENT', 'FUNCTION SWITCHED OFF'])
    expect(page.text()).toContain(text)
  expect(page.text()).toContain('Wrong password')
})

it('a person without the right to it sees only the own mailbox', async () => {
  await open({}, false)
  expect(page.text()).toContain('mona@example.com')
  expect(page.text()).not.toContain('SHARED MAILBOXES')
  expect(server.calls.some(c => c.on === 'organization_mailboxes')).toBe(false)
})

it('is read now, written from, and disconnected after a second question', async () => {
  await open({ 'rpc.fn_email_sync_now': NO }, false)
  await page.press('SYNC NOW')
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_email_sync_now'] = null
  await page.press('SYNC NOW')
  expect(page.text()).toContain('Sync started.')
  await page.press('COMPOSE')
  expect(page.text()).toContain('WRITING')
  await page.press('DISCONNECT')
  await page.press('KEEP')
  await page.press('DISCONNECT')
  server.answers['rpc.fn_email_disconnect'] = NO
  await page.press('DISCONNECT')
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_email_disconnect'] = null
  server.answers.user_mailboxes = { ...BOX, is_active: false }
  await page.press('DISCONNECT')
  await page.press('DISCONNECT')
  expect(server.last('rpc.fn_email_disconnect', 'call')).toEqual({ p_kind: 'personal', p_mailbox: 'b1' })
  expect(page.text()).toContain('No personal mailbox connected yet')
})

it('while the first mail is fetched the page looks again by itself', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
  await open({ user_mailboxes: { ...BOX, sync_status: 'pending' } }, false)
  const reads = () => server.calls.filter(c => c.on === 'user_mailboxes').length
  const before = reads()
  server.answers.user_mailboxes = BOX
  await act(async () => void (await vi.advanceTimersByTimeAsync(8000)))
  expect(reads()).toBe(before + 1)
  await act(async () => void (await vi.advanceTimersByTimeAsync(8000)))
  expect(reads()).toBe(before + 1)
})

it.each([
  ['?google=mona@example.com', 'mona@example.com connected with Google.'],
  ['?oauth_ok=mona@example.com&via=Microsoft', 'mona@example.com connected with Microsoft.'],
  ['?oauth_error=Refused', 'Refused'],
])('back from the sign-in with %s it says how that went', async (query, text) => {
  window.history.replaceState(null, '', `/email-setup${query}`)
  await open({}, false)
  expect(page.text()).toContain(text)
  expect(window.location.search).toBe('')
})

it('the Super Admin saves the app that signs people in; a kept secret stays', async () => {
  const written: string[] = []
  const clipboard = { writeText: vi.fn(async (text: string) => void written.push(text)) }
  vi.stubGlobal('navigator', Object.create(navigator, { clipboard: { value: clipboard } }))
  await open({ 'rpc.is_platform_admin': true, 'rpc.fn_google_oauth_status': { ready: true, client_id: 'old' } }, false)
  expect(page.text()).toContain('MICROSOFT SIGN-IN · PORTAL SUPER ADMIN · NOT SET UP')
  await page.press('CHANGE')
  clipboard.writeText.mockRejectedValueOnce(new Error('denied'))
  await page.press('COPY')
  expect(page.button('COPIED')).toBeUndefined()
  await page.press('COPY')
  expect(page.button('COPIED')).toBeDefined()
  expect(written[0]).toMatch(/\/api\/email\/oauth\/google\/callback$/)
  await page.type('new', 'input[placeholder^="1234-abc"]')
  server.answers['rpc.fn_set_google_oauth'] = NO
  await page.press('SAVE')
  expect(page.text()).toContain('Not allowed')
  server.answers['rpc.fn_set_google_oauth'] = null
  await page.press('SAVE')
  expect(server.last('rpc.fn_set_google_oauth', 'call')).toEqual({ p_client_id: 'new', p_client_secret: null })
  expect(page.text()).toContain('Google sign-in saved')

  await page.press('SET UP')
  await page.type('app', 'input[placeholder^="1234abcd"]')
  expect(page.button('SAVE')?.disabled).toBe(true)
})

it('sign-ins that could not be read are not shown as switched off', async () => {
  await open({ 'rpc.is_platform_admin': true, 'rpc.fn_google_oauth_status': NO }, false)
  expect(page.text()).toContain('Not allowed')
  expect(page.text()).not.toContain('NOT SET UP')
})

it('a mailbox is connected by its servers after a test', async () => {
  const answers = [{ ok: false, imap: { ok: false, error: 'Wrong user' }, smtp: { ok: true } }, { ok: true }]
  const fetched = vi.fn(async () => ({ ok: true, json: async () => answers.shift() }))
  vi.stubGlobal('fetch', fetched)
  await open({ user_mailboxes: null }, false)
  await page.press('CONNECT')
  await page.type('imap', 'select')
  await page.type('mail.example.com', 'input[placeholder="mail.yourcompany.com"]')
  const [, out] = page.at.querySelectorAll<HTMLInputElement>('input[placeholder="mail.yourcompany.com"]')
  out?.setAttribute('data-out', '')
  await page.type('smtp.example.com', '[data-out]')
  await page.type(['any', 'words'].join(' '), 'input[autocomplete="new-password"]')
  expect(last('SAVE & START SYNC')?.disabled).toBe(true)
  await page.press('TEST CONNECTION')
  expect(page.text()).toContain('Wrong user')
  expect(page.text()).toContain('Sending mail (SMTP) works')
  await page.press('TEST CONNECTION')
  server.answers['rpc.fn_email_save_imap'] = 'b9'
  await page.press('SAVE & START SYNC')
  expect(server.last('rpc.fn_email_sync_now', 'call')).toEqual({ p_kind: 'personal', p_mailbox: 'b9' })
  expect(page.text()).toContain('Mailbox connected.')
})

it('an unfinished sign-in of Google or Microsoft says who has to switch it on', async () => {
  await open({}, false)
  await page.press('RECONNECT')
  await page.type('gmail-oauth', 'select')
  expect(page.text()).toContain('switch on Google sign-in')
  expect(page.button('CONTINUE TO GOOGLE')?.disabled).toBe(true)
  await page.type('outlook-oauth', 'select')
  expect(page.text()).toContain('switch on Microsoft sign-in')
  expect(page.button('CONTINUE TO MICROSOFT')?.disabled).toBe(true)
})
