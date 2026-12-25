import { beforeEach, describe, expect, it, vi } from 'vitest'
import { answer, fakeDb, type Call } from './support/fakeDb'

// The workers that the database wakes: agent e-mails, mailbox sync, WhatsApp alerts, e-mail learning; and System Tools.
const now = vi.hoisted(() => ({
  ...{ admin: {}, own: {}, me: null as object | null, imap: null as object | null },
  ...{ smtp: vi.fn(), wa: vi.fn(), keys: vi.fn(), check: vi.fn(), jobs: vi.fn(), provider: vi.fn() },
}))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.own }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))
vi.mock('@/infra/session/me', () => ({ getMe: async () => now.me }))
vi.mock('nodemailer', async original => {
  const real = await original<{ default: { createTransport: (o: object) => object } }>()
  const createTransport = (o: { streamTransport?: boolean }) =>
    o.streamTransport ? real.default.createTransport(o) : { sendMail: now.smtp, verify: now.smtp }
  return { ...real, default: { ...real.default, createTransport } }
})
vi.mock('@/features/messaging/lib/mailHost', () => ({
  mailHost: async (_: string, host: string, port: number) => ({ host, port }),
}))
vi.mock('imapflow', () => ({
  ImapFlow: class {
    constructor() {
      if (!now.imap) throw new Error('getaddrinfo ENOTFOUND')
      return Object.assign(now.imap, { on: () => {} }) as object
    }
  },
}))
vi.mock('@/features/messaging/whatsappServer', () => ({
  SITE: 'https://site.example',
  waKeys: now.keys,
  checkKeys: now.check,
  finishSetup: async () => [{ name: 'templates', ok: true }],
  sendText: (...a: unknown[]) => now.wa('text', ...a),
  sendButtons: (...a: unknown[]) => now.wa('buttons', ...a),
  sendTemplate: (...a: unknown[]) => now.wa('template', ...a),
}))
vi.mock('@/features/intel', () => ({ runDueJobs: now.jobs, testProvider: now.provider }))
const route = async (path: string) =>
  import(/* @vite-ignore */ `@/app/api/${path}/route`) as Promise<Record<string, (r: never) => Promise<Response>>>

const ID = '00000000-0000-4000-8000-000000000001'
const CRED = {
  ...{ email: 'Desk@Nile.example', display_name: 'Desk', username: 'u', password: 'p' },
  ...{ smtp_host: 'mail.nile.example', imap_host: 'mail.nile.example', imap_port: 993, smtp_port: 465 },
}
function world(admin: object, own: object = {}) {
  const a = fakeDb({ 'rpc.fn_auth_rate_ok': true, ...admin })
  const o = fakeDb({ ...own }, { id: ID })
  now.admin = a.db
  now.own = o.db
  return { admin: a, own: o }
}
/** Calls a worker as the database does. */
const wake = async (path: string, body: object = {}, headers: object = { 'x-email-secret': 's' }) => {
  const req = new Request('https://e.example', { method: 'POST', body: JSON.stringify(body), headers: { ...headers } })
  return answer(await (await route(path)).POST(req as never))
}
beforeEach(() => {
  for (const f of [now.smtp, now.wa, now.keys, now.check, now.jobs, now.provider]) f.mockReset()
  now.smtp.mockResolvedValue({})
  now.wa.mockResolvedValue({ id: 'wamid' })
  now.keys.mockResolvedValue({ token: 't', app_secret: 's' })
  now.imap = null
  now.me = null
})

it.each(['email/agent-send', 'email/sync', 'whatsapp/dispatch', 'learn/email'])('%s needs the secret', async path => {
  world({
    ...{
      'rpc.fn_agent_email_jobs': { error: { message: 'not allowed' } },
      'rpc.fn_email_sync_jobs': { error: { message: 'no' } },
    },
    ...{ 'rpc.fn_email_secret_ok': false, 'rpc.fn_learn_email_jobs': { error: { message: 'no' } } },
  })
  expect((await wake(path, {}, {})).status).toBe(401)
  expect([401, 403]).toContain((await wake(path)).status)
})

