import { describe, expect, it } from 'vitest'
import {
  canIntervene,
  canUnlink,
  emailRows,
  needsPerson,
  notLinkedYet,
  threadIds,
  type AgentThread,
  type EmailLink,
  type EmailThread,
} from '@/features/shipments/lib/shipmentEmails'

const link = (thread_id: string, more: Partial<EmailLink> = {}) =>
  ({ id: `l-${thread_id}`, thread_id, ...more }) as EmailLink
const agent = (thread_id: string, status = 'awaiting_reply') =>
  ({ id: `a-${thread_id}`, thread_id, status }) as AgentThread
const thread = (id: string, last_message_at: string | null) => ({ id, last_message_at }) as EmailThread

describe('the e-mails of a shipment', () => {
  it('shows each conversation once, the newest first, and leaves out what the viewer may not see', () => {
    const links = [link('a'), link('b'), link('hidden')]
    const agents = [agent('b'), agent('c')]
    expect(threadIds(links, agents)).toEqual(['a', 'b', 'hidden', 'c'])
    const rows = emailRows(links, agents, [thread('a', '2026-01-01'), thread('b', null), thread('c', '2026-02-01')])
    expect(rows.map(r => [r.id, !!r.link, !!r.agent])).toEqual([
      ['c', false, true],
      ['a', true, false],
      ['b', true, true],
    ])
  })

  it('knows when a person has to go on, and when a person can take over', () => {
    const at = (s: string) => [needsPerson(agent('a', s)), canIntervene(agent('a', s))]
    expect(at('awaiting_reply')).toEqual([false, true])
    expect(at('escalated')).toEqual([true, true])
    expect(at('expired')).toEqual([true, true])
    expect(at('action_taken')).toEqual([false, false])
    expect(at('taken_over')).toEqual([false, false])
    expect([needsPerson(undefined), canIntervene(undefined)]).toEqual([false, false])
  })

  it('lets a person remove every link except the ones the AI made itself', () => {
    expect(canUnlink(link('a'))).toBe(true)
    expect(canUnlink(link('a', { linked_by_agent_id: 'x' }))).toBe(false)
    expect(canUnlink(link('a', { linked_by_agent_id: 'x', via_link_id: 'v' }))).toBe(true)
    expect(canUnlink(undefined)).toBe(false)
  })

  it('offers only conversations that are not linked yet', () => {
    const rows = emailRows([link('a')], [], [thread('a', null)])
    expect(notLinkedYet([thread('a', null), thread('b', null)], rows).map(t => t.id)).toEqual(['b'])
  })
})
