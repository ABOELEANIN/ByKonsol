import { beforeEach, describe, expect, it, vi } from 'vitest'
import { answer, fakeDb, sent, type Call } from './support/fakeDb'

// Folders on the mail server, and sending an e-mail (src/app/api/email).
const now = vi.hoisted(() => ({ admin: {}, own: {}, imap: null as object | null, smtp: vi.fn() }))
vi.mock('@/infra/supabase/server', () => ({ createClient: async () => now.own }))
vi.mock('@/infra/supabase/admin', () => ({ createAdminClient: () => now.admin }))
vi.mock('@/features/messaging/lib/imap', async original => ({
  ...(await original<object>()),
  imapClient: async () => {
    if (!now.imap) throw new Error('connect ECONNREFUSED')
    return now.imap
  },
  smtpTransport: async () => ({ sendMail: now.smtp }),
}))
const { POST: FOLDERS } = await import('@/app/api/email/folders/route')
const { POST: SEND } = await import('@/app/api/email/send/route')

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const ME = { id: uuid(1) }
const BOX = uuid(2)
const FOLDER = uuid(3)
const THREAD = uuid(4)
const OTHER = uuid(6)
const LOGIN = {
  imap_host: 'mail.example.com',
  imap_port: 993,
  username: 'u',
  password: 'p',
  smtp_host: 'mail.example.com',
}

/** A mail server with these folders and messages (Message-ID -> number); it writes down what is asked. */
function mailServer(folders: string[], messages: Record<string, number> = {}, left = 0) {
  const did: string[] = []
  const c = {
    did,
    mailbox: { exists: left },
    connect: async () => {},
    logout: async () => {},
    close: () => {},
    list: async () =>
      folders.map(path => ({ path, name: path, specialUse: { Sent: '\\Sent', 'All Mail': '\\All' }[path] })),
    mailboxCreate: async (path: string) => (did.push(`create ${path}`), { path: `INBOX/${path}` }),
    mailboxRename: async (from: string, to: string) => (did.push(`rename ${from} to ${to}`), { newPath: to }),
    mailboxDelete: async (path: string) => did.push(`delete ${path}`),
    getMailboxLock: async (path: string) => (did.push(`open ${path}`), { release: () => {} }),
    search: async (q: { header: { 'message-id': string } }) => [messages[q.header['message-id']]].filter(Boolean),
    messageMove: async (uids: number[], to: string) => did.push(`move ${uids} to ${to}`),
    messageCopy: async (uids: number[], to: string) => did.push(`copy ${uids} to ${to}`),
    messageDelete: async (uids: number[]) => did.push(`unlabel ${uids}`),
    append: async (path: string, raw: Buffer) =>
      did.push(`append ${path} ${/^Bcc: .*/.exec(String(raw)) ?? ''}`.trim()),
  }
  now.imap = c
  return c
}

function world(own: object, admin: object = {}, user: { id: string } | null = ME) {
  const o = fakeDb({ ...own }, user)
  const a = fakeDb({ 'rpc.fn_email_smtp_creds': LOGIN, ...admin })
  now.own = o.db
  now.admin = a.db
  return { own: o, admin: a }
}
beforeEach(() => {
  now.imap = null
  now.smtp.mockReset().mockResolvedValue({})
})

const folder = (more: object = {}) => ({
  id: FOLDER,
  name: 'Customs',
  mailbox_id: BOX,
  user_mailbox_id: null,
  imap_path: 'Customs',
  ...more,
})
const run = async (body: object) => answer(await FOLDERS(sent(body) as never))

