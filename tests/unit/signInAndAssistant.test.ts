// @vitest-environment jsdom
// The pages between the password and the app, the assistant of the website, and the sign-in rules of the platform.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ChangePasswordPage from '@/app/account/password/page'
import MfaPage from '@/app/mfa/page'
import AssistantWidget from '@/components/landing/AssistantWidget'
import SuperSettingsClient from '@/features/admin/components/SuperSettingsClient'
import QuotationForm from '@/features/shipments/components/QuotationForm'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/x' }))

const NO = { error: { message: 'Not allowed' } }
let server: ReturnType<typeof fakeDb>
let page: Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  sessionStorage.clear()
  Object.values(router).forEach(go => go.mockClear())
  HTMLElement.prototype.scrollTo = vi.fn()
})
afterEach(async () => {
  await page.leave()
  vi.unstubAllGlobals()
})
const signIn = (auth: object) => {
  backend.is = { ...server.db, auth: { ...server.db.auth, ...auth } }
}
const submit = () =>
  act(
    async () =>
      void page.at.querySelector('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })),
  )

it('a new password is typed twice, is long enough and is not a leaked one', async () => {
  const updateUser = vi.fn(async (): Promise<{ error: object | null }> => ({ error: null }))
  signIn({ updateUser })
  let leaks = ''
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(leaks)),
  )
  page = await partOf(ChangePasswordPage, {})
  const both = async (one: string, two: string) => {
    await page.type(one, '[aria-label="NEW PASSWORD"]')
    await page.type(two, '[aria-label="CONFIRM PASSWORD"]')
    await submit()
    await act(() => new Promise(done => setTimeout(done, 20)))
  }
  const words = 'blue river stone'
  await both('short', 'short')
  expect(page.text()).toContain('Use at least 8 characters.')
  await both(words, `${words}s`)
  expect(page.text()).toContain('The two passwords do not match.')
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(words)))]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
  leaks = `${hash.slice(5)}:12`
  await both(words, words)
  expect(page.text()).toContain('This password was found in a data leak')
  expect(updateUser).not.toHaveBeenCalled()
  leaks = ''
  updateUser.mockResolvedValueOnce({ error: { message: 'should be different from the old password' } })
  await both(words, words)
  expect(page.text()).toContain('Choose a password you have not used before')
  server.answers['rpc.fn_password_changed'] = NO
  await both(words, words)
  expect(page.text()).toContain('Not allowed')
  expect(router.push).not.toHaveBeenCalled()
  delete server.answers['rpc.fn_password_changed']
  await both(words, words)
  expect(router.push).toHaveBeenCalledWith('/start')
})

it('the code of the second step is asked for; an answer that did not come does not send the person away', async () => {
  let factors: object = { data: null, error: { message: 'down' } }
  const check = vi.fn(async (): Promise<{ error: object | null }> => ({ error: { status: 422 } }))
  signIn({
    mfa: {
      getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: 'aal1', nextLevel: 'aal2' } }),
      listFactors: async () => factors,
      challengeAndVerify: check,
    },
  })
  page = await partOf(MfaPage, {})
  expect(page.text()).toContain('Something went wrong')
  expect(page.button('VERIFY')?.disabled).toBe(true)
  factors = { data: { totp: [{ id: 'f1', status: 'verified' }] }, error: null }
  await page.press('TRY AGAIN')
  await page.type('123 45a6', '#mfa-code')
  await submit()
  expect(check).toHaveBeenCalledWith({ factorId: 'f1', code: '123456' })
  expect(page.text()).toContain('That code did not work')
  expect(page.at.querySelector<HTMLInputElement>('#mfa-code')?.value).toBe('')
  await page.type('111111', '#mfa-code')
  check.mockResolvedValueOnce({ error: { status: 429 } })
  await submit()
  expect(page.at.querySelector<HTMLInputElement>('#mfa-code')?.value).toBe('111111')
  check.mockResolvedValueOnce({ error: null })
  await submit()
  expect(router.push).toHaveBeenCalled()
})

