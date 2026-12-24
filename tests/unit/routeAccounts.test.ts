import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { codeHash } from '@/features/signup/lib/guard.server'
import { answer, fakeDb } from './support/fakeDb'

// Registration, forgot password and the recovery e-mail (src/app/api/account, api/admin/signups).
const now = vi.hoisted(() => ({
  ...{ admin: {}, own: {}, me: null as object | null, later: [] as (() => Promise<void>)[] },
  mail: vi.fn(),
  ready: true,
}))
vi.mock('next/server', async original => ({
  ...(await original<object>()),
  after: (f: () => Promise<void>) => now.later.push(f),
}))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.own }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))
vi.mock('@/infra/session/me', () => ({ getMe: async () => now.me }))
vi.mock('@/features/signup/lib/mailer.server', () => ({ sendMail: now.mail, mailReady: () => now.ready }))
const { POST: SIGNUP } = await import('@/app/api/account/signup/route')
const { POST: FORGOT } = await import('@/app/api/account/forgot/route')
const { POST: RECOVERY } = await import('@/app/api/account/recovery/route')
const { POST: EMAIL } = await import('@/app/api/account/email/route')
const { POST: NOT_MINE } = await import('@/app/api/account/not-mine/route')
const { POST: REGISTRATION } = await import('@/app/api/account/registration/route')
const { POST: DECIDE } = await import('@/app/api/admin/signups/route')

const ID = '00000000-0000-4000-8000-000000000001'
const LINK = { 'auth.generateLink': { properties: { hashed_token: 'a+b' } } }
const post = (body: object, origin = 'https://bykonsol-test.vercel.app') =>
  new NextRequest(`${origin}/api`, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
  })

function world(admin: object, own: object = {}, user: { id: string } | null = { id: ID }) {
  const a = fakeDb({ 'rpc.fn_auth_rate_ok': true, ...admin })
  const o = fakeDb({ ...own }, user)
  Object.assign(o.db.auth, { signOut: vi.fn() })
  now.admin = a.db
  now.own = o.db
  return { admin: a, own: o }
}
/** What the route does after its answer. */
const afterwards = async () => {
  for (const f of now.later.splice(0)) await f()
}
/** Address and text of the e-mails that went out. */
const mails = () => now.mail.mock.calls.map(([, to, mail]) => ({ to, ...mail }))
beforeEach(() => {
  now.mail.mockReset().mockResolvedValue(true)
  now.later.length = 0
  now.ready = true
  now.me = null
})

describe('register', () => {
  const ask = async (body: object) => {
    const res = await answer(await SIGNUP(post(body)))
    await afterwards()
    return res
  }
  it('a new address gets an account that is not confirmed, and a link to our own site', async () => {
    const db = world({ ...LINK, 'auth.createUser': { user: { id: ID } } })
    expect(await ask({ email: 'New@Nile.example' })).toEqual({ status: 200, ok: true })
    expect(db.admin.last('auth', 'createUser')).toEqual([{ email: 'new@nile.example', email_confirm: false }])
    expect(mails()).toEqual([expect.objectContaining({ to: 'new@nile.example' })])
    expect(JSON.stringify(mails())).toContain('https://bykonsol-test.vercel.app/reset?token_hash=a%2Bb')
  })
  it('a known address gets the same answer and a link to reset; no second account', async () => {
    const db = world({
      ...LINK,
      users: { id: ID },
      'rpc.fn_recovery_target': {
        user_id: ID,
        login: 'x@portal',
        name: 'Mona',
        language: 'fr',
        mail_to: 'mona@nile.example',
      },
    })
    expect(await ask({ email: 'mona@nile.example' })).toEqual({ status: 200, ok: true })
    expect(db.admin.writes()).toEqual(['auth.generateLink'])
    expect(mails()[0]).toMatchObject({ to: 'mona@nile.example' })
  })
  it.each([
    ['a robot', { company_fax: 'x' }, {}],
    ['an address that may not sign in', {}, { 'auth.createUser': { error: { message: 'exists' } } }],
    ['no link', {}, { 'auth.createUser': { user: { id: ID } }, 'auth.generateLink': null }],
    [
      'too many e-mails to one address',
      {},
      { 'rpc.fn_auth_rate_ok': (c: { value: { p_key: string } }) => !c.value.p_key.startsWith('mail:') },
    ],
  ])('%s gets the same answer, and no e-mail', async (_, more, admin) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    world({ ...LINK, ...admin })
    expect(await ask({ email: 'a@nile.example', ...more })).toEqual({ status: 200, ok: true })
    expect(now.mail).not.toHaveBeenCalled()
  })
  it('refuses a wrong address, an address of the portal, too many tries, and without a mail server', async () => {
    world({ 'rpc.fn_auth_rate_ok': false })
    expect((await ask({ email: 'nobody' })).status).toBe(400)
    expect((await ask({ email: 'x@portal.bykonsol.com' })).status).toBe(400)
    expect((await ask({ email: 'a@nile.example' })).status).toBe(429)
    now.ready = false
    expect(await ask({ email: 'a@nile.example' })).toMatchObject({ status: 503, code: 'mail_off' })
  })
})

