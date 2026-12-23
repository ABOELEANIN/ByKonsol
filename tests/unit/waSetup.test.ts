// TEST AND SAVE of WHATSAPP SETUP: what Meta answers decides whether the keys are saved and which line is red.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

vi.mock('@/infra/supabase/admin')
import { checkKeys, finishSetup } from '@/features/messaging/lib/waSetup'
import { canSaveKeys } from '@/features/messaging/lib/waScreen'

const KEYS = { phone_id: '12345', account_id: '67890', token: 'tok', app_secret: 'sec', pin: '' }
/** What Meta answers per part of the address; the first part that fits counts */
let meta: [string, unknown, number?][]
const asked: { url: string; body: string | undefined }[] = []

beforeEach(() => {
  asked.length = 0
  meta = [
    ['appsecret_proof', { id: '12345' }],
    ['/12345?fields=display', { display_phone_number: '+20 100 123 4567', platform_type: 'CLOUD_API' }],
    ['/phone_numbers', { data: [{ id: '12345' }] }],
    ['/debug_token', { data: { expires_at: 0 } }],
    ['?fields=name', { data: [{ name: 'byk_notice' }] }],
    ['', { success: true }],
  ]
  vi.stubGlobal('fetch', async (url: string, init: { body?: string }) => {
    asked.push({ url, body: init.body })
    const [, answer, status] = meta.find(([part]) => url.includes(part))!
    return new Response(JSON.stringify(answer), { status: status || 200 })
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
})
const refused = (message: string) => ({ error: { message } })
const red = (checks: { key: string; ok: boolean }[]) => checks.filter(c => !c.ok).map(c => c.key)

it('keys that work may be saved, with the number Meta gives', async () => {
  const r = await checkKeys(KEYS)
  expect(r).toMatchObject({ ok: true, number: '201001234567', registered: true })
  expect(red(r.checks)).toEqual([])
})

it('a wrong token is said once, and not blamed on the secret', async () => {
  meta.unshift(['', refused('Invalid OAuth access token'), 401])
  const r = await checkKeys(KEYS)
  expect(r.ok).toBe(false)
  expect(red(r.checks)).toEqual(['number', 'account'])
  expect(r.checks[0].error).toBe('Invalid OAuth access token')
})

it('a wrong secret and a number of another account are refused', async () => {
  meta.unshift(
    ['appsecret_proof', refused('Invalid appsecret_proof'), 400],
    ['/phone_numbers', { data: [{ id: '1' }] }],
  )
  const r = await checkKeys(KEYS)
  expect(r.ok).toBe(false)
  expect(red(r.checks)).toEqual(['account', 'secret'])
})

it('a temporary token may be saved, with a warning', async () => {
  meta.unshift(['/debug_token', { data: { expires_at: Date.now() / 1000 + 3600 } }])
  const r = await checkKeys(KEYS)
  expect(r.ok).toBe(true)
  expect(red(r.checks)).toEqual(['token'])
})

it('no answer from Meta saves nothing', async () => {
  vi.stubGlobal('fetch', async () => Promise.reject(new Error('timeout')))
  expect((await checkKeys(KEYS)).ok).toBe(false)
})

it('after saving: only missing templates are sent, and a number is registered only with a PIN', async () => {
  expect(red(await finishSetup(KEYS, true))).toEqual([])
  const sent = asked.filter(a => a.url.endsWith('/message_templates')).map(a => JSON.parse(a.body!))
  expect(sent.map(t => t.name)).toEqual(['byk_step_ready', 'byk_milestone'])
  for (const t of sent) {
    const { text, example } = t.components[0]
    expect(text.match(/\{\{\d\}\}/g)).toHaveLength(example.body_text[0].length)
    expect(text).not.toMatch(/^\{\{|\}\}$/) // Meta refuses a value at the start or the end
  }
  expect(asked.some(a => a.url.endsWith('/register'))).toBe(false)
  expect(red(await finishSetup(KEYS, false))).toEqual(['registered'])
  expect(red(await finishSetup({ ...KEYS, pin: '123456' }, false))).toEqual([])
  expect(asked.some(a => a.url.endsWith('/12345/register'))).toBe(true)
})

it('the button waits for both ids, and for the secrets of a new number', () => {
  expect(canSaveKeys(KEYS, false)).toBe(true)
  expect(canSaveKeys({ ...KEYS, token: '' }, false)).toBe(false)
  expect(canSaveKeys({ ...KEYS, token: '', app_secret: '' }, true)).toBe(true)
  expect(canSaveKeys({ ...KEYS, phone_id: '+20 100' }, true)).toBe(false)
})