describe('a new folder', () => {
  const made = { 'email_folders.insert': folder({ imap_path: null }) }
  it('is made here and on the mail server', async () => {
    const db = world(made)
    const server = mailServer(['INBOX'])
    expect(await run({ action: 'create', kind: 'shared', mailbox_id: BOX, name: 'Customs' })).toEqual({
      status: 200,
      ok: true,
      id: FOLDER,
    })
    expect(server.did).toEqual(['create Customs'])
    expect(db.admin.last('email_folders', 'update')).toEqual({ imap_path: 'INBOX/Customs', imap_error: null })
  })
  it('uses the folder the server has already, in capital or small letters', async () => {
    const db = world(made)
    const server = mailServer(['INBOX', 'customs'])
    await run({ action: 'create', kind: 'personal', mailbox_id: BOX, name: 'Customs' })
    expect(server.did).toEqual([])
    expect(db.own.last('email_folders', 'insert')).toEqual({ user_mailbox_id: BOX, name: 'Customs' })
    expect(db.admin.last('email_folders', 'update')).toMatchObject({ imap_path: 'customs' })
  })
  it('stays here when the mail server cannot be reached, and says so', async () => {
    const db = world(made)
    const res = await run({ action: 'create', kind: 'shared', mailbox_id: BOX, name: 'Customs' })
    expect(res).toMatchObject({ status: 200, ok: true, warning: expect.stringMatching(/not on the mail server/) })
    expect(db.admin.last('email_folders', 'update')).toMatchObject({ imap_error: expect.any(String) })
  })
  it.each([
    ['', /Give the folder a name/],
    ['Inbox', /reserved/],
    ['[Gmail]/All', /reserved/],
  ])('refuses the name %j', async (name, error) => {
    const db = world(made)
    expect(await run({ action: 'create', kind: 'shared', mailbox_id: BOX, name })).toEqual({
      status: 400,
      ok: false,
      error: expect.stringMatching(error),
    })
    expect(db.own.writes()).toEqual([])
  })
  it('says that the name is there already', async () => {
    world({ 'email_folders.insert': { error: { message: 'duplicate key', code: '23505' } } })
    expect((await run({ action: 'create', kind: 'shared', mailbox_id: BOX, name: 'Customs' })).error).toMatch(
      /already a folder called "Customs"/,
    )
  })
})

describe('a folder renamed', () => {
  it('has the new name on the server too', async () => {
    const db = world({ email_folders: folder() })
    const server = mailServer([])
    expect(await run({ action: 'rename', id: FOLDER, name: 'Duties' })).toEqual({ status: 200, ok: true })
    expect(server.did).toEqual(['rename Customs to Duties'])
    expect(db.admin.last('email_folders', 'update')).toEqual({ imap_path: 'Duties', imap_error: null })
  })
  it('is made on the server when it was not there', async () => {
    world({ email_folders: folder({ imap_path: null }) })
    const server = mailServer([])
    await run({ action: 'rename', id: FOLDER, name: 'Duties' })
    expect(server.did).toEqual(['create Duties'])
  })
  it('the same name changes nothing; an unknown folder is refused', async () => {
    const db = world({ email_folders: folder() })
    expect(await run({ action: 'rename', id: FOLDER, name: 'Customs' })).toEqual({ status: 200, ok: true })
    expect(db.own.writes()).toEqual([])
    world({})
    expect((await run({ action: 'rename', id: FOLDER, name: 'X' })).status).toBe(404)
  })
  it('keeps the new name here when the server fails', async () => {
    world({ email_folders: folder() })
    expect((await run({ action: 'rename', id: FOLDER, name: 'Duties' })).warning).toMatch(
      /^Renamed in MyLogistics, but/,
    )
  })
})

const messages = [
  { message_id_header: '<a>', is_sent: false },
  { message_id_header: '<b>', is_sent: true },
]

describe('a folder deleted', () => {
  it('puts its e-mails back in the Inbox first', async () => {
    const db = world({ email_folders: folder(), email_threads: [{ id: THREAD }], email_messages: messages })
    const server = mailServer(['INBOX', 'Customs'], { '<a>': 11, '<b>': 12 })
    expect(await run({ action: 'delete', id: FOLDER })).toEqual({ status: 200, ok: true })
    expect(server.did).toEqual(['open Customs', 'move 11 to INBOX', 'open Customs', 'delete Customs'])
    expect(db.own.writes()).toEqual(['email_folders.delete'])
  })
  it('keeps the folder of the server when it holds other e-mails', async () => {
    world({ email_folders: folder(), email_threads: [] })
    const server = mailServer(['Customs'], {}, 3)
    const res = await run({ action: 'delete', id: FOLDER })
    expect(res).toMatchObject({ status: 200, ok: true, warning: expect.stringMatching(/still holds 3 other/) })
    expect(server.did).not.toContain('delete Customs')
  })
  it('stays when its e-mails cannot be listed, else they would not go back to the Inbox', async () => {
    const db = world({ email_folders: folder(), email_threads: { error: { message: 'lost' } } })
    const server = mailServer(['INBOX', 'Customs'])
    expect(await run({ action: 'delete', id: FOLDER })).toEqual({ status: 400, ok: false, error: 'lost' })
    expect([...server.did, ...db.own.writes()]).toEqual([])
    const half = { email_threads: [{ id: THREAD }], email_messages: { error: { message: 'lost' } } }
    world({ email_folders: folder(), ...half })
    expect((await run({ action: 'delete', id: FOLDER })).warning).toMatch(/lost/)
    expect(server.did).not.toContain('delete Customs')
  })
  it('a refusal of the database is told', async () => {
    world({ email_folders: folder({ imap_path: null }), 'email_folders.delete': { error: { message: 'no right' } } })
    expect(await run({ action: 'delete', id: FOLDER })).toEqual({ status: 400, ok: false, error: 'no right' })
  })
})

