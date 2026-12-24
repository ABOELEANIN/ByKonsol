// Reading a mailbox over IMAP: what is new, folder by folder, so that a run that is cut short goes on where it stopped.
import { EventEmitter } from 'node:events'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  friendlyError,
  imapClient,
  smtpTransport,
  syncImap,
  testImap,
  testSmtp,
  type ImapJob,
  type OutMessage,
} from '@/features/messaging/lib/imap'

const MAIL = (n: number, more = '') =>
  Buffer.from(
    [
      ...[
        `Message-ID: <m${n}@example.com>`,
        'From: Mona <Mona@Example.com>',
        'To: Team <Team@example.com>',
        'Cc: c@example.com',
      ],
      ...[
        `Subject: Load ${n}`,
        'References: <a@x> <b@x>',
        'Date: Thu, 24 Dec 2026 08:00:00 +0000',
        'MIME-Version: 1.0',
      ],
      ...['Content-Type: multipart/mixed; boundary=B', '', '--B', 'Content-Type: text/plain', '', 'Hello', '--B'],
      ...[
        'Content-Type: text/csv; name=list.csv',
        'Content-Disposition: attachment; filename=list.csv',
        '',
        'a,b',
        '--B--',
        more,
      ],
    ].join('\r\n'),
  )
const server = vi.hoisted(() => ({
  ...{ folders: {} as Record<string, { uidValidity: number; uidNext: number; mail: Record<number, object> }> },
  asked: [] as object[],
  ...{ list: [] as object[], did: [] as string[], refuse: null as object | null, smtp: null as object | null },
}))
vi.mock('@/features/messaging/lib/mailHost', () => ({
  mailHost: async (_: string, host: string, port: number) => ({ host, port }),
}))
vi.mock('nodemailer', () => ({
  default: {
    createTransport: (o: object) => {
      server.asked.push(o)
      return { verify: async () => (server.smtp ? Promise.reject(server.smtp) : true) }
    },
  },
}))
vi.mock('imapflow', () => ({
  ImapFlow: class extends EventEmitter {
    constructor(o: object) {
      super()
      server.asked.push(o)
    }
    mailbox: (typeof server.folders)[string] | null = null
    connect = async () => {
      if (server.refuse) throw server.refuse
    }
    list = async () => server.list
    close = () => void server.did.push('close')
    logout = async () => void server.did.push('logout')
    getMailboxLock = async (name: string) => {
      this.mailbox = server.folders[name] ?? null
      server.did.push(`open ${name}`)
      this.emit('error', new Error('reset')) // nobody else listens: this must not stop the server
      return { release: () => server.did.push(`leave ${name}`) }
    }
    // as real servers do: "8:*" answers the last message also when it is older
    search = async (what: { uid?: string }) => {
      const all = Object.keys(this.mailbox?.mail ?? {}).map(Number)
      const from = Number(what.uid?.split(':')[0] ?? 0)
      const hits = all.filter(u => u >= from)
      return hits.length ? hits.reverse() : what.uid ? all.slice(-1) : []
    }
    fetchOne = async (uid: string, what: { source?: boolean }) => {
      const m = this.mailbox?.mail[Number(uid)] as { gone?: boolean; source?: Buffer } | undefined
      if (!m || m.gone) return false
      return what.source ? { source: m.source } : { uid: Number(uid), size: 100, flags: new Set(['\\Seen']), ...m }
    }
  },
}))

const JOB = {
  ...{
    kind: 'shared',
    id: 'b1',
    organization_id: 'o1',
    email: 'team@example.com',
    host: 'mail.example.com',
    port: 993,
  },
  ...{ secure: true, user: 'team', password: '', cursor: {} },
} as ImapJob
const read = async (cursor: ImapJob['cursor'] = {}, deadline = Date.now() + 60_000) => {
  const saved: OutMessage[][] = []
  const next = await syncImap({ ...JOB, cursor }, deadline, async batch => void saved.push(batch))
  return { saved, next }
}
beforeEach(() => {
  const many = Object.fromEntries(Array.from({ length: 25 }, (_, i) => [i + 1, { source: MAIL(i + 1) }]))
  server.folders = {
    INBOX: { uidValidity: 7, uidNext: 26, mail: many },
    Sent: { uidValidity: 9, uidNext: 5, mail: {} },
  }
  server.list = [{ path: 'INBOX' }, { path: 'Sent', specialUse: '\\Sent' }]
  server.did = []
  server.asked = []
  server.refuse = server.smtp = null
})

it('reads the inbox and the sent folder in parts, oldest first', async () => {
  const { saved, next } = await read()
  expect(saved.map(b => b.length)).toEqual([20, 5])
  expect(saved[0]?.[0]).toMatchObject({
    ...{ key: '<m1@example.com>', from: 'mona@example.com', from_name: 'Mona', to: ['team@example.com'], seen: true },
    ...{ cc: ['c@example.com'], subject: 'Load 1', references: ['<a@x>', '<b@x>'], date: '2026-12-24T08:00:00.000Z' },
    ...{ folder: 'INBOX', attachments: [{ name: 'list.csv', mime: 'text/csv' }] },
  })
  expect(next.folders).toEqual({ INBOX: { uidValidity: '7', lastUid: 25 }, Sent: { uidValidity: '9', lastUid: 4 } })
  expect(server.did).toEqual(['open INBOX', 'leave INBOX', 'open Sent', 'leave Sent', 'logout'])
})

