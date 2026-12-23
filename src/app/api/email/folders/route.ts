import type { AnyDb } from '@/infra/supabase/types'
import { refuse } from '@/infra/http/refuse'
import { needed } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { NextRequest, NextResponse } from 'next/server'
import type { TablesInsert, TablesUpdate } from '@/infra/supabase/database.types'
import { createClient } from '@/infra/supabase/server'
import { createAdminClient } from '@/infra/supabase/admin'
import { friendlyError, imapClient } from '@/features/messaging/mailServer'
import { hasLogin, withToken } from '@/features/messaging/mailServer'
import { id, readBody, text } from '@/infra/http/input'
import {
  emailSmtpCreds,
  messageIdsOf,
  folderById,
  updateFolder,
  createFolder,
  renameFolder,
  threadsInFolder,
  deleteFolder,
  threadPlace,
  moveThread,
} from '@/features/messaging/api'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

/**
 * ByKonsol folders, mirrored onto the mail server so they show in Gmail (as labels) or Outlook/any IMAP client.
 * The ByKonsol change is made first, under the user's own access rules; the server mirror is best-effort and
 * any problem comes back as `warning` without undoing the change.
 *
 * Body: { action: 'create', kind, mailbox_id, name } | { action: 'rename', id, name } | { action: 'delete', id }
 *     | { action: 'move', thread_id, folder_id: string | null }
 */
type Folder = {
  id: string
  name: string
  mailbox_id: string | null
  user_mailbox_id: string | null
  imap_path: string | null
}
type Cred = {
  imap_host: string
  imap_port: number
  imap_ssl: boolean
  username: string
  password: string
  auth?: string
  refresh_token?: string | null
}

const isGmail = (host: string) => /(^|\.)(gmail|googlemail)\.com$/i.test(host || '')
const box = (f: { mailbox_id: string | null; user_mailbox_id: string | null }) =>
  f.user_mailbox_id
    ? { kind: 'personal' as const, id: f.user_mailbox_id }
    : { kind: 'shared' as const, id: f.mailbox_id as string }
const dup = (e: { code?: string }) => e.code === '23505'

async function withImap<T>(
  kind: string,
  id: string,
  run: (c: Awaited<ReturnType<typeof imapClient>>, gmail: boolean) => Promise<T>,
) {
  const admin = createAdminClient()
  const { data: cred } = await emailSmtpCreds(admin, { p_kind: kind, p_mailbox: id })
  const c0 = cred as Cred | null
  if (!hasLogin(c0) || !c0?.imap_host) throw new Error('This mailbox has no saved sign-in')
  const { accessToken } = await withToken(c0)
  const c = await imapClient({
    host: c0.imap_host,
    port: c0.imap_port,
    secure: c0.imap_ssl !== false,
    user: c0.username,
    password: c0.password,
    accessToken,
  })
  await c.connect()
  try {
    return await run(c, isGmail(c0.imap_host))
  } finally {
    try {
      await c.logout()
    } catch {
      try {
        c.close()
      } catch {}
    }
  }
}

/** Creates the folder on the server if needed and returns its path. */
async function ensure(c: Awaited<ReturnType<typeof imapClient>>, name: string, current: string | null) {
  const list = await c.list()
  const want = (current || name).trim()
  const hit =
    list.find(m => m.path === want || m.name === want) || list.find(m => m.path.toLowerCase() === want.toLowerCase())
  if (hit) return hit.path
  const r = await c.mailboxCreate(want)
  return r.path
}

async function special(c: Awaited<ReturnType<typeof imapClient>>, use: string) {
  const list = await c.list()
  return list.find(m => m.specialUse === use)?.path || null
}

/** UIDs in the open mailbox for the given Message-IDs. */
async function uidsFor(c: Awaited<ReturnType<typeof imapClient>>, mids: string[]) {
  const out: number[] = []
  for (const mid of mids) {
    const r = await c.search({ header: { 'message-id': mid } }, { uid: true })
    if (r && r.length) out.push(...r)
  }
  return Array.from(new Set(out))
}
async function inFolder(
  c: Awaited<ReturnType<typeof imapClient>>,
  path: string,
  mids: string[],
  run: (u: number[]) => Promise<unknown>,
) {
  if (!mids.length) return
  const lock = await c.getMailboxLock(path)
  try {
    const u = await uidsFor(c, mids)
    if (u.length) await run(u)
  } finally {
    lock.release()
  }
}

