import { createHmac } from 'crypto'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'

// Calls that come from outside: Google and Microsoft sending a person back, and Meta delivering WhatsApp messages.
const now = vi.hoisted(() => ({ admin: {}, own: {}, incoming: vi.fn(), status: vi.fn(), keys: vi.fn() }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.own }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))
vi.mock('@/features/messaging/whatsappServer', async original => ({
  ...(await original<object>()),
  waKeys: now.keys,
  handleIncoming: now.incoming,
  saveDeliveryStatus: now.status,
}))
const ID = '00000000-0000-4000-8000-000000000001'
const FN = '00000000-0000-4000-8000-000000000002'
const SITE = 'https://e.example'
const CLIENT = { client_id: 'app', client_secret: 'hidden' }

type Get = (r: NextRequest) => Promise<Response>
const ROUTES = {
  google: () => [
    import('@/app/api/email/oauth/google/start/route'),
    import('@/app/api/email/oauth/google/callback/route'),
  ],
  microsoft: () => [
    import('@/app/api/email/oauth/microsoft/start/route'),
    import('@/app/api/email/oauth/microsoft/callback/route'),
  ],
}
type Maker = keyof typeof ROUTES
const COOKIE = { google: 'byk_g_oauth', microsoft: 'byk_ms_oauth' }
const SAVE = { google: 'rpc.fn_email_save_google', microsoft: 'rpc.fn_email_save_microsoft' }

async function call(maker: Maker, step: 0 | 1, query: object = {}, cookie?: object) {
  const { GET } = (await ROUTES[maker]()[step]) as { GET: Get }
  const req = new NextRequest(`${SITE}/x?${new URLSearchParams({ ...query })}`)
  if (cookie) req.cookies.set(COOKIE[maker], JSON.stringify(cookie))
  const res = await GET(req)
  const to = new URL(res.headers.get('location') ?? '')
  // a page of the app is opened at its address in the menu
  const page = to.pathname === '/open' ? new URL(to.searchParams.get('to') ?? '', to) : to
  return { to: page, cookie: res.headers.get('set-cookie') ?? '' }
}
function world(
  user: { id: string; email?: string } | null = { id: ID, email: 'omar@nile.example' },
  client: object | null = CLIENT,
  own: object = {},
) {
  now.admin = fakeDb({ 'rpc.fn_google_oauth_client': client, 'rpc.fn_microsoft_oauth_client': client }).db
  const o = fakeDb({ ...own }, user)
  now.own = o.db
  return o
}
const problem = (u: URL) => u.searchParams.get('google_error') ?? u.searchParams.get('oauth_error')
beforeEach(() => vi.unstubAllGlobals())