describe('an e-mail of the agent', () => {
  const job = {
    id: 'j',
    mailbox_id: ID,
    kind: 'initial',
    agent_id: 'A',
    intent: 'approve_<cost>',
    subject: 'Cost?',
    body_html: '<p>1 &amp; 2</p>',
    expires_at: '2026-12-24T10:00:00Z',
  }
  const send = async (more: object = {}, admin: object = {}) => {
    const db = world({
      'rpc.fn_agent_email_jobs': [{ ...job, ...more }],
      'rpc.fn_email_smtp_creds': CRED,
      'rpc.fn_agent_email_sent': { status: 'sent' },
      ...admin,
    })
    return { db, res: await wake('email/agent-send') }
  }
  const kept = (db: ReturnType<typeof world>) =>
    db.admin.last('rpc.fn_agent_email_sent', 'call') as { p_error: string; p_msg: Record<string, string> }

  it('goes to its own shared mailbox only, and says what it is', async () => {
    const appended = vi.fn()
    now.imap = {
      connect: vi.fn(),
      list: async () => [{ path: 'Sent', specialUse: '\\Sent' }],
      append: appended,
      logout: vi.fn(),
      close: vi.fn(),
    }
    const { db, res } = await send()
    expect(res).toMatchObject({ processed: 1, results: [{ id: 'j', status: 'sent' }] })
    expect(now.smtp.mock.calls[0][0].envelope).toEqual({ from: 'desk@nile.example', to: ['desk@nile.example'] })
    const raw = String(now.smtp.mock.calls[0][0].raw)
    expect(raw).toMatch(/Auto-Submitted: auto-generated/)
    expect(kept(db).p_msg.html).toContain('Approve &lt;cost&gt;')
    expect(kept(db).p_msg.text).toMatch(/before Thu, 24 Dec 2026 10:00:00 UTC[\s\S]*1 & 2/)
    expect(appended).toHaveBeenCalledWith('Sent', expect.anything(), ['\\Seen'])
  })
  it('a follow-up belongs to the first e-mail', async () => {
    const { db } = await send(
      { kind: 'follow_up', agent_thread_id: ID },
      { agent_email_threads: { thread_id: 'T' }, email_messages: { message_id_header: '<1>', references_ids: null } },
    )
    expect(kept(db).p_msg).toMatchObject({ in_reply_to: '<1>', references: ['<1>'] })
  })
  it.each([
    ['no sign-in', { 'rpc.fn_email_smtp_creds': null }, /no saved sign-in/],
    [
      'a sign-in that ended',
      { 'rpc.fn_email_smtp_creds': { ...CRED, auth: 'google', refresh_token: '' } },
      /no saved sign-in/,
    ],
  ])('%s: the e-mail stays in the queue with the reason', async (_, admin, error) => {
    const { db, res } = await send({}, { 'rpc.fn_agent_email_sent': { status: 'queued' }, ...admin })
    expect(kept(db)).toMatchObject({ p_msg: null, p_error: expect.stringMatching(error) })
    expect(res.results).toEqual([{ id: 'j', status: 'queued', error: expect.stringMatching(error) }])
    expect(now.smtp).not.toHaveBeenCalled()
  })
  it('a server that refuses it, and a copy that is not recorded, are told', async () => {
    now.smtp.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'ETIMEDOUT' }))
    expect((await send()).res.results[0].error).toMatch(/^SMTP: no answer/)
    expect((await send({}, { 'rpc.fn_agent_email_sent': { error: { message: 'full' } } })).res.results[0].error).toBe(
      'Sent, but not recorded: full',
    )
  })
})

