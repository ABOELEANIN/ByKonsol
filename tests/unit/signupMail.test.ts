// Account e-mails: who sends them, what is in them, and that no failure or address leaks out.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextRequest } from 'next/server'

const mail = vi.hoisted(() => ({ transport: vi.fn(), send: vi.fn(), smtp: vi.fn(), hasLogin: vi.fn(), box: vi.fn() }))
vi.mock('nodemailer', () => ({ default: { createTransport: mail.transport } }))
vi.mock('@/features/messaging/mailServer', () => ({
  hasLogin: mail.hasLogin,
  smtpTransport: mail.smtp,
  withToken: async () => ({ accessToken: 'token' }),
}))
vi.mock('@/features/signup/data/admin.server', () => ({ portalMailbox: mail.box }))
import { clientIp, codeHash, linkOrigin, rateKey } from '@/features/signup/lib/guard.server'
import { mailReady, sendMail } from '@/features/signup/lib/mailer.server'
import { buildMail, ownerMail } from '@/features/signup/lib/mailTexts'

const LIVE = 'https://mylogistics.bykonsol.app'

describe('addresses and keys', () => {
  it.each([
    [LIVE, false, LIVE],
    ['https://bykonsol-test.vercel.app', false, 'https://bykonsol-test.vercel.app'],
    ['http://localhost:3000', true, 'http://localhost:3000'],
    ['http://127.0.0.1:80', true, 'http://127.0.0.1:80'],
    ['http://localhost:3000', false, LIVE],
    ['https://other.example.com', true, LIVE],
    ['x http://localhost:3000', true, LIVE],
    ['http://localhost:3000.example.com', true, LIVE],
    ['http://localhost', true, LIVE],
  ])('links for %s (development: %s) go to %s', (origin, dev, to) => expect(linkOrigin(origin, dev)).toBe(to))
  it.each([
    ['production', LIVE],
    ['development', 'http://localhost:3000'],
  ])('in %s a local address gives %s', (mode, to) => {
    vi.stubEnv('NODE_ENV', mode)
    expect(linkOrigin('http://localhost:3000')).toBe(to)
    vi.unstubAllEnvs()
  })
  it('makes one short key per address, whatever the capitals', () => {
    expect(rateKey('ip', ' A@B.co ')).toBe(rateKey('ip', 'a@b.co'))
    expect(rateKey('ip', 'a@b.co')).toMatch(/^ip:[0-9a-f]{32}$/)
    expect(rateKey('ip', 'abc')).toBe('ip:ba7816bf8f01cfea414140de5dae2223')
  })
  it('gives the same code another hash for another person', () => {
    expect(codeHash('u1', '123456')).toMatch(/^[0-9a-f]{64}$/)
    expect(codeHash('u1', '123456')).not.toBe(codeHash('u2', '123456'))
  })
  it.each([
    [{ 'x-forwarded-for': ' 1.1.1.1 , 2.2.2.2', 'x-real-ip': '3.3.3.3' }, '1.1.1.1'],
    [{ 'x-forwarded-for': ' ', 'x-real-ip': '3.3.3.3' }, '3.3.3.3'],
    [{ 'x-real-ip': '3.3.3.3' }, '3.3.3.3'],
    [{}, 'unknown'],
  ] as [Record<string, string>, string][])('%j comes from %s', (headers, ip) =>
    // the plain header store: a real request trims and may drop these headers
    expect(clientIp({ headers: { get: (k: string) => headers[k] ?? null } } as unknown as NextRequest)).toBe(ip),
  )
})