describe('forgot password', () => {
  const ask = async (body: object) => {
    const res = await answer(await FORGOT(post(body, 'https://evil.example')))
    await afterwards()
    return res
  }
  it('mails the link to the address on file, never to a site named by the request', async () => {
    world({
      ...LINK,
      'rpc.fn_recovery_target': { login: 'mona@portal', name: 'Mona', language: 'en', mail_to: 'mona@nile.example' },
    })
    expect(await ask({ login: 'mona' })).toEqual({ status: 200, ok: true })
    expect(mails()).toHaveLength(1)
    expect(mails()[0].to).toBe('mona@nile.example')
    expect(JSON.stringify(mails())).not.toContain('evil')
  })
  it('an unknown name gets the same answer, and no e-mail', async () => {
    world(LINK)
    expect(await ask({ login: 'nobody' })).toEqual({ status: 200, ok: true })
    expect(now.mail).not.toHaveBeenCalled()
  })
  it('a problem behind the answer is written down without the address', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    world({ 'rpc.fn_recovery_target': { login: 'l', name: '', language: null, mail_to: 'mona@nile.example' } })
    expect((await ask({ login: 'mona' })).ok).toBe(true)
    expect(log).toHaveBeenCalledWith('forgot mail:', 'no link')
  })
  it('refuses too short a name and too many tries', async () => {
    world({ 'rpc.fn_auth_rate_ok': false })
    expect((await ask({ login: 'ab' })).status).toBe(400)
    expect((await ask({ login: 'mona' })).status).toBe(429)
  })
})

describe('the recovery e-mail', () => {
  const ask = async (body: object) => answer(await RECOVERY(post(body)))
  it('mails a code of six digits and keeps only its fingerprint', async () => {
    const db = world({ 'rpc.fn_recovery_start': { ok: true } })
    expect(await ask({ email: 'Mona@Home.example', password: 'p' })).toEqual({ status: 200, ok: true })
    const [code] = JSON.stringify(mails()[0]).match(/\b\d{6}\b/) ?? []
    const kept = db.admin.last('rpc.fn_recovery_start', 'call')
    expect(kept).toEqual({
      p_user: ID,
      p_password: 'p',
      p_email: 'mona@home.example',
      p_code_hash: codeHash(ID, String(code)),
    })
  })
  it('confirms the code, also typed with spaces', async () => {
    const db = world({ 'rpc.fn_recovery_verify': { ok: true } })
    expect(await ask({ code: '123 456' })).toEqual({ status: 200, ok: true })
    expect(db.admin.last('rpc.fn_recovery_verify', 'call')).toEqual({ p_user: ID, p_code_hash: codeHash(ID, '123456') })
  })
  it.each([
    [{ code: '12' }, {}, 400, /not correct/],
    [{ code: '123456' }, {}, 400, /not correct/],
    [{ code: '123456' }, { 'rpc.fn_recovery_verify': { ok: false, reason: 'Too late' } }, 400, /^Too late$/],
    [
      { code: '123456' },
      { 'rpc.fn_recovery_verify': { error: { message: 'secret detail' } } },
      500,
      /^Something went wrong/,
    ],
    [{ email: 'x' }, {}, 400, /real e-mail/],
    [{ email: 'a@b.example' }, { 'rpc.fn_auth_rate_ok': false }, 429, /Too many/],
    [
      { email: 'a@b.example' },
      { 'rpc.fn_recovery_start': { ok: false, reason: 'Wrong password' } },
      400,
      /^Wrong password$/,
    ],
    [
      { email: 'a@b.example' },
      { 'rpc.fn_recovery_start': { error: { message: 'secret detail' } } },
      500,
      /^Something went wrong/,
    ],
  ])('%o is refused', async (body, admin, status, error) => {
    world(admin)
    expect(await ask(body)).toEqual({ status, ok: false, error: expect.stringMatching(error) })
    expect(now.mail).not.toHaveBeenCalled()
  })
  it('says when the e-mail did not go out', async () => {
    world({ 'rpc.fn_recovery_start': { ok: true } })
    now.mail.mockResolvedValue(false)
    expect((await ask({ email: 'a@b.example' })).status).toBe(502)
  })
})

