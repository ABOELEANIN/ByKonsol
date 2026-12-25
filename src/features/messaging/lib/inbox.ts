// The inbox: its records, and the rules that need no screen.
export type Box = {
  kind: 'shared' | 'personal'
  mailbox_id: string
  function_name: string | null
  email_address: string
  is_active: boolean
  last_synced_at: string | null
}
export type Thread = {
  id: string
  mailbox_id: string | null
  user_mailbox_id: string | null
  subject: string | null
  from_address: string | null
  snippet: string | null
  last_message_at: string | null
  message_count: number
  has_attachments: boolean
  is_read: boolean
  is_archived: boolean
  folder_id: string | null
  initiated_by_agent: boolean
}
export type UFolder = {
  id: string
  name: string
  mailbox_id: string | null
  user_mailbox_id: string | null
  display_order: number
}
export type Att = { name: string; size: number; mime?: string; storage_path?: string | null }
export type Msg = {
  id: string
  from_address: string
  from_name: string | null
  to_addresses: string[] | null
  cc_addresses: string[] | null
  subject: string | null
  body_html: string | null
  body_text: string | null
  sent_at: string | null
  is_sent: boolean
  sent_by_agent: boolean
  message_id_header: string | null
  attachments: Att[] | null
}
export type Folder = string // 'inbox' | 'sent' | a folder id
export type Agent = {
  id: string
  thread_id: string
  status: string
  intent: string | null
  shipment_id: string | null
  sent_at: string | null
  expires_at: string | null
  follow_up_count: number
  escalation_reason: string | null
  reply_parsed: { summary?: string; decision?: string } | null
  taken_over_at: string | null
}
export type Pending = {
  id: string
  agent_thread_id: string
  subject: string | null
  body_html: string | null
  created_at: string
}
export type ShipLink = {
  id: string
  shipment_id: string
  reference: string
  linked_by_agent_id: string | null
  via_link_id?: string | null
}
export type ThreadFilter = 'all' | 'unread' | 'agent' | 'linked'

/** One mailbox as a key: a person's own one starts with "p:", a shared one with "s:". */
export const boxKey = (b: Pick<Box, 'kind' | 'mailbox_id'>) => (b.kind === 'personal' ? 'p:' : 's:') + b.mailbox_id
/** The same key for the mailbox that a folder or an e-mail belongs to. */
export const ownerKey = (x: Pick<Thread, 'mailbox_id' | 'user_mailbox_id'>) =>
  x.user_mailbox_id ? 'p:' + x.user_mailbox_id : 's:' + x.mailbox_id
export const boxOfThread = (boxes: Box[], t: Thread) => boxes.find(b => boxKey(b) === ownerKey(t))
export const boxName = (b: Box) => (b.kind === 'personal' ? 'My email' : b.function_name || b.email_address)

/** The tab that opens first: the last one used, else the first shared mailbox, else the person's own. '' = no mailbox. */
export function landingTab(boxes: Box[], kind: 'personal' | 'shared' | undefined, saved: string): string {
  const own = boxes.some(b => b.kind === 'personal') ? 'personal' : ''
  const shared = boxes.filter(b => b.kind === 'shared').map(b => b.mailbox_id)
  if (kind === 'personal') return own
  if (shared.includes(saved)) return saved
  if (kind !== 'shared' && saved === 'personal' && own) return own
  return shared[0] || (kind === 'shared' ? '' : own)
}

/** The mailboxes behind a tab. */
export const boxesOfTab = (boxes: Box[], scope: string) =>
  scope === 'all' ? boxes : boxes.filter(b => (scope === 'personal' ? b.kind === 'personal' : b.mailbox_id === scope))

/** Only received mail, or mail sent from the mailbox to itself: as Gmail does, that shows in Inbox and in Sent. */
export function receivedFilter(boxes: Box[]): string {
  const own = Array.from(new Set(boxes.map(b => (b.email_address || '').toLowerCase()).filter(Boolean)))
  return [
    'is_sent.eq.false',
    ...own.map(a => `to_addresses.cs.{"${a}"}`),
    ...own.map(a => `cc_addresses.cs.{"${a}"}`),
  ].join(',')
}

export const shipmentName = (s: { id: string; reference: string | null }) =>
  s.reference || s.id.slice(0, 8).toUpperCase()

export function shownThreads(
  threads: Thread[],
  q: string,
  filter: ThreadFilter,
  agents: Map<string, Agent>,
  linked: Set<string>,
): Thread[] {
  const words = q.toLowerCase()
  const fits = (t: Thread) =>
    filter === 'all' ||
    (filter === 'unread' && !t.is_read) ||
    (filter === 'agent' && (t.initiated_by_agent || agents.has(t.id))) ||
    (filter === 'linked' && linked.has(t.id))
  return threads.filter(
    t => (!q || `${t.subject} ${t.from_address} ${t.snippet}`.toLowerCase().includes(words)) && fits(t),
  )
}

/** A copy without one key, for the state of React. */
export function without<K, V>(m: Map<K, V>, key: K): Map<K, V> {
  const n = new Map(m)
  n.delete(key)
  return n
}

/** Under the title: how many mailboxes are connected; nothing as long as that is not known */
export const connectedText = (n: number, known: boolean) =>
  n ? `${n} mailbox${n > 1 ? 'es' : ''} connected` : known ? 'No mailbox connected yet' : ''

/** Why the list shows nothing: the search, the filter, or because there is no e-mail */
export function emptyText(q: string, filter: ThreadFilter, folder: Folder): string {
  if (q) return 'Nothing matches that search.'
  if (filter !== 'all') return 'Nothing matches this filter.'
  if (folder === 'sent') return 'Nothing sent yet. Emails you send from MyLogistics or Gmail appear here.'
  if (folder === 'inbox') return 'No emails in the last 30 days.'
  return 'This folder is empty. Drag emails here from the Inbox.'
}