describe('texts', () => {
  const d = { name: 'Ann', company: 'Nile', reason: 'no papers', code: '123456', link: `${LIVE}/reset?a=1&b=2` }
  it('writes the parts in order, each on its own line', () => {
    expect(buildMail('reset', 'en', d).text.split('\n\n')).toEqual([
      'Hello Ann,',
      'Press the button to choose a new password. The link works once, for one hour.',
      '123456',
      d.link,
      'If you did not ask for this, ignore this e-mail.',
    ])
    expect(buildMail('rejected', 'en', d).text).toBe(
      'Hello Ann,\n\nWe could not accept the registration of Nile: no papers\n\n123456',
    )
    expect(buildMail('info', 'en', {}).text).toBe(
      'Hello,\n\nWe need a little more information about  before we can continue: ',
    )
  })
  it.each([
    ['en', 'ltr', 'en'],
    ['ar', 'rtl', 'ar'],
    ['xx', 'ltr', 'en'],
    [null, 'ltr', 'en'],
  ])('language %s reads %s', (language, dir, lang) =>
    expect(buildMail('open', language, d).html).toContain(`<div dir="${dir}" lang="${lang}"`),
  )
  it('looks the same as agreed', () => {
    expect(buildMail('reset', 'en', d).html).toMatchSnapshot()
    expect(buildMail('code', 'en', { code: '1' }).html).toMatchSnapshot()
    expect(buildMail('rejected', 'en', d).html).not.toContain('<a ')
    expect(buildMail('open', 'en', {}).html).not.toContain('<a ')
    expect(buildMail('open', 'en', d).html).not.toContain('ignore this e-mail')
    expect(buildMail('lm', 'en', { company: `<b>"A" & 'B'</b>` }).html).toContain(
      '&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;',
    )
  })
  it('tells the owner whether to decide', () => {
    const own = (held: boolean) => ownerMail({ name: 'Ann', email: 'a@b.co', company: 'Nile', held, link: LIVE })
    expect(own(true).text.split('\n\n')).toEqual([
      'Ann (a@b.co) registered Nile.',
      'It looks like an organization MyLogistics already knows, so it is on hold until you decide.',
      LIVE,
    ])
    expect(own(false).text).toContain('Assign them as Logistics Manager or Logistics Director.')
    expect(own(false).html).toMatchSnapshot()
    expect(own(false).subject).toBe('New MyLogistics registration')
  })
})

