// The e-mails of one tab and folder of the inbox, and what the AI and the shipments have to do with them.
import type { Db } from '@/infra/supabase/types'
import { unread } from '@/shared/lib/answers'
import {
  receivedFilter,
  shipmentName,
  type Agent,
  type Box,
  type Folder,
  type Pending,
  type Thread,
} from '../lib/inbox'
import {
  agentThreadsOf,
  linkedThreads,
  openThreads,
  pendingAgentMail,
  recentMessageThreads,
  shipmentRefs,
} from './reads'

type InboxPlace = { scope: string; folder: Folder; boxes: Box[] }

/** The conversations with the newest mail that was received (Inbox) or sent (Sent) in the mailbox of this tab.
 *  The mailbox is part of the question: a busy one must not push the mail of the others out of the newest thousand. */
async function newest(db: Db, { scope, folder, boxes }: InboxPlace) {
  let ask = recentMessageThreads(db)
  ask = folder === 'sent' ? ask.eq('is_sent', true) : ask.or(receivedFilter(boxes)).is('email_threads.folder_id', null)
  if (scope === 'personal') ask = ask.not('email_threads.user_mailbox_id', 'is', null)
  else if (scope !== 'all') ask = ask.eq('email_threads.mailbox_id', scope)
  const answer = await ask
  return { why: unread(answer), ids: [...new Set((answer.data || []).map(m => m.thread_id))].slice(0, 300) }
}

/** The list, or why it could not be read. A conversation that was moved to a folder leaves the Inbox. */
export async function inboxList(db: Db, place: InboxPlace): Promise<{ why: string; threads: Thread[] }> {
  let ask = openThreads(db)
  if (place.folder === 'inbox' || place.folder === 'sent') {
    const { why, ids } = await newest(db, place)
    if (why || !ids.length) return { why, threads: [] }
    ask = ask.in('id', ids)
  } else ask = ask.eq('folder_id', place.folder)
  const answer = await ask
  return { why: unread(answer), threads: (answer.data || []) as Thread[] }
}

/** The marks on the list: linked to a shipment, started by the AI, a follow-up that waits for a yes. */
export async function inboxMarks(db: Db, threads: Thread[]) {
  const none = { data: [], error: null }
  const ids = threads.map(t => t.id)
  const [links, started] = ids.length
    ? await Promise.all([linkedThreads(db, ids), agentThreadsOf(db, ids)])
    : [none, none]
  const agents = (started.data || []) as Agent[]
  const shipments = [...new Set(agents.flatMap(a => a.shipment_id || []))]
  const [waiting, refs] = await Promise.all([
    agents.length
      ? pendingAgentMail(
          db,
          agents.map(a => a.id),
        )
      : none,
    shipments.length ? shipmentRefs(db, shipments) : none,
  ])
  return {
    why: unread(links, started, waiting, refs),
    linked: new Set((links.data || []).map(l => l.thread_id)),
    agents: new Map(agents.map(a => [a.thread_id, a])),
    pending: new Map(((waiting.data || []) as Pending[]).map(p => [p.agent_thread_id, p])),
    refs: new Map((refs.data || []).map(r => [r.id, shipmentName(r)])),
  }
}