describe('a conversation moved to another folder', () => {
  const place = (folder_id: string | null, target: object | null = folder()) => ({
    email_threads: { id: THREAD, folder_id, mailbox_id: BOX, user_mailbox_id: null },
    email_folders: target,
    email_messages: messages,
  })
  const ids = { '<a>': 11, '<b>': 12 }
  it('moves the received e-mails; the sent ones stay in Sent', async () => {
    const db = world(place(null))
    const server = mailServer(['INBOX', 'Customs'], ids)
    expect(await run({ action: 'move', thread_id: THREAD, folder_id: FOLDER })).toEqual({ status: 200, ok: true })
    expect(server.did).toEqual(['open INBOX', 'move 11 to Customs'])
    expect(db.own.writes()).toEqual(['email_threads.update'])
  })
  it('in Gmail the whole conversation gets the label, and nothing is deleted', async () => {
    world(place(null), { 'rpc.fn_email_smtp_creds': { ...LOGIN, imap_host: 'imap.gmail.com' } })
    const server = mailServer(['INBOX', 'Customs', 'All Mail'], ids)
    await run({ action: 'move', thread_id: THREAD, folder_id: FOLDER })
    expect(server.did).toEqual(['open INBOX', 'move 11 to Customs', 'open All Mail', 'copy 11,12 to Customs'])
  })
  it('back to the Inbox in Gmail: the sent ones only lose the label', async () => {
    world(place(FOLDER), { 'rpc.fn_email_smtp_creds': { ...LOGIN, imap_host: 'imap.gmail.com' } })
    const server = mailServer(['INBOX', 'Customs'], ids)
    await run({ action: 'move', thread_id: THREAD, folder_id: null })
    expect(server.did).toEqual(['open Customs', 'move 11 to INBOX', 'open Customs', 'unlabel 12'])
  })
  it.each([
    ['an unknown e-mail', { email_threads: null }, 404, /Email not found/],
    ['an unknown folder', place(null, null), 404, /Folder not found/],
    [
      'another mailbox',
      { ...place(null), 'email_threads.update': { error: { message: 'different mailbox' } } },
      400,
      /within their own mailbox/,
    ],
  ])('refuses %s', async (_, own, status, error) => {
    world(own)
    expect(await run({ action: 'move', thread_id: THREAD, folder_id: FOLDER })).toEqual({
      status,
      ok: false,
      error: expect.stringMatching(error),
    })
  })
  it('the same folder: nothing to do; a mailbox without a sign-in is told', async () => {
    const db = world(place(FOLDER))
    expect(await run({ action: 'move', thread_id: THREAD, folder_id: FOLDER })).toEqual({ status: 200, ok: true })
    expect(db.own.writes()).toEqual([])
    world(place(null), { 'rpc.fn_email_smtp_creds': null })
    expect((await run({ action: 'move', thread_id: THREAD, folder_id: FOLDER })).warning).toMatch(
      /^Moved in MyLogistics, but/,
    )
  })
})

it('an unknown action is refused', async () => {
  world({})
  expect(await run({ action: 'burn' })).toEqual({ status: 400, ok: false, error: 'Unknown action' })
  expect(await run({})).toEqual({ status: 400, ok: false, error: 'Bad request' })
})