describe('the sign-in e-mail of the Super Admin', () => {
  const ask = async (body: object) => answer(await EMAIL(post(body)))
  const WAS = { email: 'spare@home.example', verified_at: '2026-01-01', pending_email: 'new@home.example' }
  const RIGHT = { account_recovery: WAS, 'rpc.fn_recovery_verify': { ok: true } }
  const DOWN = { error: { message: 'secret detail' } }
  beforeEach(() => {
    now.me = { id: ID, email: 'old@home.example', isSuperAdmin: true }
  })
  it('moves to the confirmed address and leaves the recovery e-mail as it was', async () => {
    const db = world(RIGHT)
    expect(await ask({ code: '123 456' })).toEqual({ status: 200, ok: true })
    expect(db.admin.last('rpc.fn_recovery_verify', 'call')).toEqual({ p_user: ID, p_code_hash: codeHash(ID, '123456') })
    expect(db.admin.writes()).toEqual(['account_recovery.update', 'auth.updateUserById', 'users.update'])
    expect(db.admin.last('account_recovery', 'update')).toEqual({ email: WAS.email, verified_at: WAS.verified_at })
    expect(db.admin.last('auth', 'updateUserById')).toEqual([ID, { email: 'new@home.example', email_confirm: true }])
    expect(db.admin.last('users', 'update')).toEqual({ email: 'new@home.example' })
  })
  it('puts the old address back when the profile refuses the new one', async () => {
    const db = world({ ...RIGHT, 'users.update': DOWN })
    expect((await ask({ code: '123456' })).status).toBe(500)
    expect(db.admin.last('auth', 'updateUserById')).toEqual([ID, { email: 'old@home.example', email_confirm: true }])
  })
  it.each([
    [null, RIGHT, 401],
    [{ id: ID, isPlatformAdmin: true, isSuperAdmin: false }, RIGHT, 403],
  ])('%o may not', async (me, admin, status) => {
    now.me = me
    const db = world(admin)
    expect((await ask({ code: '123456' })).status).toBe(status)
    expect(db.admin.writes()).toEqual([])
  })
  it.each([
    ['12', RIGHT, 400, /not correct/],
    ['123456', {}, 400, /expired/],
    ['123456', { account_recovery: DOWN }, 500, /^Something went wrong/],
    ['123456', { account_recovery: WAS }, 400, /not correct/],
    ['123456', { ...RIGHT, 'rpc.fn_recovery_verify': { ok: false, reason: 'Too late' } }, 400, /^Too late$/],
    ['123456', { ...RIGHT, 'rpc.fn_recovery_verify': DOWN }, 500, /^Something went wrong/],
    ['123456', { ...RIGHT, 'account_recovery.update': DOWN }, 500, /^Something went wrong/],
    ['123456', { ...RIGHT, 'auth.updateUserById': DOWN }, 500, /^Something went wrong/],
  ])('%s is refused (%#)', async (code, admin, status, error) => {
    const db = world(admin)
    expect(await ask({ code })).toEqual({ status, ok: false, error: expect.stringMatching(error) })
    expect(db.admin.writes()).not.toContain('users.update')
  })
})