/**
 * Mirrors a move on the server. Other mail servers: received messages move between folders (sent ones stay in Sent).
 * Gmail: folders are labels, so the conversation's messages get the new label and lose the old one, and leave or
 * rejoin the Inbox; nothing is ever deleted from Gmail.
 */
async function mirrorMove(
  c: Awaited<ReturnType<typeof imapClient>>,
  gmail: boolean,
  from: string,
  to: string,
  received: string[],
  sent: string[],
) {
  if (!gmail) {
    await inFolder(c, from, received, u => c.messageMove(u, to, { uid: true }))
    return
  }
  const all = [...received, ...sent]
  if (from === 'INBOX') await inFolder(c, 'INBOX', received, u => c.messageMove(u, to, { uid: true }))
  else if (to === 'INBOX') {
    await inFolder(c, from, received, u => c.messageMove(u, 'INBOX', { uid: true }))
    await inFolder(c, from, sent, u => c.messageDelete(u, { uid: true })) // removes the label only
  } else await inFolder(c, from, all, u => c.messageMove(u, to, { uid: true }))
  if (to !== 'INBOX') {
    // Also label messages that were already archived or are in Sent.
    const allMail = await special(c, '\\All')
    if (allMail) await inFolder(c, allMail, all, u => c.messageCopy(u, to, { uid: true }))
  }
}

async function threadIds(db: AnyDb, threadId: string) {
  const rows = (needed(await messageIdsOf(db, threadId)) || []) as {
    message_id_header: string | null
    is_sent: boolean
  }[]
  return {
    received: rows.filter(r => !r.is_sent && r.message_id_header).map(r => r.message_id_header as string),
    sent: rows.filter(r => r.is_sent && r.message_id_header).map(r => r.message_id_header as string),
  }
}

/** Deletes the folder of the mail server. Its emails go back to the Inbox first, so nothing is lost. Answers what went wrong. */
async function removeOnServer(db: AnyDb, f: Folder, path: string, threads: { id: string }[]) {
  try {
    await withImap(box(f).kind, box(f).id, async (c, gmail) => {
      for (const t of threads) {
        const ids = await threadIds(db, t.id)
        await mirrorMove(c, gmail, path, 'INBOX', ids.received, gmail ? ids.sent : [])
      }
      const lock = await c.getMailboxLock(path)
      let left = 0
      try {
        left = (c.mailbox && typeof c.mailbox === 'object' ? c.mailbox.exists : 0) || 0
      } finally {
        lock.release()
      }
      if (left > 0 && !gmail) throw new Error(`The server folder still holds ${left} other email(s), so it was kept`)
      await c.mailboxDelete(path)
    })
  } catch (e) {
    return `Deleted in ByKonsol. On the mail server: ${friendlyError(e)}`
  }
}

async function deleteWithServer(db: AnyDb, f: Folder) {
  const { data: threads, error: unread } = await threadsInFolder(db, f.id)
  // without this list the emails would not go back to the Inbox before the folder goes
  if (unread) return refuse(unread.message, 400)
  const warning = f.imap_path ? await removeOnServer(db, f, f.imap_path, threads || []) : undefined
  const { error } = await deleteFolder(db, f.id)
  return error ? refuse(error.message, 400) : NextResponse.json({ ok: true, warning })
}