describe('reading a mailbox', () => {
  const raw = (id: string, more = '') =>
    Buffer.from(
      `Message-ID: <${id}>\r\nFrom: Omar <OMAR@delta.example>\r\nTo: desk@nile.example\r\nSubject: Offer ${id}\r\nDate: Wed, 23 Dec 2026 10:00:00 +0000\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary=b\r\n\r\n--b\r\nContent-Type: text/plain\r\n\r\nHello\r\n${more}--b--\r\n`,
    )
  const FILE =
    '--b\r\nContent-Type: application/pdf; name="a?.pdf"\r\nContent-Disposition: attachment; filename="a?.pdf"\r\n\r\nPDF\r\n'
  /** A mail server with these messages in the Inbox: number -> text (null: gone when it is fetched). */
  const server = (inbox: Record<number, Buffer | null>, more: object = {}) => {
    const searches: object[] = []
    now.imap = {
      ...{ connect: vi.fn(), logout: vi.fn(), close: vi.fn(), mailbox: { uidValidity: 7, uidNext: 50 } },
      list: async () => [{ path: 'INBOX' }],
      getMailboxLock: async () => ({ release: () => {} }),
      search: async (q: object) => (searches.push(q), Object.keys(inbox).map(Number)),
      fetchOne: async (uid: string, what: { source?: boolean }) => {
        const source = inbox[Number(uid)]
        if (!source) return false
        return what.source
          ? { source }
          : { uid: Number(uid), size: source.length, flags: new Set(['\\Seen']), envelope: { subject: 'Big' }, ...more }
      },
    }
    return searches
  }
  const job = (cursor: object | null = null) => ({
    id: ID,
    organization_id: 'C',
    kind: 'shared',
    host: 'mail',
    port: 993,
    secure: true,
    user: 'u',
    password: 'p',
    cursor,
  })
  const sync = async (cursor: object | null = null, admin: object = {}) => {
    const db = world({
      'rpc.fn_email_sync_jobs': [job(cursor)],
      'rpc.fn_email_sync_save': (c: { value: { p_messages: { key: string }[] } }) => ({
        saved: c.value.p_messages.map((m, i) => ({ key: m.key, message: `M${i}`, thread: 'T', new: true })),
        agent_replies: c.value.p_messages.length ? ['r'] : [],
      }),
      ...admin,
    })
    const res = await wake('email/sync', { only: ID })
    const saves = db.admin.calls
      .filter(c => c.on === 'rpc.fn_email_sync_save')
      .map(c => c.value as Record<string, unknown>)
    return { db, res, saves }
  }

  it('the first time: the last 30 days, with files and where to go on', async () => {
    const searches = server({ 12: raw('a', FILE), 11: raw('b') })
    const { db, res, saves } = await sync()
    expect(searches[0]).toHaveProperty('since')
    expect(res.mailboxes).toEqual([{ mailbox: ID, kind: 'shared', saved: 2, agent_replies: 1, ok: true }])
    const [first, second] = saves[0].p_messages as Record<string, unknown>[]
    expect([first.key, second.key]).toEqual(['<b>', '<a>'])
    expect(second).toMatchObject({
      from: 'omar@delta.example',
      from_name: 'Omar',
      to: ['desk@nile.example'],
      subject: 'Offer a',
      seen: true,
      date: '2026-12-23T10:00:00.000Z',
    })
    expect(second).not.toHaveProperty('_files')
    expect(saves.at(-1)).toMatchObject({
      p_messages: [],
      p_final: true,
      p_cursor: { folders: { INBOX: { uidValidity: '7', lastUid: 12 } } },
    })
    expect(db.admin.last('storage', 'upload')).toEqual(['C/T/M1/0-a_.pdf', expect.anything(), expect.anything()])
    expect(db.admin.last('rpc.fn_email_set_attachments', 'call')).toMatchObject({
      p_message: 'M1',
      p_attachments: [{ name: 'a?.pdf', mime: 'application/pdf', storage_path: 'C/T/M1/0-a_.pdf' }],
    })
  })
  it('later: only what is newer; a message that is gone is passed over', async () => {
    const searches = server({ 12: raw('a'), 13: null, 14: raw('c') })
    const { saves } = await sync({ folders: { INBOX: { uidValidity: '7', lastUid: 12 } } })
    expect(searches[0]).toEqual({ uid: '13:*' })
    expect((saves[0].p_messages as { key: string }[]).map(m => m.key)).toEqual(['<c>'])
    expect(saves.at(-1)).toMatchObject({ p_cursor: { folders: { INBOX: { lastUid: 14 } } } })
  })
  it('a mailbox that was made again is read from the start, and an empty one is remembered', async () => {
    const searches = server({})
    const { saves } = await sync({ folders: { INBOX: { uidValidity: '6', lastUid: 900 } } })
    expect(searches[0]).toHaveProperty('since')
    expect(saves).toEqual([
      expect.objectContaining({ p_cursor: { folders: { INBOX: { uidValidity: '7', lastUid: 49 } } } }),
    ])
  })
  it('a very big message is listed without its text', async () => {
    server({ 5: raw('big') }, { size: 16 * 1024 * 1024 })
    const { saves } = await sync()
    expect(saves[0].p_messages).toEqual([
      expect.objectContaining({
        key: 'imap:INBOX:7:5',
        subject: 'Big',
        text: expect.stringMatching(/too large/),
        attachments: [],
      }),
    ])
  })
  it('a mailbox that cannot be read is told in plain words', async () => {
    const { res, saves } = await sync()
    expect(res.mailboxes[0]).toMatchObject({ ok: false, error: 'IMAP: the server name was not found. Check the host.' })
    expect(saves).toEqual([
      expect.objectContaining({ p_error: expect.stringMatching(/name was not found/), p_cursor: null }),
    ])
  })
})

