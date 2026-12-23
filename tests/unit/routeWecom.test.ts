import crypto from 'node:crypto'
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { answer, fakeDb, sent, type Call } from './support/fakeDb'
import { fileName, goesAsImage } from '@/features/messaging/lib/wecom'
import { wordsOf } from '@/features/messaging/lib/wecomSync'

// WeCom (WeChat): the sealed calls from WeCom, fetching messages page by page, answers and the setup. WeCom itself is a stand-in.
const now = vi.hoisted(() => ({ admin: {}, own: {}, later: [] as (() => unknown)[], rate: true }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.own }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))
vi.mock('next/server', async original => ({
  ...(await original<object>()),
  after: (work: () => unknown) => now.later.push(work),
}))

const AES = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG'
const KEYS = { corp_id: 'ww0123456789abcdef', token: 'word', aes_key: AES, secret: 'app-secret' }
const ME = '00000000-0000-4000-8000-000000000001'
const ORG = '00000000-0000-4000-8000-0000000000aa'
const ACCOUNT = { id: 'acc', open_kfid: 'wk1', organization_id: ORG, sync_cursor: 'c0' }

type Asked = { path: string; query: URLSearchParams; headers: Headers; body: unknown }
let asked: Asked[] = []
/** The stand-in for WeCom: an answer for each path, or a function of the question. */
function wecom(answers: Record<string, unknown>) {
  asked = []
  const fake = async (url: URL, init: RequestInit) => {
    const path = url.pathname.replace('/cgi-bin/', '')
    const body = typeof init.body === 'string' ? JSON.parse(init.body) : init.body
    const q = { path, query: url.searchParams, headers: new Headers(init.headers), body }
    asked.push(q)
    if (path === 'gettoken' && !answers.gettoken)
      return Response.json({ errcode: 0, access_token: 'pass', expires_in: 7200 })
    const given = answers[path]
    const got = typeof given === 'function' ? given(q) : given
    if (got === undefined) throw new Error('no answer')
    return got instanceof Response ? got : Response.json({ errcode: 0, ...got })
  }
  vi.stubGlobal('fetch', fake)
}
const askedFor = (path: string) => asked.filter(a => a.path === path)

function world(admin: object = {}, own: object = {}, keys: object | null = KEYS) {
  const a = fakeDb({ 'rpc.fn_wecom_client': keys, 'rpc.fn_auth_rate_ok': true, 'rpc.fn_wecom_save': true, ...admin })
  const o = fakeDb({ 'rpc.is_platform_admin': true, ...own }, { id: ME })
  now.admin = a.db
  now.own = o.db
  return { admin: a, own: o }
}
const route = async (name: string) =>
  import(/* @vite-ignore */ `@/app/api/wecom/${name}/route`) as Promise<Record<string, (r: never) => Promise<Response>>>
const post = async (name: string, body: object) => answer(await (await route(name)).POST(sent(body) as never))
const runLater = async () => {
  for (const work of now.later.splice(0)) await work()
}

/** Seals a text the way WeCom does. */
function seal(text: string, corp = KEYS.corp_id) {
  const key = Buffer.from(`${AES}=`, 'base64')
  const length = Buffer.alloc(4)
  length.writeUInt32BE(Buffer.byteLength(text))
  const open = Buffer.concat([crypto.randomBytes(16), length, Buffer.from(text), Buffer.from(corp)])
  const pad = 32 - (open.length % 32)
  const c = crypto.createCipheriv('aes-256-cbc', key, key.subarray(0, 16)).setAutoPadding(false)
  return Buffer.concat([c.update(Buffer.concat([open, Buffer.alloc(pad, pad)])), c.final()]).toString('base64')
}
const sign = (sealed: string, token = KEYS.token) =>
  crypto.createHash('sha1').update([token, '1', 'n', sealed].sort().join('')).digest('hex')
const address = (signature: string, echostr = '') =>
  `https://e.example/api?${new URLSearchParams({ msg_signature: signature, timestamp: '1', nonce: 'n', ...(echostr && { echostr }) })}`
