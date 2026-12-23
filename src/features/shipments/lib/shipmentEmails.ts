// The rules of the EMAILS card of a shipment. No screen code, no database calls.
export type EmailThread = {
  id: string
  subject: string | null
  from_address: string | null
  last_message_at: string | null
  message_count: number
  user_mailbox_id: string | null
  is_read: boolean
}
export type EmailLink = {
  id: string
  thread_id: string
  linked_at: string
  linked_by_agent_id: string | null
  linked_by_user_id: string | null
  via_link_id: string | null
}
export type AgentThread = {
  id: string
  thread_id: string
  status: string
  intent: string | null
  escalation_reason: string | null
}
export type EmailRow = { id: string; thread: EmailThread; link?: EmailLink; agent?: AgentThread }

const unique = (ids: string[]) => Array.from(new Set(ids))

/** The conversations of the shipment: the linked ones and the ones the AI handles, each once. */
export const threadIds = (links: EmailLink[], agents: AgentThread[]): string[] =>
  unique([...links.map(l => l.thread_id), ...agents.map(a => a.thread_id)])

/** The rows of the card, the newest first. E-mails the viewer may not see (somebody's personal mailbox) are left out. */
export const emailRows = (links: EmailLink[], agents: AgentThread[], threads: EmailThread[]): EmailRow[] =>
  threadIds(links, agents)
    .flatMap(id => {
      const thread = threads.find(t => t.id === id)
      if (!thread) return []
      return [{ id, thread, link: links.find(l => l.thread_id === id), agent: agents.find(a => a.thread_id === id) }]
    })
    .sort((a, b) => (b.thread.last_message_at || '').localeCompare(a.thread.last_message_at || ''))

/** The AI stopped and a person has to go on. */
export const needsPerson = (agent?: AgentThread): boolean => !!agent && ['escalated', 'expired'].includes(agent.status)

/** A person can still take the conversation over from the AI. */
export const canIntervene = (agent?: AgentThread): boolean =>
  !!agent && !['action_taken', 'taken_over'].includes(agent.status)

/** A link the AI made itself stays; one a person made, or that followed from a conversation, can be removed. */
export const canUnlink = (link?: EmailLink): boolean => !!link && (!link.linked_by_agent_id || !!link.via_link_id)

/** The found conversations that are not on the card yet. */
export const notLinkedYet = (found: EmailThread[], rows: EmailRow[]): EmailThread[] =>
  found.filter(f => !rows.some(r => r.id === f.id))
