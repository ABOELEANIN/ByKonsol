import { NextRequest } from 'next/server'
import { beforeEach, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'

// The e-mail to the Logistics Manager and Director that a shipment waits for one service provider (src/app/api/shipments/load).
const now = vi.hoisted(() => ({ admin: {}, own: {}, ready: true, free: true, send: vi.fn() }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.own }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))
vi.mock('@/features/signup/server', async original => ({
  ...(await original<object>()),
  mailReady: () => now.ready,
  rateOk: async () => now.free,
  sendMail: now.send,
}))
const { POST } = await import('@/app/api/shipments/load/route')

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const [ME, LOAD] = [uuid(1), uuid(2)]
const reader = (name: string, language: string | null, sender = ME) => ({
  ...{ load: LOAD, mail_to: `${name}@example.com`, name, language, label: 'NIL-SRQ-0001, NIL-SRQ-0002' },
  ...{ from_name: 'Nile Foods', sender },
})
let admin: ReturnType<typeof fakeDb>
const world = (readers: unknown, status = 'SENT', user: { id: string } | null = { id: ME }) => {
  const form = { status }
  now.own = fakeDb({ 'rpc.fn_load': form }, user).db
  admin = fakeDb({ 'rpc.fn_load_mails': readers, 'rpc.fn_load_mailed': null })
  now.admin = admin.db
}
const post = () =>
  POST(
    new NextRequest('https://mylogistics.bykonsol.app/api/shipments/load', {
      ...{ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ load: LOAD }) },
    }),
  )
beforeEach(() => {
  Object.assign(now, { ready: true, free: true })
  now.send.mockReset().mockResolvedValue(true)
})

it('writes to each of them in their language, with a link to the form, and notes it once', async () => {
  world([reader('omar', 'fr'), reader('nadia', null)])
  expect(await (await post()).json()).toEqual({ ok: true, sent: 2 })
  const [, to, mail, way] = now.send.mock.calls[0]
  expect([to, mail.subject, way]).toEqual([
    'omar@example.com',
    'Une expédition attend un seul prestataire',
    { from: 'update' },
  ])
  for (const part of ['Nile Foods', 'NIL-SRQ-0002', `/shipments/load/${LOAD}`]) expect(mail.text).toContain(part)
  expect(admin.last('rpc.fn_load_mailed', 'call')).toEqual({ p_load: LOAD })
})

it('sends nothing for what somebody else sent, and does not note what failed', async () => {
  world([reader('omar', 'en', uuid(9))])
  expect(await (await post()).json()).toEqual({ ok: true, sent: 0 })
  expect(now.send).not.toHaveBeenCalled()
  world([reader('omar', 'en')])
  now.send.mockResolvedValue(false)
  expect(await (await post()).json()).toEqual({ ok: true, sent: 0 })
  expect(admin.last('rpc.fn_load_mailed', 'call')).toBeFalsy()
})

it('says why it cannot send', async () => {
  world([], 'SENT', null)
  expect((await post()).status).toBe(401)
  world([], 'ASSIGNED')
  expect((await post()).status).toBe(404)
  world([])
  now.ready = false
  expect((await post()).status).toBe(503)
  Object.assign(now, { ready: true, free: false })
  expect((await post()).status).toBe(429)
  now.free = true
  world({ error: { message: 'x' } })
  expect((await post()).status).toBe(503)
})