const called = async (xml: string, o: { token?: string; corp?: string } = {}) => {
  const sealed = seal(xml, o.corp)
  const body = `<xml><ToUserName><![CDATA[x]]></ToUserName><Encrypt><![CDATA[${sealed}]]></Encrypt></xml>`
  const res = await (
    await route('callback')
  ).POST(new NextRequest(address(sign(sealed, o.token)), { method: 'POST', body }) as never)
  return res.status
}
const NEWS =
  '<xml><MsgType><![CDATA[event]]></MsgType><Event><![CDATA[kf_msg_or_event]]></Event><Token><![CDATA[call-token]]></Token><OpenKfId><![CDATA[wk1]]></OpenKfId></xml>'

const hello = (more: object = {}) => ({
  ...{ msgid: 'm1', open_kfid: 'wk1', external_userid: 'wm-li', send_time: 1_766_500_000, origin: 3 },
  ...{ msgtype: 'text', text: { content: 'Hello 你好' } },
  ...more,
})
const saved = (db: ReturnType<typeof world>) =>
  db.admin.calls.filter(c => c.on === 'rpc.fn_wecom_save').map(c => (c.value as { p_message: object }).p_message)

beforeEach(() => {
  vi.resetModules()
  now.later = []
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('the check of the address by WeCom', () => {
  const check = async (signature: string, echostr: string) =>
    (await route('callback')).GET(new NextRequest(address(signature, echostr)) as never)
  it('answers with the opened word and remembers that WeCom was here, also before there is a secret', async () => {
    const db = world({}, {}, { ...KEYS, secret: undefined })
    const sealed = seal('4711')
    const res = await check(sign(sealed), sealed)
    expect([res.status, await res.text()]).toEqual([200, '4711'])
    await runLater()
    expect(db.admin.calls.map(c => c.on)).toContain('rpc.fn_wecom_callback_seen')
  })
  it.each([
    ['a wrong signature', () => [sign(seal('1')), seal('1')]],
    ['a word sealed for somebody else', () => [seal('1', 'wwother')].flatMap(s => [sign(s), s])],
    ['something that is not sealed', () => [sign('abc'), 'abc']],
  ])('refuses %s', async (_, make) => {
    world()
    const [signature, sealed] = make()
    expect((await check(signature, sealed)).status).toBe(403)
    expect(now.later).toHaveLength(0)
  })
  it('refuses everybody while nothing is set up', async () => {
    world({}, {}, null)
    const sealed = seal('1')
    expect((await check(sign(sealed), sealed)).status).toBe(403)
  })
})

describe('new messages', () => {
  const run = async (pages: object[], admin: object = {}, more: object = {}) => {
    const db = world({ wecom_accounts: [ACCOUNT], wa_messages: [], 'storage.upload': {}, ...admin })
    let page = 0
    wecom({
      'kf/sync_msg': () => pages[page++],
      'kf/customer/batchget': { customer_list: [{ external_userid: 'wm-li', nickname: 'Li' }] },
      ...more,
    })
    const status = await called(NEWS)
    expect(asked).toEqual([]) // WeCom has its answer before anything is fetched
    await runLater()
    return { db, status }
  }

  it('are fetched page by page with the token of the call, also after an empty page', async () => {
    const { db, status } = await run([
      { next_cursor: 'c1', has_more: 1, msg_list: [] },
      { next_cursor: 'c2', has_more: 0, msg_list: [hello()] },
    ])
    expect(status).toBe(200)
    expect(askedFor('kf/sync_msg').map(a => a.body)).toEqual([
      expect.objectContaining({ open_kfid: 'wk1', cursor: 'c0', token: 'call-token' }),
      expect.objectContaining({ cursor: 'c1' }),
    ])
    expect(saved(db)).toEqual([
      expect.objectContaining({
        msgid: 'm1',
        external_userid: 'wm-li',
        direction: 'in',
        body: 'Hello 你好',
        nickname: 'Li',
      }),
    ])
    const places = db.admin.calls.filter(c => c.verb === 'update').map(c => c.value)
    expect(places).toMatchObject([{ sync_cursor: 'c1' }, { sync_cursor: 'c2' }, { sync_error: null }])
  })
  it('a page that could not be saved is asked for again next time', async () => {
    const { db } = await run([{ next_cursor: 'c1', has_more: 0, msg_list: [hello()] }], {
      'rpc.fn_wecom_save': { error: { message: 'x', code: '57014' } },
    })
    expect(db.admin.last('wecom_accounts', 'update')).toMatchObject({ sync_error: expect.stringContaining('57014') })
    expect(db.admin.calls.some(c => c.verb === 'update' && 'sync_cursor' in (c.value as object))).toBe(false)
  })
  it('a photo is kept in the private folder of the organization', async () => {
    const image = new Response('jpg', {
      headers: { 'content-type': 'image/jpeg', 'content-disposition': 'attachment; filename="seal photo.jpg"' },
    })
    const { db } = await run(
      [{ has_more: 0, msg_list: [hello({ msgtype: 'image', image: { media_id: 'M' } })] }],
      {},
      { 'media/get': image },
    )
    expect(saved(db)[0]).toMatchObject({
      media_id: 'M',
      media_name: 'seal photo.jpg',
      media_mime: 'image/jpeg',
      body: null,
    })
    expect((saved(db)[0] as { media_path: string }).media_path).toMatch(
      new RegExp(`^${ORG}/wecom/[0-9a-f]{16}-seal_photo.jpg$`),
    )
  })
  it('a photo that WeCom does not give is still a message', async () => {
    const { db } = await run(
      [{ has_more: 0, msg_list: [hello({ msgtype: 'image', image: { media_id: 'M' } })] }],
      {},
      {
        'media/get': { errcode: 40007 },
      },
    )
    expect(saved(db)[0]).toMatchObject({ media_id: 'M' })
    expect(saved(db)[0]).not.toHaveProperty('media_path')
  })
  it('what a colleague wrote in the WeCom app counts as sent; incomplete and known messages are left out', async () => {
    const { db } = await run(
      [{ has_more: 0, msg_list: [hello({ origin: 5 }), hello({ msgid: 'm2', send_time: 0 }), hello({ msgid: 'm3' })] }],
      { wa_messages: (c: Call) => (c.filters.some(f => f[2] === 'm3') ? [{ id: 'old' }] : []) },
    )
    expect(saved(db)).toEqual([expect.objectContaining({ msgid: 'm1', direction: 'out' })])
  })
  it('an answer that did not arrive is marked with the reason, a message taken back too', async () => {
    const event = (e: object) => ({ msgid: 'e', origin: 4, msgtype: 'event', event: e })
    const failed = event({ event_type: 'msg_send_fail', fail_msgid: 'out1', fail_type: 4 })
    const back = event({ event_type: 'user_recall_msg', recall_msgid: 'm1' })
    const { db } = await run([{ has_more: 0, msg_list: [failed, back] }])
    const marks = db.admin.calls.filter(c => c.on === 'wa_messages' && c.verb === 'update')
    expect(marks.map(c => c.value)).toEqual([
      { status: 'failed', error: expect.stringContaining('48 hours') },
      { status: 'recalled', error: null },
    ])
    expect(marks.map(c => c.filters[0][2])).toEqual(['out1', 'm1'])
  })
  it('calls that are not from WeCom fetch nothing', async () => {
    world({ wecom_accounts: [ACCOUNT] })
    expect(await called(NEWS, { token: 'guess' })).toBe(403)
    expect(await called(NEWS, { corp: 'wwother' })).toBe(403)
    expect(now.later).toHaveLength(0)
  })
  it('the half-hourly run needs the secret of the database, then looks at every account', async () => {
    const db = world({
      wecom_accounts: [ACCOUNT],
      'rpc.fn_email_secret_ok': (c: Call) => (c.value as { p_secret: string }).p_secret === 's',
    })
    wecom({ 'kf/sync_msg': { errcode: 45009, errmsg: 'limit' } })
    const wake = async (secret: string) => {
      const req = new Request('https://e.example', { method: 'POST', headers: { 'x-email-secret': secret } })
      return answer(await (await route('sync')).POST(req as never))
    }
    expect((await wake('')).status).toBe(401)
    expect((await wake('wrong')).status).toBe(401)
    expect(await wake('s')).toMatchObject({ status: 200, accounts: 1, failed: 1 })
    expect(db.admin.last('wecom_accounts', 'update')).toMatchObject({
      sync_error: expect.stringContaining('no more calls'),
    })
  })
})

describe('an answer', () => {
  const START = { id: 'out', open_kfid: 'wk1', external_userid: 'wm-li' }
  it('goes out once the database allows it, and is marked as sent', async () => {
    const db = world({}, { 'rpc.fn_wecom_send_start': START })
    wecom({ 'kf/send_msg': { msgid: 'wx1' } })
    expect((await post('send', { contact: ME, text: ' Hi ' })).status).toBe(200)
    expect(askedFor('kf/send_msg')[0].body).toEqual({
      touser: 'wm-li',
      open_kfid: 'wk1',
      msgtype: 'text',
      text: { content: ' Hi ' },
    })
    expect(db.admin.last('wa_messages', 'update')).toMatchObject({ status: 'sent', wa_id: 'wx1' })
  })
  it('is not sent when the database says no', async () => {
    world({}, { 'rpc.fn_wecom_send_start': { error: { message: 'All 5 answers are used' } } })
    wecom({})
    expect(await post('send', { contact: ME, text: 'Hi' })).toMatchObject({
      status: 400,
      error: 'All 5 answers are used',
    })
    expect(asked).toEqual([])
  })
  it('that WeChat refuses is marked, and the person reads why', async () => {
    const db = world({}, { 'rpc.fn_wecom_send_start': START })
    wecom({ 'kf/send_msg': { errcode: 95018, errmsg: 'session status invalid' } })
    expect(await post('send', { contact: ME, text: 'Hi' })).toMatchObject({
      status: 502,
      error: expect.stringContaining('taken it over'),
    })
    expect(db.admin.last('wa_messages', 'update')).toMatchObject({ status: 'failed' })
  })
  it('with a file: it is uploaded to WeCom first, a photo as a photo', async () => {
    world({ 'storage.download': new Blob(['x']) }, { 'rpc.fn_wecom_send_start': START })
    wecom({ 'media/upload': { media_id: 'M' }, 'kf/send_msg': { msgid: 'wx2' } })
    const file = { contact: ME, path: `${ORG}/outbox/${ME}/a.png`, name: 'a.png', mime: 'image/png' }
    expect((await post('send', file)).status).toBe(200)
    expect(askedFor('media/upload')[0].query.get('type')).toBe('image')
    expect(askedFor('kf/send_msg')[0].body).toMatchObject({ msgtype: 'image', image: { media_id: 'M' } })
  })
  it('a pass that ended early is renewed once', async () => {
    world({}, { 'rpc.fn_wecom_send_start': START })
    let n = 0
    wecom({ 'kf/send_msg': () => (n++ ? { msgid: 'wx3' } : { errcode: 42001 }) })
    expect((await post('send', { contact: ME, text: 'Hi' })).status).toBe(200)
    expect(askedFor('gettoken')).toHaveLength(2)
  })
})

describe('the setup', () => {
  const FORM = { corp_id: KEYS.corp_id, secret: '', relay_url: '', relay_key: '' }
  it('the corp id alone is saved without asking WeCom', async () => {
    const db = world({}, {}, null)
    wecom({})
    expect(await post('setup', FORM)).toMatchObject({ status: 200, connected: false })
    expect(asked).toEqual([])
    expect(db.own.last('rpc.fn_set_wecom', 'call')).toMatchObject({ p_corp_id: KEYS.corp_id })
  })
  it('keys that work are saved; the calls go through the relay with its key', async () => {
    const db = world()
    wecom({ 'kf/account/list': { account_list: [] } })
    const relay = { relay_url: 'https://relay.example.com/', relay_key: 'k' }
    expect(await post('setup', { ...FORM, secret: 'new', ...relay })).toMatchObject({ status: 200, connected: true })
    expect(askedFor('kf/account/list')[0].headers.get('x-relay-key')).toBe('k')
    expect(askedFor('gettoken')[0].query.get('corpsecret')).toBe('new')
    expect(db.own.last('rpc.fn_set_wecom', 'call')).toMatchObject({ p_secret: 'new', p_relay_key: 'k' })
  })
  it('keys that WeCom refuses are not saved, and the reason says what to do', async () => {
    const db = world()
    wecom({ 'kf/account/list': { errcode: 60020, errmsg: 'not allow to access from your ip' } })
    expect(await post('setup', FORM)).toMatchObject({ status: 400, error: expect.stringContaining('trusted IPs') })
    expect(db.own.last('rpc.fn_set_wecom', 'call')).toBeUndefined()
  })
  it('a relay on a private address is refused, and so is everybody but an administrator', async () => {
    world()
    wecom({})
    expect((await post('setup', { ...FORM, relay_url: 'https://10.0.0.1' })).status).toBe(400)
    world({}, { 'rpc.is_platform_admin': false })
    expect((await post('setup', FORM)).status).toBe(403)
    expect((await post('accounts', {})).status).toBe(403)
    expect(asked).toEqual([])
  })
  it('an account gets its link and its organization, and its messages are fetched', async () => {
    const db = world({ wecom_accounts: [ACCOUNT] })
    wecom({
      'kf/account/list': { account_list: [{ open_kfid: 'wk1', name: 'Nile' }] },
      'kf/add_contact_way': { url: 'https://work.weixin.qq.com/kfid/x' },
      'kf/sync_msg': { has_more: 0, msg_list: [] },
    })
    expect((await post('accounts', { open_kfid: 'wk9', organization_id: ORG })).status).toBe(404)
    expect((await post('accounts', { open_kfid: 'wk1', organization_id: ORG })).status).toBe(200)
    expect(db.own.last('rpc.fn_set_wecom_account', 'call')).toEqual({
      ...{ p_open_kfid: 'wk1', p_name: 'Nile', p_link: 'https://work.weixin.qq.com/kfid/x', p_organization: ORG },
    })
    await runLater()
    expect(askedFor('kf/sync_msg')).toHaveLength(1)
  })
  it('the list shows which organization has which account', async () => {
    world(
      {},
      { wecom_accounts: [{ open_kfid: 'wk1', name: 'Old', organization_id: ORG, link_url: 'l', sync_error: null }] },
    )
    wecom({
      'kf/account/list': {
        account_list: [
          { open_kfid: 'wk1', name: 'Nile' },
          { open_kfid: 'wk2', name: 'Free' },
        ],
      },
    })
    const got = await answer(await (await route('accounts')).GET(undefined as never))
    expect(got.accounts).toMatchObject([
      { name: 'Nile', organization_id: ORG },
      { name: 'Free', organization_id: null },
    ])
  })
  it('the status gives the callback address to administrators only', async () => {
    world({}, { 'rpc.fn_wecom_status': { ready: true, setup: { corp_id: 'ww' } } })
    const read = async () => answer(await (await route('status')).GET(undefined as never))
    expect((await read()).setup.callback).toMatch(/\/api\/wecom\/callback$/)
    world({}, { 'rpc.fn_wecom_status': { ready: true } })
    expect(await read()).toEqual({ status: 200, ready: true })
  })
})

describe('small rules', () => {
  it.each([
    [
      { msgtype: 'location', location: { name: 'Port', address: 'Ningbo', latitude: 29.9, longitude: 121.6 } },
      'Port · Ningbo · 29.9, 121.6',
    ],
    [{ msgtype: 'link', link: { title: 'T', url: 'https://x' } }, 'T · https://x'],
    [{ msgtype: 'miniprogram', miniprogram: { title: 'Mini' } }, 'Mini'],
    [{ msgtype: 'voice', voice: { media_id: 'v' } }, ''],
    [{ msgtype: 'merged_msg' }, '[merged_msg]'],
  ])('the words of %j', (m, words) => expect(wordsOf({ msgid: 'x', ...m })).toBe(words))
  it('names of files, also in Chinese', () => {
    expect(fileName(`attachment; filename="a.pdf"; filename*=utf-8''%E5%8F%91%E7%A5%A8.pdf`)).toBe('发票.pdf')
    expect(fileName('attachment; filename="100%.pdf"')).toBe('100%.pdf')
    expect(fileName(null)).toBe('')
  })
  it('only small photos go as photos', () => {
    expect([goesAsImage('image/png', 10), goesAsImage('image/png', 3e6), goesAsImage('image/heic', 10)]).toEqual([
      true,
      false,
      false,
    ])
  })
})