describe('"I already have an account"', () => {
  it('removes only an empty sign-in of the person', async () => {
    const db = world({ organization_signups: { status: 'DRAFT' } })
    expect((await NOT_MINE()).status).toBe(200)
    expect(db.admin.writes()).toEqual(['organization_signups.delete', 'auth.deleteUser'])
    expect(db.admin.last('auth', 'deleteUser')).toEqual([ID])
  })
  it.each([
    ['a person of an organization', { users: { id: ID } }],
    ['a registration that was sent', { organization_signups: { status: 'SUBMITTED' } }],
  ])('%s stays', async (_, admin) => {
    const db = world(admin)
    expect((await NOT_MINE()).status).toBe(409)
    expect(db.admin.writes()).toEqual([])
  })
})

describe('the end of a registration', () => {
  it('tells every Portal Super Admin with a real mailbox', async () => {
    world(
      { users: [{ email: 'owner@byk.example', language: 'ar' }, { email: 'x@portal.bykonsol.com' }, { email: null }] },
      { 'rpc.fn_signup_submit': { full_name: 'Mona', organization_name: 'Nile Foods', state: 'held' } },
    )
    expect(await answer(await REGISTRATION(post({})))).toMatchObject({
      status: 200,
      me: { organization_name: 'Nile Foods' },
    })
    await afterwards()
    expect(mails().map(m => m.to)).toEqual(['owner@byk.example'])
    expect(JSON.stringify(mails())).toContain('Nile Foods')
  })
  it('a refusal of the database is told, and nobody is mailed', async () => {
    world({}, { 'rpc.fn_signup_submit': { error: { message: 'Choose a country' } } })
    expect(await answer(await REGISTRATION(post({})))).toEqual({ status: 400, ok: false, error: 'Choose a country' })
    expect(now.later).toEqual([])
  })
})

describe('the decision on a registration', () => {
  const decide = async (action: string, own: unknown, admin: object = {}, me: object = { isSuperAdmin: true }) => {
    now.me = me
    const db = world(admin, { 'rpc.fn_signup_decide': own })
    return { db, res: await answer(await DECIDE(post({ id: ID, action, reason: 'Later' }))) }
  }
  const done = {
    user_id: ID,
    email: 'mona@nile.example',
    language: 'en',
    full_name: 'Mona',
    company: 'Nile',
    status: 'DONE',
  }
  it('mails the result with the page to open', async () => {
    const yes = await decide('NEW', done)
    expect(yes.res).toEqual({ status: 'DONE', ok: true, mailed: true, warning: '', skipped: [] })
    expect(JSON.stringify(mails())).toContain('/login')
    await decide('INFO', done)
    expect(JSON.stringify(mails().at(-1))).toContain('/onboarding')
  })
  it('a rejected person can no longer sign in', async () => {
    const { db } = await decide('REJECT', done, { users: { id: ID } })
    expect(db.admin.last('auth', 'updateUserById')).toEqual([ID, { ban_duration: '876000h' }])
    const { res } = await decide('REJECT', done, {
      users: { id: ID },
      'auth.updateUserById': { error: { message: 'x' } },
    })
    expect(res.warning).toMatch(/could not be closed/)
  })
  it('a plain user gets no e-mail; without a mail server the decision stands', async () => {
    expect((await decide('USER', done)).res.mailed).toBeNull()
    now.ready = false
    expect((await decide('LM', done)).res).toMatchObject({ ok: true, mailed: false })
    expect(now.mail).not.toHaveBeenCalled()
  })
  it('only the Super Admin decides, and only with an action that exists', async () => {
    const { db, res } = await decide('NEW', done, {}, { isSuperAdmin: false })
    expect([res.status, db.own.calls]).toEqual([403, []])
    expect((await decide('BURN', done)).res.status).toBe(400)
    expect((await decide('NEW', { error: { message: 'Already decided' } })).res.error).toBe('Already decided')
  })
})