describe('WhatsApp alerts', () => {
  const message = (more: object = {}) => ({
    id: 'm',
    phone: '201',
    body: 'Step is late',
    payload: { url: '/shipments/1' },
    ...more,
  })
  const send = async (queued: object[], admin: object = {}) => {
    const db = world({
      'rpc.fn_email_secret_ok': true,
      wa_messages: (c: Call) => (c.filters.some(f => f[1] === 'phone') ? [{ id: 'in' }] : queued),
      'wa_messages.update': (c: Call) => (c.filters.length > 1 ? [{ id: 'm' }] : null),
      ...admin,
    })
    return { db, res: await wake('whatsapp/dispatch') }
  }
  it('a person who wrote in the last day gets the text itself, with buttons when there are any', async () => {
    const { db, res } = await send([message(), message({ payload: { buttons: [{ id: 'b', title: 'Done' }] } })])
    expect(res).toMatchObject({ sent: 2, failed: 0 })
    expect(now.wa.mock.calls).toEqual([
      ['text', '201', 'Step is late\n\nOpen in ByKonsol: https://site.example/shipments/1'],
      ['buttons', '201', 'Step is late', [{ id: 'b', title: 'Done' }]],
    ])
    expect(db.admin.last('wa_messages', 'update')).toMatchObject({ status: 'sent', wa_id: 'wamid' })
  })
  it('anybody else gets the approved template', async () => {
    await send([message()], { wa_messages: (c: Call) => (c.filters.some(f => f[1] === 'phone') ? [] : [message()]) })
    expect(now.wa.mock.calls).toEqual([['template', '201', 'byk_notice', ['Step is late'], []]])
  })
  it('a message another run took is not sent twice; a refused one is kept with the reason', async () => {
    expect((await send([message()], { 'wa_messages.update': [] })).res).toMatchObject({ sent: 0, failed: 0 })
    expect(now.wa).not.toHaveBeenCalled()
    now.wa.mockResolvedValue({ error: 'Not a WhatsApp number' })
    const { db, res } = await send([message()])
    expect(res).toMatchObject({ sent: 0, failed: 1 })
    expect(db.admin.last('wa_messages', 'update')).toEqual({ status: 'failed', error: 'Not a WhatsApp number' })
  })
  it('without keys the messages wait; nothing queued is fine; a problem is told', async () => {
    expect((await send([])).res).toMatchObject({ sent: 0 })
    now.keys.mockResolvedValue(null)
    const { db, res } = await send([message()])
    expect(res).toMatchObject({ waiting_setup: 1 })
    expect(db.admin.last('wa_messages', 'update')).toMatchObject({ status: 'waiting_setup' })
    now.keys.mockRejectedValue(new Error('The WhatsApp keys cannot be read'))
    expect((await send([message()])).res).toEqual({ status: 500, ok: false, error: 'The WhatsApp keys cannot be read' })
  })
})

it('learning from e-mails: facts are kept, and a failure is written with the job', async () => {
  const jobs = [
    { id: 'a', company: 'Nile', mailbox: 'm', subject: 'S', messages: [{ from: 'x', at: 'y', text: 'z' }] },
    { id: 'b', company: 'Nile', mailbox: 'm' },
  ]
  const db = world({ 'rpc.fn_learn_email_jobs': { api_key: 'k', model: 'm', jobs } })
  let n = 0
  vi.stubGlobal('fetch', async () =>
    n++ ? Response.json({}, { status: 500 }) : Response.json({ content: [{ type: 'tool_use', input: { ok: 1 } }] }),
  )
  expect(await wake('learn/email')).toEqual({ status: 200, ok: true, done: 1, jobs: 2 })
  expect(db.admin.calls.filter(c => c.on === 'rpc.fn_learn_email_done').map(c => c.value)).toEqual([
    { p_secret: 's', p_id: 'a', p_result: { ok: 1 }, p_error: null },
    { p_secret: 's', p_id: 'b', p_result: null, p_error: 'The AI service answered 500' },
  ])
})

