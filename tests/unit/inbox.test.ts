// The rules of the inbox: which tab opens, which mailbox an e-mail belongs to, and what a search shows.
import { describe, expect, it } from 'vitest'
import {
  boxKey,
  boxName,
  boxOfThread,
  boxesOfTab,
  landingTab,
  ownerKey,
  receivedFilter,
  shipmentName,
  shownThreads,
  without,
  type Agent,
  type Box,
  type Thread,
} from '@/features/messaging/lib/inbox'

const box = (kind: Box['kind'], id: string, more: Partial<Box> = {}): Box => ({
  ...{ kind, mailbox_id: id, function_name: null, email_address: `${id}@Example.com`, is_active: true },
  last_synced_at: null,
  ...more,
})
const thread = (id: string, more: Partial<Thread> = {}): Thread => ({
  ...{ id, mailbox_id: 'sales', user_mailbox_id: null, subject: 'Rates', from_address: 'a@b.com', snippet: 'Hello' },
  ...{ last_message_at: null, message_count: 1, has_attachments: false, is_read: true, is_archived: false },
  ...{ folder_id: null, initiated_by_agent: false },
  ...more,
})
const own = box('personal', 'me')
const sales = box('shared', 'sales', { function_name: 'Sales' })
const customs = box('shared', 'customs')
const all = [own, sales, customs]

describe('landingTab', () => {
  it.each([
    ['the last one used', all, undefined, 'customs', 'customs'],
    ['the last one used, when it was the own one', all, undefined, 'personal', 'personal'],
    ['the first shared one', all, undefined, '', 'sales'],
    ['the first shared one, when the last one is gone', all, undefined, 'closed', 'sales'],
    ['the own one, when there is no shared one', [own], undefined, '', 'personal'],
    ['nothing without a mailbox', [], undefined, 'personal', ''],
    ['the own one on the personal page', all, 'personal', 'customs', 'personal'],
    ['nothing on the personal page without an own one', [sales], 'personal', 'sales', ''],
    ['a shared one on the shared page', all, 'shared', 'personal', 'sales'],
    ['the last shared one on the shared page', all, 'shared', 'customs', 'customs'],
    ['nothing on the shared page without a shared one', [own], 'shared', 'personal', ''],
  ] as const)('opens %s', (_, boxes, kind, saved, tab) => expect(landingTab([...boxes], kind, saved)).toBe(tab))
})

describe('mailboxes', () => {
  it('an e-mail finds its mailbox, also when two mailboxes have the same id', () => {
    const twin = box('personal', 'sales')
    expect(boxOfThread([twin, ...all], thread('t'))).toBe(sales)
    expect(boxOfThread([sales, twin], thread('t', { mailbox_id: null, user_mailbox_id: 'sales' }))).toBe(twin)
    expect(boxOfThread([own], thread('t'))).toBeUndefined()
    expect([boxKey(own), boxKey(sales)]).toEqual(['p:me', 's:sales'])
    expect(ownerKey({ mailbox_id: null, user_mailbox_id: 'me' })).toBe('p:me')
  })
  it('have a name for people', () => {
    expect(all.map(boxName)).toEqual(['My email', 'Sales', 'customs@Example.com'])
  })
  it('belong to a tab', () => {
    expect(boxesOfTab(all, 'all')).toEqual(all)
    expect(boxesOfTab(all, 'personal')).toEqual([own])
    expect(boxesOfTab(all, 'customs')).toEqual([customs])
  })
  it('received mail includes what a mailbox sent to itself', () => {
    expect(receivedFilter([own, box('shared', 'me')])).toBe(
      'is_sent.eq.false,to_addresses.cs.{"me@example.com"},cc_addresses.cs.{"me@example.com"}',
    )
    expect(receivedFilter([])).toBe('is_sent.eq.false')
  })
})

describe('shownThreads', () => {
  const list = [
    thread('read'),
    thread('new', { is_read: false, subject: 'Booking 77', from_address: 'Line@ship.com' }),
    thread('ai', { initiated_by_agent: true, snippet: 'Please confirm' }),
    thread('answered'),
  ]
  const agents = new Map([['answered', {} as Agent]])
  const shown = (q: string, filter: Parameters<typeof shownThreads>[2]) =>
    shownThreads(list, q, filter, agents, new Set(['read'])).map(t => t.id)
  it.each([
    ['', 'all', ['read', 'new', 'ai', 'answered']],
    ['', 'unread', ['new']],
    ['', 'agent', ['ai', 'answered']],
    ['', 'linked', ['read']],
    ['BOOKING', 'all', ['new']],
    ['line@', 'all', ['new']],
    ['confirm', 'all', ['ai']],
    ['booking', 'linked', []],
  ] as const)('"%s" in %s', (q, filter, ids) => expect(shown(q, filter)).toEqual(ids))
})

it('a shipment without a reference shows the start of its id', () => {
  expect(shipmentName({ id: 'abcdef12-3456', reference: null })).toBe('ABCDEF12')
  expect(shipmentName({ id: 'abcdef12-3456', reference: 'S-1' })).toBe('S-1')
})

it('without gives a copy', () => {
  const m = new Map([
    ['a', 1],
    ['b', 2],
  ])
  expect([...without(m, 'a')]).toEqual([['b', 2]])
  expect(m.size).toBe(2)
})