it('reads only what is new, and all of a folder that was made again', async () => {
  const known = { folders: { INBOX: { uidValidity: '7', lastUid: 25 }, Sent: { uidValidity: '9', lastUid: 4 } } }
  expect((await read(known)).saved).toEqual([])
  expect((await read({ folders: { INBOX: { uidValidity: '7', lastUid: 23 } } })).saved[0]).toHaveLength(2)
  expect((await read({ folders: { INBOX: { uidValidity: '6', lastUid: 25 } } })).saved.flat()).toHaveLength(25)
})

it('a message that is gone, too large, or has no readable date does not hold the others back', async () => {
  const envelope = {
    subject: 'Big',
    from: [{ name: 'Ali', address: 'Ali@x.com' }],
    to: [{ address: 'T@x.com' }],
    date: 'soon',
  }
  server.folders.INBOX = {
    ...{ uidValidity: 7, uidNext: 4 },
    mail: { 1: { gone: true }, 2: { size: 16 * 1024 * 1024, envelope }, 3: { source: MAIL(3) } },
  }
  const { saved, next } = await read()
  expect(saved.flat().map(m => m.subject)).toEqual(['Big', 'Load 3'])
  expect(saved[0]?.[0]).toMatchObject({
    ...{ key: 'imap:INBOX:7:2', from: 'ali@x.com', to: ['t@x.com'], cc: [], html: null, date: null, attachments: [] },
    text: expect.stringContaining('too large to show here'),
  })
  expect(next.folders?.INBOX?.lastUid).toBe(3)
})

it('stops at the time limit, and leaves the folder and the server also when saving fails', async () => {
  expect((await read({}, 0)).saved).toEqual([])
  server.did = []
  await expect(syncImap(JOB, Date.now() + 9999, async () => Promise.reject(new Error('Down')))).rejects.toThrow('Down')
  expect(server.did).toEqual(['open INBOX', 'leave INBOX', 'logout'])
})

it('tests the servers of a mailbox and says in words what is wrong', async () => {
  const at = { host: 'mail.example.com', port: 993, secure: true, user: 'team', password: '' }
  expect(await testImap(at)).toEqual({ ok: true, folders: 2 })
  expect(await testSmtp(at)).toEqual({ ok: true })
  server.refuse = { code: 'ENOTFOUND' }
  expect(await testImap(at)).toEqual({ ok: false, error: 'IMAP: the server name was not found. Check the host.' })
  expect(server.did).toContain('close')
  server.smtp = { code: 'ECONNREFUSED' }
  expect(await testSmtp(at)).toEqual({ ok: false, error: 'SMTP: the server refused the connection. Check the port.' })
})

it('a message with a page, a nameless file and pictures of the text; one that cannot be read; one without a head', async () => {
  const html = [
    ...['Subject: Page', 'To: a@x.com', 'To: b@x.com', 'References: <only@x>', 'MIME-Version: 1.0'],
    ...['Content-Type: multipart/related; boundary=B', '', '--B', 'Content-Type: text/html', '', '<p>Hi</p>', '--B'],
    ...['Content-Type: image/png', 'Content-ID: <p1>', 'Content-Disposition: inline', '', 'png', '--B'],
    ...['Content-Type: application/pdf', 'Content-Disposition: attachment', '', 'pdf', '--B--', ''],
  ].join('\r\n')
  const envelope = {
    to: [{}],
    cc: [{ address: 'C@x.com' }, {}],
    messageId: '<e@x>',
    inReplyTo: '<q@x>',
    date: new Date(0),
  }
  server.folders.INBOX = {
    ...{ uidValidity: 7, uidNext: 5 },
    mail: {
      1: { source: Buffer.from(html) },
      2: { envelope },
      3: { flags: undefined },
      4: { source: Buffer.from('') },
    },
  }
  const all = (await read()).saved.flat()
  expect(all).toHaveLength(4)
  expect(all[0]).toMatchObject({ html: expect.stringContaining('Hi'), references: ['<only@x>'], from: null })
  expect(all[0].attachments.some(a => a.name === 'attachment' && a.mime === 'application/pdf')).toBe(true)
  expect(all[1]).toMatchObject({
    ...{ key: '<e@x>', in_reply_to: '<q@x>', to: [''], cc: ['c@x.com', ''], subject: null },
    text: expect.stringContaining('cannot be shown here'),
  })
  expect(all[2]).toMatchObject({ seen: false, message_id: null })
})

it('goes on with the next folder when one cannot be opened, and starts an empty one at its end', async () => {
  delete server.folders.INBOX
  server.folders.Sent.uidNext = 0
  expect((await read()).next.folders).toEqual({ Sent: { uidValidity: '9', lastUid: 0 } })
})

it.each([
  [{ authenticationFailed: true }, /IMAP/],
  [{ message: 'connect ETIMEDOUT' }, /no answer from the server/],
  [{ response: 'wrong version number' }, /secure connection failed/],
  [{ responseText: 'odd' }, /^IMAP: odd$/],
  ['plain words', /^IMAP: plain words$/],
  [null, /^IMAP: connection failed$/],
])('says in words what %j means', (e, words) => expect(friendlyError(e)).toMatch(words))

it('signs in with a password or with the pass of Google', async () => {
  const at = { host: 'mail.example.com', port: 0, user: 'team', secure: true }
  await imapClient(at)
  await imapClient({ ...at, accessToken: 'pass' })
  await smtpTransport({ ...at, accessToken: 'pass' })
  await smtpTransport({ ...at, secure: false })
  expect(server.asked).toMatchObject([
    { port: 993, secure: true, auth: { user: 'team', pass: '' } },
    { port: 993, auth: { user: 'team', accessToken: 'pass' } },
    { port: 465, auth: { type: 'OAuth2', user: 'team', accessToken: 'pass' } },
    { port: 465, secure: false, auth: { user: 'team', pass: '' } },
  ])
})