describe('the setup of WhatsApp', () => {
  const keys = { phone_id: '12345', account_id: '67890', token: 'new', app_secret: 'x' }
  const save = (
    body: object,
    own: object = { 'rpc.fn_caller_is_platform_admin': true, 'rpc.is_platform_admin': true },
    admin: object = {},
  ) => {
    const db = world(admin, own)
    return wake('whatsapp/setup', body).then(res => ({ db, res }))
  }
  it('saves the keys only when Meta accepts them', async () => {
    now.check.mockResolvedValue({ ok: false, checks: [{ name: 'token', ok: false }] })
    const no = await save(keys)
    expect(no.res).toMatchObject({ saved: false })
    expect(no.db.own.calls.filter(c => /set_whatsapp|whatsapp_set|whatsapp_save/.test(c.on))).toEqual([])
    now.check.mockResolvedValue({ ok: true, checks: [{ name: 'token', ok: true }], number: '+20', registered: true })
    const yes = await save({ ...keys, token: '' })
    expect(yes.res).toMatchObject({ saved: true, checks: [{ name: 'token' }, { name: 'templates' }] })
    // the saved token is used when no new one is typed, and is not written again
    expect(now.check.mock.calls.at(-1)?.[0]).toMatchObject({ token: 't', app_secret: 'x' })
    expect(yes.db.own.calls.at(-1)?.value).toMatchObject({ p_token: '', p_number: '+20' })
  })
  it.each([
    [{ phone_id: 'abc' }, 400, /only digits/],
    [{ pin: '12' }, 400, /6 digits/],
  ])('refuses %o', async (more, status, error) => {
    expect((await save({ ...keys, ...more })).res).toEqual({ status, ok: false, error: expect.stringMatching(error) })
    expect(now.check).not.toHaveBeenCalled()
  })
  it('is for portal administrators', async () => {
    expect((await save(keys, {})).res.status).toBe(403)
    expect((await save(keys, undefined, { 'rpc.fn_auth_rate_ok': false })).res.status).toBe(429)
  })
})