export async function POST(req: NextRequest) {
  const db = await createClient()
  const {
    data: { user },
  } = await db.auth.getUser()
  if (!user) return refuse('Sign in again', 401)
  const admin = createAdminClient()
  const b = await readBody(req, {
    action: text,
    kind: text,
    id,
    mailbox_id: id,
    thread_id: id,
    folder_id: id,
    name: text,
  })
  if (!b.action) return refuse('Bad request', 400)
  const getFolder = async (id: string) => (await folderById(db, id)).data as Folder | null
  const note = async (id: string, patch: TablesUpdate<'email_folders'>) => {
    await updateFolder(admin, id, patch)
  }

  try {
    if (b.action === 'create') {
      const name = b.name
      if (!name) return refuse('Give the folder a name', 400)
      if (/^(inbox|sent|\[gmail\].*)$/i.test(name)) return refuse(`"${name}" is a reserved name`, 400)
      // organization_id is filled in by the database from the mailbox
      const row = (
        b.kind === 'personal' ? { user_mailbox_id: b.mailbox_id, name } : { mailbox_id: b.mailbox_id, name }
      ) as TablesInsert<'email_folders'>
      const { data, error } = await createFolder(db, row)
      if (error) return refuse(dup(error) ? `There is already a folder called "${name}"` : error.message, 400)
      const f = data as Folder
      try {
        const path = await withImap(box(f).kind, box(f).id, c => ensure(c, f.name, null))
        await note(f.id, { imap_path: path, imap_error: null })
        return NextResponse.json({ ok: true, id: f.id })
      } catch (e) {
        const w = friendlyError(e)
        await note(f.id, { imap_error: w })
        return NextResponse.json({
          ok: true,
          id: f.id,
          warning: `Folder created in ByKonsol, but not on the mail server: ${w}`,
        })
      }
    }

    if (b.action === 'rename') {
      const f = await getFolder(b.id)
      const name = b.name
      if (!f) return refuse('Folder not found', 404)
      if (!name || name === f.name) return NextResponse.json({ ok: true })
      const { error } = await renameFolder(db, f.id, name)
      if (error) return refuse(dup(error) ? `There is already a folder called "${name}"` : error.message, 400)
      try {
        const path = await withImap(box(f).kind, box(f).id, async c => {
          if (!f.imap_path) return ensure(c, name, null)
          const r = await c.mailboxRename(f.imap_path, name)
          return r?.newPath || name
        })
        await note(f.id, { imap_path: path, imap_error: null })
        return NextResponse.json({ ok: true })
      } catch (e) {
        return NextResponse.json({
          ok: true,
          warning: `Renamed in ByKonsol, but not on the mail server: ${friendlyError(e)}`,
        })
      }
    }

    if (b.action === 'delete') {
      const f = await getFolder(b.id)
      if (!f) return refuse('Folder not found', 404)
      return deleteWithServer(db, f)
    }

    if (b.action === 'move') {
      const threadId = b.thread_id
      const target = b.folder_id || null
      const { data: t } = await threadPlace(db, threadId)
      if (!t) return refuse('Email not found', 404)
      if ((t.folder_id || null) === target) return NextResponse.json({ ok: true })
      const from = t.folder_id ? await getFolder(t.folder_id) : null
      const to = target ? await getFolder(target) : null
      if (target && !to) return refuse('Folder not found', 404)
      const { error } = await moveThread(db, threadId, target)
      if (error)
        return refuse(
          /different mailbox/i.test(error.message) ? 'Emails can only move within their own mailbox' : error.message,
          400,
        )
      try {
        await withImap(box(t).kind, box(t).id, async (c, gmail) => {
          const fromPath = from ? from.imap_path || (await ensure(c, from.name, null)) : 'INBOX'
          const toPath = to ? to.imap_path || (await ensure(c, to.name, null)) : 'INBOX'
          if (to && !to.imap_path) await note(to.id, { imap_path: toPath, imap_error: null })
          if (from && !from.imap_path) await note(from.id, { imap_path: fromPath, imap_error: null })
          const ids = await threadIds(db, threadId)
          await mirrorMove(c, gmail, fromPath, toPath, ids.received, ids.sent)
        })
        return NextResponse.json({ ok: true })
      } catch (e) {
        return NextResponse.json({
          ok: true,
          warning: `Moved in ByKonsol, but not on the mail server: ${friendlyError(e)}`,
        })
      }
    }
    return refuse('Unknown action', 400)
  } catch (e) {
    return refuse(String(errorText(e) || e), 500)
  }
}
