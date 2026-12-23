import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'

// Messages and files of WhatsApp (src/features/messaging/lib/whatsapp.ts).
const now = vi.hoisted(() => ({ admin: {} }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))

const KEYS = { token: 'key', phone_id: '55', app_secret: 's' }
const world = (keys: unknown = KEYS) => (now.admin = fakeDb({ 'rpc.fn_whatsapp_client': keys }).db)
const web = vi.fn()
const says = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const message = () => JSON.parse(web.mock.calls[0]![1].body)
let wa: typeof import('@/features/messaging/lib/whatsapp')

beforeEach(async () => {
  vi.resetModules() // the keys are kept between calls
  web.mockReset()
  vi.stubGlobal('fetch', web)
  world()
  wa = await import('@/features/messaging/lib/whatsapp')
})
afterEach(() => void vi.unstubAllGlobals())

it('a text goes out with the number and key of the setup, cut to what WhatsApp takes', async () => {
  web.mockResolvedValue(says({ messages: [{ id: 'm1' }] }))
  expect(await wa.sendText('20100', 'x'.repeat(5000), 'before')).toEqual({ id: 'm1' })
  expect(web.mock.calls[0]![0]).toBe(`${wa.GRAPH}/55/messages`)
  expect(web.mock.calls[0]![1].headers.Authorization).toBe('Bearer key')
  expect(message()).toMatchObject({ messaging_product: 'whatsapp', to: '20100', context: { message_id: 'before' } })
  expect(message().text.body).toHaveLength(4000)
})

it('at most three buttons, with short titles', async () => {
  web.mockResolvedValue(says({}))
  const buttons = [1, 2, 3, 4].map(n => ({ id: `b${n}`, title: `Button number ${n} is long` }))
  expect(await wa.sendButtons('1', 'Approve?', buttons)).toEqual({ id: undefined })
  const sent = message().interactive.action.buttons
  expect(sent).toHaveLength(3)
  expect(sent[0].reply).toEqual({ id: 'b1', title: 'Button number 1 is l' })
})

it('the values of a template stay on one line, and each button carries its step', async () => {
  web.mockResolvedValue(says({}))
  await wa.sendTemplate('1', 'step_ready', ['Line one \n line two'], [{ id: 'yes:7' }, { id: 'no:7' }])
  const [body, yes, no] = message().template.components
  expect(body.parameters).toEqual([{ type: 'text', text: 'Line one line two' }])
  expect([yes, no].map(b => [b.index, b.parameters[0].payload])).toEqual([
    ['0', 'yes:7'],
    ['1', 'no:7'],
  ])
})

it.each([
  [
    says({ error: { message: 'General', error_data: { details: 'Not a WhatsApp number' } } }, 400),
    'Not a WhatsApp number',
  ],
  [says({ error: { message: 'General' } }, 400), 'General'],
  [new Response('', { status: 500 }), 'HTTP 500'],
])('a refusal is given back in words', async (answer, error) => {
  web.mockResolvedValue(answer)
  expect(await wa.sendText('1', 'Hello')).toEqual({ error })
})

it('no answer and no setup are told, unreadable keys stop the run', async () => {
  web.mockRejectedValue(new Error('timeout'))
  expect(await wa.sendText('1', 'Hello')).toEqual({ error: 'WhatsApp did not answer' })
  world(null)
  await wa.waKeys(true)
  expect(await wa.sendText('1', 'Hello')).toEqual({ error: 'WhatsApp is not connected yet' })
  expect(await wa.fetchMedia('f')).toBeNull()
  world({ error: { message: 'down' } })
  await expect(wa.waKeys(true)).rejects.toThrow('The WhatsApp keys cannot be read')
})

it('a file is fetched in two steps; when one fails there is no file', async () => {
  web.mockResolvedValueOnce(says({ url: 'https://files.example/1', mime_type: 'image/png' }))
  web.mockResolvedValueOnce(new Response('abc'))
  const file = await wa.fetchMedia('f')
  expect([file?.mime, new TextDecoder().decode(file?.data)]).toEqual(['image/png', 'abc'])
  expect(web.mock.calls[1]![1].headers.Authorization).toBe('Bearer key')

  web.mockResolvedValueOnce(says({ url: 'https://files.example/1' }))
  web.mockResolvedValueOnce(new Response('abc', { headers: { 'content-type': 'text/x' } }))
  expect((await wa.fetchMedia('f'))?.mime).toBe('text/x')

  web.mockResolvedValueOnce(says({ error: {} }))
  expect(await wa.fetchMedia('f')).toBeNull()
  web.mockResolvedValueOnce(says({ url: 'u' })).mockResolvedValueOnce(new Response('', { status: 404 }))
  expect(await wa.fetchMedia('f')).toBeNull()
  web.mockResolvedValueOnce(says({ url: 'u' })).mockRejectedValueOnce(new Error('timeout'))
  expect(await wa.fetchMedia('f')).toBeNull()
  web.mockRejectedValueOnce(new Error('timeout'))
  expect(await wa.fetchMedia('f')).toBeNull()
})