describe('outside data services', () => {
  const admin = { isPlatformAdmin: true }
  it('are changed by portal administrators only', async () => {
    now.me = { isPlatformAdmin: false }
    world({})
    for (const path of ['intel/admin', 'intel/test', 'intel/sync']) expect((await wake(path)).status).toBe(403)
  })
  it.each([
    [
      { action: 'enable', code: 'X', enabled: true },
      'rpc.fn_intel_set_enabled',
      { p_code: 'X', p_enabled: true, p_override: false },
    ],
    [{ action: 'all', enabled: false }, 'rpc.fn_intel_set_all', { p_enabled: false }],
    [
      { action: 'job', job_key: 'k', minutes: 5 },
      'rpc.fn_intel_set_job',
      { p_job_key: 'k', p_enabled: null, p_minutes: 5 },
    ],
  ])('%o', async (body, name, value) => {
    now.me = admin
    const db = world({})
    expect(await wake('intel/admin', body)).toEqual({ status: 200, ok: true })
    expect(db.own.last(name, 'call')).toEqual(value)
    world({}, { [name]: { error: { message: 'Licence' } } })
    expect(await wake('intel/admin', body)).toEqual({ status: 400, ok: false, error: 'Licence' })
  })
  it('which keys are there is counted, never their values', async () => {
    now.me = admin
    vi.stubEnv('KEY_ONE', 'secret-value')
    const db = world({ 'rpc.fn_intel_credential_env_names': ['KEY_ONE', 'KEY_TWO'] })
    expect(await wake('intel/admin', { action: 'check_credentials' })).toEqual({
      status: 200,
      ok: true,
      configured: 1,
      checked: 2,
    })
    expect(JSON.stringify(db.admin.calls)).not.toContain('secret-value')
    expect((await wake('intel/admin', { action: 'x' })).status).toBe(400)
    vi.unstubAllEnvs()
  })
  it.each([
    [null, true, 404, /Unknown provider/],
    [{ enabled: true, connector_key: 'c' }, false, 409, /All APIs are switched off/],
    [{ enabled: false, connector_key: 'c' }, true, 409, /This API is switched off/],
  ])('a test of %o (all on: %s) is refused', async (provider, on, status, error) => {
    now.me = admin
    world({}, { 'rpc.fn_intel_provider': provider, 'rpc.fn_intel_all_get': on })
    expect(await wake('intel/test', { code: 'open sky' })).toMatchObject({
      status,
      ok: false,
      error: expect.stringMatching(error),
    })
    expect(now.provider).not.toHaveBeenCalled()
  })
  it('a test asks the service once', async () => {
    now.me = admin
    now.provider.mockResolvedValue({ ok: true, detail: 'fine' })
    const db = world(
      {},
      { 'rpc.fn_intel_provider': { enabled: true, connector_key: 'c' }, 'rpc.fn_intel_all_get': true },
    )
    expect(await wake('intel/test', { code: 'open-sky' })).toMatchObject({ ok: true, detail: 'fine' })
    expect(db.own.last('rpc.fn_intel_provider', 'call')).toEqual({ p_code: 'OPENSKY' })
  })
  it('the clock runs what is due; a person runs one job', async () => {
    vi.stubEnv('INTEL_CRON_SECRET', 'clock')
    world({})
    now.jobs.mockResolvedValue([{ job: 'a' }])
    expect(await wake('intel/sync', {}, { 'x-intel-cron': 'clock' })).toMatchObject({ results: [{ job: 'a' }] })
    expect(now.jobs.mock.calls[0][2]).toEqual({ jobKey: undefined, limit: 4 })
    expect((await wake('intel/sync', {}, { 'x-intel-cron': 'wrong' })).status).toBe(401)
    now.me = admin
    expect((await wake('intel/sync', {})).status).toBe(400)
    now.jobs.mockResolvedValue([])
    expect((await wake('intel/sync', { job_key: 'k' })).status).toBe(409)
    now.jobs.mockRejectedValue(new Error('down'))
    expect((await wake('intel/sync', { job_key: 'k' })).error).toBe('down')
    vi.unstubAllEnvs()
  })
  it('an export is a file; a text never becomes a formula, and a negative number stays a number', async () => {
    now.me = {}
    const { GET } = await route('intel/export')
    const get = async (q: string) => (await GET(new Request(`https://e.example/?${q}`) as never)) as Response
    const db = world(
      {},
      { 'rpc.fn_intel_search': [{ name: '=1+1', lat: -12.5, note: 'a "b", c' }, { extra: { x: 1 } }] },
    )
    const file = await get('what=weather&since=never&q=cai')
    expect(await file.text()).toBe(`name,lat,note,extra\r\n'=1+1,-12.5,"a ""b"", c",\r\n,,,"{""x"":1}"`)
    expect(file.headers.get('content-disposition')).toMatch(/bykonsol_weather_\d{4}-\d\d-\d\d\.csv/)
    expect(db.own.last('rpc.fn_intel_search', 'call')).toMatchObject({ p_kind: 'WEATHER', p_since: null, p_q: 'cai' })
    world({}, { 'rpc.fn_intel_providers': [{ a: 1 }] })
    expect(await (await get('format=json')).json()).toEqual([{ a: 1 }])
    expect((await get('what=users')).status).toBe(400)
    world(
      {},
      { 'rpc.fn_intel_providers': { error: { message: 'no' } }, 'rpc.fn_intel_search': { error: { message: 'no' } } },
    )
    expect([(await get('')).status, (await get('what=airport')).status]).toEqual([400, 400])
  })
})

describe('a workflow drawn from a description', () => {
  const ask = (own: object = {}, admin: object = {}, prompt = 'Ask Sales, then ship it') => {
    world({ 'rpc.fn_flow_ai_key': 'k', ...admin }, own)
    return wake('flow/generate', { templateId: ID, prompt })
  }
  it('gives the boxes, or says why not', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ content: [{ type: 'tool_use', input: { nodes: [{ key: 'start' }] } }] }),
    )
    expect(await ask()).toMatchObject({ ok: true, spec: { nodes: [{ key: 'start' }] } })
    // the AI that draws may not switch off the question to a person
    const tools = [{ type: 'email', approval: false }, { type: 'webhook' }, { type: 'lookup' }]
    vi.stubGlobal('fetch', async () =>
      Response.json({
        content: [{ type: 'tool_use', input: { nodes: [{ key: 'a', config: { goal: 'x', tools } }] } }],
      }),
    )
    expect((await ask()).spec.nodes[0].config).toEqual({
      goal: 'x',
      tools: [{ type: 'email', approval: true }, { type: 'webhook', approval: true }, { type: 'lookup' }],
    })
    expect((await ask({}, {}, 'ship')).status).toBe(400)
    expect(await ask({ 'rpc.fn_flow_snapshot': { error: { message: 'Not allowed' } } })).toEqual({
      status: 403,
      ok: false,
      error: 'Not allowed',
    })
    expect((await ask({}, { 'rpc.fn_auth_rate_ok': false })).status).toBe(429)
    expect((await ask({}, { 'rpc.fn_flow_ai_key': null })).error).toMatch(/No AI service key/)
    vi.stubGlobal('fetch', async () => Response.json({}))
    expect((await ask()).error).toMatch(/did not return a workflow/)
    vi.stubGlobal('fetch', async () => Response.json({}, { status: 500 }))
    expect((await ask()).error).toBe('The AI service answered 500')
  })
})