describe('sending', () => {
  const admin = {} as Parameters<typeof sendMail>[0]
  const m = { subject: 's', html: 'h', text: 't' }
  const box = {
    smtp_host: 'h',
    smtp_port: 465,
    smtp_ssl: true,
    username: 'u',
    password: 'p',
    email: 'portal@example.com',
  }
  const smtp = (over: Record<string, string> = {}) => {
    const all: Record<string, string> = {
      SMTP_HOST: 'mail.example.com',
      SMTP_USER: 'me@example.com',
      SMTP_PASS: 'p',
      ...over,
    }
    for (const [k, v] of Object.entries(all)) vi.stubEnv(k, v)
  }
  beforeEach(() => {
    for (const k of [
      'SMTP_HOST',
      'SMTP_USER',
      'SMTP_PASS',
      'SMTP_PORT',
      'MAIL_FROM',
      'MAIL_FALLBACK',
      'RESEND_API_KEY',
    ])
      vi.stubEnv(k, '')
    for (const f of Object.values(mail)) f.mockReset()
    mail.transport.mockReturnValue({ sendMail: mail.send })
    mail.smtp.mockResolvedValue({ sendMail: mail.send })
    mail.hasLogin.mockReturnValue(true)
    mail.box.mockResolvedValue(box)
  })
  afterEach(() => void vi.unstubAllEnvs())

  it('is ready with a full SMTP account or the portal mailbox', () => {
    expect(mailReady()).toBe(false)
    for (const k of ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS']) {
      smtp({ [k]: '' })
      expect(mailReady()).toBe(false)
    }
    smtp()
    expect(mailReady()).toBe(true)
    smtp({ SMTP_HOST: '', MAIL_FALLBACK: 'mailbox' })
    expect(mailReady()).toBe(true)
    smtp({ SMTP_HOST: '', MAIL_FALLBACK: 'x' })
    expect(mailReady()).toBe(false)
  })
  it.each([
    ['', 465, true],
    ['465', 465, true],
    ['587', 587, false],
  ])('SMTP port %j always sends encrypted', async (SMTP_PORT, port, secure) => {
    smtp({ SMTP_PORT })
    expect(await sendMail(admin, 'a@b.co', m)).toBe(true)
    expect(mail.transport).toHaveBeenCalledWith({
      host: 'mail.example.com',
      port,
      secure,
      requireTLS: !secure,
      auth: { user: 'me@example.com', pass: 'p' },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 40_000,
    })
    expect(mail.send).toHaveBeenCalledWith({ from: 'me@example.com', to: 'a@b.co', ...m })
    expect(mail.box).not.toHaveBeenCalled()
  })
  it('uses the sender address that is set', async () => {
    smtp({ MAIL_FROM: 'ByKonsol <no-reply@example.com>' })
    await sendMail(admin, 'a@b.co', m)
    expect(mail.send.mock.calls[0][0].from).toBe('ByKonsol <no-reply@example.com>')
  })
  it('sends from our own addresses through Resend when it is set up', async () => {
    smtp({ RESEND_API_KEY: 'key', SMTP_HOST: '' })
    expect(mailReady()).toBe(true)
    expect(await sendMail(admin, 'a@b.co', m)).toBe(true)
    expect(await sendMail(admin, 'a@b.co', m, { from: 'update' })).toBe(true)
    expect(mail.transport.mock.lastCall?.[0]).toMatchObject({
      host: 'smtp.resend.com',
      port: 465,
      secure: true,
      auth: { user: 'resend', pass: 'key' },
    })
    expect(mail.send.mock.calls.map(c => c[0].from)).toEqual([
      'MyLogistics <app@bykonsol.app>',
      'MyLogistics <update@bykonsol.app>',
    ])
    expect(mail.box).not.toHaveBeenCalled()
  })
  it('goes the older way when Resend refuses', async () => {
    const said = vi.spyOn(console, 'error').mockImplementation(() => {})
    smtp({ RESEND_API_KEY: 'key', SMTP_HOST: '', MAIL_FALLBACK: 'mailbox' })
    mail.send.mockRejectedValueOnce({ code: 'EENVELOPE' })
    expect(await sendMail(admin, 'a@b.co', m)).toBe(true)
    expect(mail.send.mock.lastCall?.[0].from).toEqual({ name: 'MyLogistics', address: 'portal@example.com' })
    expect(said).toHaveBeenCalledWith('Resend did not take a mail:', 'EENVELOPE')
    said.mockRestore()
  })
  it('uses the portal mailbox only when allowed, or for the owner', async () => {
    expect(await sendMail(admin, 'a@b.co', m)).toBe(false)
    expect(mail.send).not.toHaveBeenCalled()
    expect(await sendMail(admin, 'owner@example.com', m, { toOwner: true })).toBe(true)
    vi.stubEnv('MAIL_FALLBACK', 'mailbox')
    expect(await sendMail(admin, 'a@b.co', m)).toBe(true)
    expect(mail.smtp).toHaveBeenLastCalledWith({
      host: 'h',
      port: 465,
      secure: true,
      user: 'u',
      password: 'p',
      accessToken: 'token',
    })
    expect(mail.send).toHaveBeenLastCalledWith({
      from: { name: 'MyLogistics', address: 'portal@example.com' },
      to: 'a@b.co',
      ...m,
    })
  })
  it.each([
    [null, true],
    [true, true],
    [false, false],
  ])('a mailbox with smtp_ssl %s is secure: %s', async (smtp_ssl, secure) => {
    mail.box.mockResolvedValue({ ...box, smtp_ssl })
    await sendMail(admin, 'owner@example.com', m, { toOwner: true })
    expect(mail.smtp.mock.calls[0][0].secure).toBe(secure)
  })
  it('sends nothing without a mailbox that can sign in', async () => {
    mail.hasLogin.mockReturnValue(false)
    expect(await sendMail(admin, 'a@b.co', m, { toOwner: true })).toBe(false)
    mail.hasLogin.mockReturnValue(true)
    mail.box.mockResolvedValue(null)
    expect(await sendMail(admin, 'a@b.co', m, { toOwner: true })).toBe(false)
    expect(mail.send).not.toHaveBeenCalled()
  })
  it.each([
    [{ code: 'EAUTH', message: 'a@b.co refused' }, 'EAUTH'],
    [new Error('a@b.co refused'), 'error'],
    [null, 'error'],
  ])('a failure is logged without the address', async (problem, word) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    smtp()
    mail.send.mockRejectedValue(problem)
    expect(await sendMail(admin, 'a@b.co', m)).toBe(false)
    expect(log.mock.calls).toEqual([['account mail not sent:', word]])
    log.mockRestore()
  })
})