describe('sending an e-mail', () => {
  const COMPANY = uuid(8)
  const cred = { ...LOGIN, organization_id: COMPANY, email: 'Sales@Nile.example', display_name: 'Nile Sales' }
  const mine = { 'rpc.fn_email_my_mailboxes': [{ mailbox_id: BOX, kind: 'shared', is_active: true }] }
  const mail = (more: object = {}) => ({
    ...{
      kind: 'shared',
      mailbox_id: BOX,
      mode: 'new',
      to: ['Buyer@Delta.example', 'buyer@delta.example'],
      cc: [],
      bcc: [],
    },
    ...{ subject: 'Offer', html: '<p>Hello&nbsp;you</p><li>one</li>', ...more },
  })
  const send = async (body: object, own: object = {}, admin: object = {}) => {
    const db = world(
      { ...mine, ...own },
      {
        'rpc.fn_email_smtp_creds': cred,
        'rpc.fn_email_record_sent': { company: 'C', thread: 'T', message: 'M' },
        ...admin,
      },
    )
    return { db, res: await answer(await SEND(sent(body) as never)) }
  }

  it('goes out once per address and is filed in Sent', async () => {
    const server = mailServer(['INBOX', 'Sent'])
    const { db, res } = await send(mail({ bcc: ['boss@nile.example'] }))
    expect(res).toEqual({ status: 200, ok: true, thread_id: 'T', message_id: 'M', filed_in_sent: true })
    const out = now.smtp.mock.calls[0][0]
    expect(out.envelope).toEqual({ from: 'Sales@Nile.example', to: ['buyer@delta.example', 'boss@nile.example'] })
    expect(String(out.raw)).not.toMatch(/boss@nile/)
    expect(server.did).toEqual(['append Sent Bcc: boss@nile.example'])
    const kept = db.admin.last('rpc.fn_email_record_sent', 'call') as { p_msg: object }
    expect(kept.p_msg).toMatchObject({ from: 'sales@nile.example', text: 'Hello you\n• one', has_attachments: false })
  })

  it('an answer belongs to the conversation; the server that cannot file it does not stop it', async () => {
    const own = {
      email_threads: { id: THREAD, mailbox_id: BOX },
      email_messages: { message_id_header: '<last>', references_ids: ['<first>'] },
    }
    const { db, res } = await send(mail({ mode: 'reply', thread_id: THREAD }), own)
    expect(res).toMatchObject({ ok: true, filed_in_sent: false })
    expect(db.admin.last('rpc.fn_email_record_sent', 'call')).toMatchObject({
      p_thread: THREAD,
      p_msg: { in_reply_to: '<last>', references: ['<first>', '<last>'] },
    })
  })

  it('takes attachments along and puts them beside the conversation', async () => {
    mailServer(['Sent'])
    const path = `${COMPANY}/outbox/${ME.id}/list.pdf`
    const own = { email_messages: { attachments: [{ storage_path: 'old/x.txt', name: 'old one?.txt' }] } }
    const { db, res } = await send(
      mail({
        attachments: [{ path, name: 'list.pdf', mime: 'application/pdf' }],
        forward_files: [
          { message_id: uuid(6), index: 0 },
          { message_id: uuid(6), index: 5 },
        ],
      }),
      own,
      { 'storage.download': (c: Call) => new Blob([String(c.value)], { type: 'text/plain' }) },
    )
    expect(res.ok).toBe(true)
    expect(db.admin.last('storage', 'remove')).toEqual([[path]])
    expect(db.admin.last('email_messages', 'update')).toEqual({
      attachments: [
        expect.objectContaining({ name: 'list.pdf', storage_path: 'C/T/M/0-list.pdf' }),
        expect.objectContaining({ name: 'old one?.txt', storage_path: 'C/T/M/1-old one_.txt' }),
      ],
    })
  })

  it.each([
    ['no mailbox', mail({ mailbox_id: '' }), {}, {}, 400, /Choose a mailbox/],
    ['nobody to send to', mail({ to: [] }), {}, {}, 400, /at least one/],
    ['a wrong address', mail({ cc: ['nobody'] }), {}, {}, 400, /Check these addresses: nobody/],
    ['too many people', mail({ to: Array.from({ length: 51 }, (_, i) => `p${i}@a.example`) }), {}, {}, 400, /Up to 50/],
    ['a mailbox of others', mail(), { 'rpc.fn_email_my_mailboxes': [] }, {}, 403, /cannot send from/],
    [
      'a list of mailboxes that is not read',
      mail(),
      { 'rpc.fn_email_my_mailboxes': { error: { message: 'no' } } },
      {},
      503,
      /try again/,
    ],
    [
      'a conversation of another mailbox',
      mail({ thread_id: THREAD }),
      { email_threads: { id: THREAD, mailbox_id: uuid(77) } },
      {},
      403,
      /not in that mailbox/,
    ],
    [
      'a mailbox without a sign-in',
      mail(),
      {},
      { 'rpc.fn_email_smtp_creds': { ...cred, password: null } },
      400,
      /no saved sign-in/,
    ],
    [
      'a file of somebody else',
      mail({ attachments: [{ path: `${COMPANY}/outbox/${uuid(9)}/x`, name: 'x' }] }),
      {},
      {},
      400,
      /Attachment not found/,
    ],
    [
      'a file that is gone',
      mail({ attachments: [{ path: `${COMPANY}/outbox/${ME.id}/x`, name: 'x' }] }),
      {},
      {},
      400,
      /Could not read x/,
    ],
    [
      'to forward without the files of the original',
      mail({ forward_files: [{ message_id: uuid(6), index: 0 }] }),
      { email_messages: { attachments: [{ storage_path: 'old/x.txt', name: 'old.txt' }] } },
      {},
      400,
      /Could not read old\.txt/,
    ],
    [
      'to forward when these cannot be listed',
      mail({ forward_files: [{ message_id: uuid(6), index: 0 }] }),
      { email_messages: { error: { message: 'lost' } } },
      {},
      400,
      /Could not read the file/,
    ],
  ])('refuses %s, and sends nothing', async (_, body, own, admin, status, error) => {
    const { res } = await send(body, own, admin)
    expect(res).toEqual({ status, ok: false, error: expect.stringMatching(error) })
    expect(now.smtp).not.toHaveBeenCalled()
  })

  it('says when the mail server refuses it, and when only the copy failed', async () => {
    now.smtp.mockRejectedValueOnce(new Error('Invalid login'))
    const refused = await send(mail())
    expect(refused.res.status).toBe(502)
    expect(refused.db.admin.calls.some(c => c.on === 'rpc.fn_email_record_sent')).toBe(false)
    const { res } = await send(mail(), {}, { 'rpc.fn_email_record_sent': { error: { message: 'full' } } })
    expect(res).toEqual({
      status: 200,
      ok: true,
      warning: expect.stringMatching(/^Sent, but MyLogistics could not file a copy: full/),
    })
  })
})