describe('"Test connection" of a mailbox', () => {
  const box = { username: 'u', password: 'p', imap_host: 'imap.x', smtp_host: 'smtp.x' }
  it('tries both servers and says which one fails', async () => {
    world({})
    now.imap = { connect: vi.fn(), list: async () => [1, 2], logout: vi.fn(), close: vi.fn() }
    expect(await wake('email/test', box)).toEqual({
      status: 200,
      ok: true,
      imap: { ok: true, folders: 2 },
      smtp: { ok: true },
    })
    now.smtp.mockRejectedValue(new Error('535 Authentication failed'))
    expect(await wake('email/test', box)).toMatchObject({
      ok: false,
      imap: { ok: true },
      smtp: { ok: false, error: expect.stringMatching(/refused the username or password/) },
    })
  })
  it('needs a name, a password and both servers, and has a limit', async () => {
    world({ 'rpc.fn_auth_rate_ok': false })
    expect((await wake('email/test', { ...box, password: '' })).error).toMatch(/username and password/)
    expect((await wake('email/test', { ...box, smtp_host: '' })).error).toMatch(/both servers/)
    expect((await wake('email/test', box)).status).toBe(429)
    expect(now.smtp).not.toHaveBeenCalled()
  })
})

describe('the search of the portal', () => {
  const find = async (q: string, admin: object = {}, me: object = { isPlatformAdmin: true }) => {
    now.me = me
    const db = world(admin)
    const { GET } = await route('search')
    return { db, res: await answer(await GET(new Request(`https://e.example/?q=${encodeURIComponent(q)}`) as never)) }
  }
  it('finds each kind with the page to open', async () => {
    const { res } = await find('nile', {
      mdx_tables: [
        { id: 'P', code: 'PRT' },
        { id: 'L', code: 'LOC' },
      ],
      mdx_rows: (c: Call) =>
        c.filters.some(f => f[2] === 'P')
          ? [{ row_key: 'V1', tenant_id: 'N', data: { PRT_NAME: 'Nile Mills', TAX_ID: 9 } }]
          : [],
      'rpc.fn_companies': [{ id: 'N', name: 'Nile Foods', company_type: 'customer', tax_id: '1' }],
      users: [
        {
          id: 'U',
          full_name: 'Nile Admin',
          portal_role: 'logistics_manager',
          tenant_id: 'N',
          username: 'nile',
          removed_at: 'x',
        },
      ],
      sales_orders: [
        { id: 'S', order_no: 'N/1', tenant_id: 'N', party_organization_id: null, order_date: '2026-12-01' },
      ],
      email_threads: [{ id: 'E', subject: null, from_address: 'a@nile.example' }],
    })
    const hits = res.hits as { type: string; title: string; sub: string; href: string }[]
    expect(hits.map(h => h.type)).toEqual(['Organization', 'Person', 'Sales order', 'External organization', 'Email'])
    expect(hits[1].sub).toMatch(/ · Nile Foods · nile · REMOVED$/)
    expect(hits[2]).toMatchObject({ sub: 'Nile Foods · 2026-12-01', href: '/orders/sales?q=N%2F1' })
    expect(hits[3]).toMatchObject({ title: 'Nile Mills', sub: 'V1 · Nile Foods · 9' })
    expect(hits[4]).toMatchObject({ title: '(no subject)' })
  })
  it('signs with a meaning for the database are taken out', async () => {
    const { db } = await find('a%,b)"(c*')
    const asked = JSON.stringify(db.admin.calls.find(c => c.on === 'users')?.filters)
    expect(asked).toContain('full_name.ilike.%a b c%')
    expect((await find('%,')).res.hits).toEqual([])
  })
  it('is for portal administrators', async () => {
    const { db, res } = await find('nile', {}, { isPlatformAdmin: false })
    expect([res.status, db.admin.calls]).toEqual([403, []])
  })
})