describe.each(['google', 'microsoft'] as const)('connecting a mailbox with %s', maker => {
  const claims = Buffer.from(JSON.stringify({ email: 'Omar@Nile.example', name: 'Omar' })).toString('base64url')
  const token = {
    ...{ access_token: 'a', refresh_token: 'r', id_token: `h.${claims}.s` },
    scope: 'https://mail.google.com/ https://outlook.office.com/IMAP.AccessAsUser.All',
  }
  /** The other side: first the token, then (Google) who it is. */
  const provider = (first: object, status = 200, who: object = { email: 'omar@nile.example', name: 'Omar' }) => {
    const asked = vi.fn(async (url: string) =>
      /userinfo/.test(url) ? Response.json(who) : Response.json(first, { status }),
    )
    vi.stubGlobal('fetch', asked)
    return asked
  }
  const saved = (more: object = {}) => ({ state: 'S', kind: 'personal', fn: '', uid: ID, ...more })

  it('sends the person there with a secret only this browser has', async () => {
    world()
    const { to, cookie } = await call(maker, 0, { kind: 'shared', function: FN })
    const state = to.searchParams.get('state') ?? ''
    expect(state).toMatch(/^[0-9a-f]{48}$/)
    expect(to.searchParams.get('redirect_uri')).toBe(`${SITE}/api/email/oauth/${maker}/callback`)
    expect(to.href).not.toContain('hidden')
    expect(decodeURIComponent(cookie)).toContain(`"state":"${state}","kind":"shared","fn":"${FN}","uid":"${ID}"`)
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/Secure/i)
  })
  it('does not start without a sign-in, a function or a setup', async () => {
    world(null)
    expect((await call(maker, 0)).to.pathname).toBe('/login')
    world()
    expect(problem((await call(maker, 0, { kind: 'shared' })).to)).toBe('Choose the function first')
    world(undefined, null)
    expect(problem((await call(maker, 0)).to)).toMatch(/not set up yet/)
  })
  it('saves the mailbox when the person comes back', async () => {
    const db = world()
    const asked = provider(token)
    const { to, cookie } = await call(maker, 1, { state: 'S', code: 'C' }, saved())
    expect(problem(to)).toBeNull()
    expect(to.searchParams.get(maker === 'google' ? 'google' : 'oauth_ok')).toBe('omar@nile.example')
    expect(cookie).toMatch(/Max-Age=0/i)
    expect(String((asked.mock.calls[0] as unknown[] as [string, { body: URLSearchParams }])[1].body)).toContain(
      'code=C',
    )
    expect(db.last(SAVE[maker], 'call')).toMatchObject({
      ...{ p_kind: 'personal', p_function: null, p_email: 'omar@nile.example' },
      ...{ p_refresh_token: 'r', p_display_name: 'Omar' },
    })
  })
  it("a function's mailbox goes to that function, without the person's name", async () => {
    const db = world()
    provider(token)
    const { to } = await call(maker, 1, { state: 'S', code: 'C' }, saved({ kind: 'shared', fn: FN }))
    expect(to.hash).toBe(`#fn-${FN}`)
    expect(db.last(SAVE[maker], 'call')).toMatchObject({ p_kind: 'shared', p_function: FN, p_display_name: null })
  })
  it.each([
    ['another secret', { state: 'other', code: 'C' }, saved(), /took too long or was opened in another browser/],
    ['no secret at all', { state: '', code: 'C' }, undefined, /took too long/],
    ['another person', { state: 'S', code: 'C' }, saved({ uid: FN }), /sign in to MyLogistics again/],
    ['a refusal', { error: 'access_denied' }, saved(), /was cancelled/],
    ['another error', { error: 'server_error' }, saved(), /said: server_error/],
  ])('%s: nothing is asked and nothing is saved', async (_, query, cookie, text) => {
    const db = world()
    const asked = provider(token)
    expect(problem((await call(maker, 1, query, cookie)).to)).toMatch(text)
    expect(asked).not.toHaveBeenCalled()
    expect(db.calls.filter(c => c.on === SAVE[maker])).toEqual([])
  })
  it.each([
    ['a refused code', { error: 'invalid_grant' }, 400, /refused the sign-in: invalid_grant/],
    ['a box that was not ticked', { ...token, scope: 'email' }, 200, /tick the box|did not grant mail access/],
  ])('%s is told', async (_, first, status, text) => {
    const db = world()
    provider(first, status)
    expect(problem((await call(maker, 1, { state: 'S', code: 'C' }, saved())).to)).toMatch(text)
    expect(db.calls.filter(c => c.on === SAVE[maker])).toEqual([])
  })
  it('no address, no setup or a database that refuses is told', async () => {
    const back = async () => problem((await call(maker, 1, { state: 'S', code: 'C' }, saved())).to)
    world()
    provider({ ...token, id_token: 'broken' }, 200, {})
    expect(await back()).toMatch(/did not share the email address/)
    world(undefined, null)
    expect(await back()).toMatch(/not set up yet/)
    world(undefined, CLIENT, { [SAVE[maker]]: { error: { message: 'Only a manager' } } })
    provider(token)
    expect(await back()).toBe('Only a manager')
  })
})

it('an administrator of Microsoft 365 who must approve is named', async () => {
  world()
  const { to } = await call(
    'microsoft',
    1,
    { error: 'access_denied', error_description: 'Need admin approval\r\nTrace 1' },
    {},
  )
  expect(problem(to)).toBe(
    'Your Microsoft 365 admin must approve MyLogistics first. Microsoft said: Need admin approval',
  )
})

describe('WhatsApp calls', () => {
  const route = () => import('@/app/api/whatsapp/webhook/route')
  const sign = (raw: string, secret = 'key') => `sha256=${createHmac('sha256', secret).update(raw).digest('hex')}`
  const deliver = async (raw: string, signature: string | null = sign(raw)) => {
    const headers = signature ? { 'x-hub-signature-256': signature } : undefined
    return (await route()).POST(new NextRequest(SITE, { method: 'POST', body: raw, headers }))
  }
  const hook = (value: object) => JSON.stringify({ entry: [{ changes: [{ value }] }] })
  beforeEach(() => {
    now.incoming.mockReset()
    now.status.mockReset()
    now.keys.mockReset().mockResolvedValue({ app_secret: 'key', verify_token: 'word' })
  })

  it("answers Meta's check only with the agreed word", async () => {
    const check = async (q: object) =>
      (await route()).GET(new NextRequest(`${SITE}/?${new URLSearchParams({ 'hub.challenge': '42', ...q })}`))
    const yes = await check({ 'hub.mode': 'subscribe', 'hub.verify_token': 'word' })
    expect([yes.status, await yes.text()]).toEqual([200, '42'])
    expect((await check({ 'hub.mode': 'subscribe', 'hub.verify_token': 'guess' })).status).toBe(403)
    now.keys.mockResolvedValue(null)
    expect((await check({ 'hub.mode': 'subscribe', 'hub.verify_token': '' })).status).toBe(403)
  })
  it('refuses a call that Meta did not sign, before anything is read', async () => {
    const raw = hook({ messages: [{ id: 'm' }] })
    for (const s of [null, 'sha256=00', sign(raw, 'guess'), sign(raw + ' ')])
      expect((await deliver(raw, s)).status).toBe(401)
    now.keys.mockResolvedValue(null)
    expect((await deliver(raw, sign(raw, ''))).status).toBe(401)
    expect(now.incoming).not.toHaveBeenCalled()
  })
  it('hands on messages and delivery reports', async () => {
    const statuses = [
      { id: 'a', status: 'read' },
      { id: 'b', status: 'failed', errors: [{ title: 'Blocked' }] },
    ]
    const res = await deliver(hook({ statuses, messages: [{ id: 'm1' }, { id: 'm2' }] }))
    expect([res.status, await res.json()]).toEqual([200, { ok: true }])
    expect(now.status.mock.calls.map(c => c.slice(1))).toEqual([
      ['a', 'read', null],
      ['b', 'failed', 'Blocked'],
    ])
    expect(now.incoming.mock.calls.map(c => c[1].id)).toEqual(['m1', 'm2'])
  })
  it('a message that could not be saved is asked for again, the others are kept', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    now.incoming.mockRejectedValueOnce(new Error('down'))
    expect((await deliver(hook({ messages: [{ id: 'm1' }, { id: 'm2' }] }))).status).toBe(503)
    expect(now.incoming).toHaveBeenCalledTimes(2)
  })
  it('something else than a list of messages does no harm', async () => {
    expect((await deliver('{')).status).toBe(400)
    expect((await deliver('{}')).status).toBe(200)
  })
})