describe('folders in unusual cases', () => {
  it('between two folders the received e-mails move, sent ones stay in Sent; a folder that is not on the server yet is made', async () => {
    const at = (id: unknown) =>
      id === FOLDER ? folder({ imap_path: null }) : folder({ id: OTHER, name: 'Old', imap_path: 'Old' })
    const db = world({
      email_threads: { id: THREAD, folder_id: OTHER, mailbox_id: null, user_mailbox_id: BOX },
      email_folders: (c: { filters: unknown[][] }) => at(c.filters.flat().find(x => x === FOLDER || x === OTHER)),
      email_messages: messages,
    })
    const server = mailServer(['INBOX', 'Old'], { '<a>': 11, '<b>': 12 })
    expect(await run({ action: 'move', thread_id: THREAD, folder_id: FOLDER })).toEqual({ status: 200, ok: true })
    expect(server.did).toEqual(['create Customs', 'open Old', 'move 11 to INBOX/Customs'])
    expect(db.admin.last('email_folders', 'update')).toEqual({ imap_path: 'INBOX/Customs', imap_error: null })
  })
  it('refusals of the database keep their own words', async () => {
    world({ 'email_folders.insert': { error: { message: 'no right' } } })
    expect((await run({ action: 'create', kind: 'shared', mailbox_id: BOX, name: 'New' })).error).toBe('no right')
    const taken = { error: { message: 'duplicate', code: '23505' } }
    world({ email_folders: folder(), 'email_folders.update': taken })
    expect((await run({ action: 'rename', id: FOLDER, name: 'Duties' })).error).toMatch(/already a folder called/)
    world({ email_folders: folder(), 'email_folders.update': { error: { message: 'no right' } } })
    expect((await run({ action: 'rename', id: FOLDER, name: 'Duties' })).error).toBe('no right')
    world({
      email_threads: { id: THREAD, folder_id: null, mailbox_id: BOX },
      email_folders: folder(),
      'email_threads.update': { error: { message: 'no right' } },
    })
    expect((await run({ action: 'move', thread_id: THREAD, folder_id: FOLDER })).error).toBe('no right')
    world({})
    expect((await run({ action: 'delete', id: FOLDER })).status).toBe(404)
  })
  it('a conversation without ids of its e-mails moves here, and nothing on the server', async () => {
    const thread = { id: THREAD, folder_id: null, mailbox_id: BOX, user_mailbox_id: null }
    world({ email_threads: thread, email_folders: folder(), email_messages: null })
    const server = mailServer(['INBOX', 'Customs'])
    expect(await run({ action: 'move', thread_id: THREAD, folder_id: FOLDER })).toEqual({ status: 200, ok: true })
    expect(server.did).toEqual([])
    world({ email_threads: thread, email_folders: folder(), email_messages: messages })
    mailServer(['INBOX', 'Customs'])
    // the e-mail is no longer on the server
    expect(await run({ action: 'move', thread_id: THREAD, folder_id: FOLDER })).toEqual({ status: 200, ok: true })
  })
})