it('the assistant gets the talk so far without errors and refusals', async () => {
  let reply = async () => Response.json({ reply: 'It moves goods.', verdict: 'answer' })
  const asked = vi.fn(async (_: string, init: { body: string }) => (void init, reply()))
  vi.stubGlobal('fetch', asked)
  const theme = { bg: 'red;}', a1: '#111111', a2: '#222222', a3: '#333333' }
  page = await partOf(AssistantWidget, { title: 'Ask us', greeting: 'Hello', theme })
  expect(page.at.querySelector('style')?.textContent).not.toContain('red;}')
  await page.press('Ask us')
  expect(page.button('Send')?.disabled).toBe(true)
  const ask = async (words: string) => {
    await page.type(words, 'textarea')
    await page.press('Send')
  }
  await ask('What is it?')
  expect(page.text()).toContain('It moves goods.')
  reply = async () => Response.json({ error: 'Too many questions' }, { status: 429 })
  await ask('And more?')
  expect(page.text()).toContain('Too many questions')
  reply = async () => Promise.reject(new Error('offline'))
  await page.type('Still there?', 'textarea')
  await act(async () => {
    const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
    page.at.querySelector('textarea')?.dispatchEvent(enter)
  })
  expect(page.text()).toContain('The assistant could not be reached')
  const history = JSON.parse(asked.mock.lastCall![1].body).history.map((m: { content: string }) => m.content)
  expect(history).toEqual(['What is it?', 'It moves goods.', 'And more?'])
  await page.press('Close')
  expect(page.at.querySelector('[role=dialog]')).toBeNull()
})

const LIMITS = {
  ...{ enabled: true, max_mobile: 1, max_browser: 2, idle_minutes: 30, bot_check: false, bot_exempt_super: true },
}
it('the sign-in rules are read, changed, taken back and saved', async () => {
  server.answers.session_limits = NO
  page = await partOf(SuperSettingsClient, {})
  expect(page.text()).toContain('Not allowed')
  expect(page.button('SAVE SETTINGS')).toBeUndefined()
  server.answers.session_limits = LIMITS
  await page.press('TRY AGAIN')
  expect(page.button('SAVE SETTINGS')?.disabled).toBe(true)
  expect(page.text()).toContain('do not apply to the Portal Super Admin')
  const exempt = 'Exempt the Portal Super Admin from the AI agent check'
  expect(page.button(exempt)?.disabled).toBe(true)
  await page.press('AI agent check')
  expect(page.button(exempt)?.disabled).toBe(false)
  await page.press(exempt)
  await page.press('CANCEL')
  expect(page.button('AI agent check')?.getAttribute('aria-checked')).toBe('false')
  await page.press('Session limit')
  await page.type('3', '[aria-label="Phones per user"]')
  await page.type('4', '[aria-label="Browsers per user"]')
  await page.type('60', '[aria-label="Minutes without activity"]')
  server.answers['rpc.fn_session_limits_save'] = NO
  await page.press('SAVE SETTINGS')
  expect(page.button('SAVE SETTINGS')?.disabled).toBe(false)
  const saved = { ...LIMITS, enabled: false, max_mobile: 3, max_browser: 4, idle_minutes: 60 }
  server.answers['rpc.fn_session_limits_save'] = saved
  await page.press('SAVE SETTINGS')
  expect(server.last('rpc.fn_session_limits_save', 'call')).toMatchObject({
    ...{ p_enabled: false, p_max_mobile: 3, p_max_browser: 4, p_idle_minutes: 60, p_bot_check: false },
  })
  expect(page.button('SAVE SETTINGS')?.disabled).toBe(true)
})

it('a quotation adds up its lines, and stays typed when it is refused', async () => {
  server.answers.currencies = [
    { code: 'CNY', name: 'Yuan' },
    { code: 'USD', name: 'US dollar' },
  ]
  page = await partOf(QuotationForm, { shipmentId: 's1', tenantId: 'c1' })
  await page.type('  ')
  expect(page.button('SUBMIT QUOTATION')?.disabled).toBe(true)
  await page.type('Fast Freight')
  await page.press('SUBMIT QUOTATION')
  expect(page.text()).toContain('Enter an amount above 0')
  expect(server.last('quotations', 'insert')).toBeUndefined()
  await page.type('100.5', 'input[type=number]')
  await page.press('+ ADD LINE')
  await page.press('+ ADD LINE')
  const amounts = () => [...page.at.querySelectorAll('input[type=number]')]
  amounts()[1].setAttribute('data-second', '')
  await page.type('20', '[data-second]')
  await page.press('×')
  expect(amounts()).toHaveLength(2)
  expect(page.text()).toContain('USD 20.00')
  await page.type('CNY', '[aria-label=Currency]')
  expect(page.text()).toContain('CNY 20.00')
  server.answers['quotations.insert'] = NO
  await page.press('SUBMIT QUOTATION')
  expect(page.at.querySelector<HTMLInputElement>('input')?.value).toBe('Fast Freight')
  delete server.answers['quotations.insert']
  await page.press('SUBMIT QUOTATION')
  expect(server.last('quotations', 'insert')).toMatchObject({
    lsp_name: 'Fast Freight',
    total_rate: 20,
    currency: 'CNY',
  })
  expect(router.refresh).toHaveBeenCalled()
  expect(page.at.querySelector<HTMLInputElement>('input')?.value).toBe('')
})