describe('a workflow started by another app', () => {
  const start = async (body: string, answer: unknown = { ok: true }, headers: Record<string, string> = {}) => {
    const db = fakeDb({ 'rpc.fn_flow_webhook_start': answer })
    now.admin = db.db
    const { POST } = await import('@/app/api/flow/trigger/[token]/route')
    const req = new NextRequest(SITE, { method: 'POST', body, headers })
    const res = await POST(req, { params: Promise.resolve({ token: 'T' }) })
    return { status: res.status, asked: db.last('rpc.fn_flow_webhook_start', 'call') }
  }
  it('starts once: the same key gives 200, a new one 201', async () => {
    const first = await start('{"id":"7","a":1}')
    expect(first).toEqual({ status: 201, asked: { p_token: 'T', p_key: '7', p_payload: { id: '7', a: 1 } } })
    const again = await start('{"id":"7"}', { ok: true, duplicate: true }, { 'idempotency-key': 'K' })
    expect(again).toMatchObject({ status: 200, asked: { p_key: 'K' } })
    expect((await start('')).status).toBe(201)
  })
  it('refuses what is not an object, an unknown link and a broken database', async () => {
    for (const body of ['[1]', 'x', '1']) expect(await start(body)).toEqual({ status: 400, asked: undefined })
    expect((await start('{}', { ok: false })).status).toBe(404)
    const no = { ok: false, reason: 'ORDER', error: 'Choose the order first.' }
    expect((await start('{}', no)).status).toBe(422)
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    expect((await start('{}', { error: { message: 'down' } })).status).toBe(500)
  })
})

describe('an ERP that sends an approved order', () => {
  const KEY = `ord_${'a'.repeat(40)}`
  const send = async (answer: unknown, body = '{"message_id":"1"}', authorization = `Bearer ${KEY}`) => {
    const db = fakeDb({ 'rpc.fn_orders_receive': answer })
    now.admin = db.db
    const { POST } = await import('@/app/api/orders/approved/route')
    const res = await POST(new NextRequest(SITE, { method: 'POST', body, headers: { authorization } }))
    return { status: res.status, told: await res.json(), asked: db.last('rpc.fn_orders_receive', 'call') }
  }
  it('is told that the order is here, or was here already', async () => {
    const first = await send({ ok: true, order_id: 'o1' })
    expect(first).toMatchObject({ status: 201, asked: { p_key: KEY, p: { message_id: '1' } } })
    expect((await send({ ok: true, duplicate: true })).status).toBe(200)
  })
  it('is told what is wrong, with a status that says whether sending it again helps', async () => {
    const no = (reason: string) => send({ ok: false, reason, error: 'Why' })
    expect((await no('KEY')).status).toBe(401)
    expect((await no('FORMAT')).status).toBe(400)
    expect((await no('STALE')).status).toBe(409)
    expect(await no('PARTY')).toMatchObject({ status: 422, told: { ok: false, error: 'Why', reason: 'PARTY' } })
    vi.spyOn(console, 'error').mockImplementationOnce(() => {})
    expect((await send({ error: { message: 'down' } })).status).toBe(503)
  })
  it('without a key or an order nothing is asked', async () => {
    expect(await send({}, '{}', 'Basic x')).toMatchObject({ status: 401, asked: undefined })
    for (const body of ['', '[1]', 'x']) expect(await send({}, body)).toMatchObject({ status: 400, asked: undefined })
  })
})