describe('an e-mail with little in it', () => {
  const cred = { ...LOGIN, organization_id: uuid(8), email: 'sales@nile.example' }
  const mine = [{ mailbox_id: BOX, kind: 'personal', is_active: true }]
  const thread = { id: THREAD, mailbox_id: null, user_mailbox_id: BOX }
  const mail = { kind: 'personal', mailbox_id: BOX, to: ['a@delta.example'], bcc: [], html: '<p>Hi</p>' }
  const go = async (body: object, own: object = {}, admin: object = {}) => {
    const db = world(
      { 'rpc.fn_email_my_mailboxes': mine, email_threads: thread, ...own },
      {
        'rpc.fn_email_smtp_creds': cred,
        'rpc.fn_email_record_sent': { company: 'C', thread: 'T', message: 'M' },
        ...admin,
      },
    )
    mailServer(['Sent'])
    const res = await answer(await SEND(sent({ ...mail, ...body }) as never))
    return { db, res, kept: db.admin.last('rpc.fn_email_record_sent', 'call') as { p_msg: object } }
  }
  it('has a subject all the same, and the plain address of the mailbox', async () => {
    const { res, kept } = await go({ mode: 'new', cc: ['c@delta.example'], subject: '' })
    expect(res.ok).toBe(true)
    expect(kept.p_msg).toMatchObject({ subject: '(no subject)' })
    expect(String(now.smtp.mock.calls.at(-1)?.[0].raw)).toMatch(/From: sales@nile\.example/)
  })
  it('the first answer of a conversation, one without earlier ids, and one that is forwarded', async () => {
    const reply = { mode: 'reply', thread_id: THREAD, cc: [], subject: 'Re' }
    const none = { in_reply_to: null, references: [] }
    expect((await go(reply, { email_messages: null })).kept.p_msg).toMatchObject(none)
    const last = { email_messages: { message_id_header: '<last>', references_ids: null } }
    expect((await go(reply, last)).kept.p_msg).toMatchObject({ in_reply_to: '<last>', references: ['<last>'] })
    expect((await go({ ...reply, mode: 'forward' }, last)).kept.p_msg).toMatchObject(none)
  })
  it("a mailbox list that is empty is nobody's, and files that are too large together do not go", async () => {
    expect((await go({ cc: [] }, { 'rpc.fn_email_my_mailboxes': null })).res.status).toBe(403)
    const path = `${uuid(8)}/outbox/${ME.id}/big`
    const attachments = [{ path, name: 'big', mime: '' }]
    const big = { 'storage.download': () => new Blob([new Uint8Array(21 * 1024 * 1024)]) }
    expect((await go({ cc: [], attachments }, {}, big)).res.error).toMatch(/over 20 MB/)
    const small = { 'storage.download': () => new Blob(['x']), 'storage.upload': { error: { message: 'full' } } }
    const { db, res } = await go({ cc: [], attachments }, {}, small)
    expect(res.ok).toBe(true)
    expect(db.admin.last('email_messages', 'update')).toMatchObject({
      attachments: [{ mime: 'application/octet-stream', storage_path: null }],
    })
  })
})
