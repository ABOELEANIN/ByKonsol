// @vitest-environment jsdom
// The inbox as a whole: the list of a mailbox and folder, folders, an open e-mail, the AI's e-mails and shipments.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import InboxClient from '@/features/messaging/components/InboxClient'
import { emptyText } from '@/features/messaging/lib/inbox'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('@/infra/cache/lastSeen', () => ({ lastGet: async () => null, lastPut: vi.fn() }))
vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/inbox' }))

const box = (kind: string, id: string, function_name: string | null) => ({
  ...{ kind, mailbox_id: id, function_name, email_address: `${id}@nile.example`, is_active: true },
})
const thread = (id: string, more: object = {}) => ({
  ...{ id, mailbox_id: 'imp', user_mailbox_id: null, subject: `Subject ${id}`, from_address: `${id}@sea.example` },
  ...{ snippet: 'Hello', last_message_at: '2026-12-01T10:00:00Z', message_count: 1, has_attachments: false },
  ...{ is_read: true, is_archived: false, folder_id: null, initiated_by_agent: false, ...more },
})
const agent = (thread_id: string, more: object = {}) => ({
  ...{ id: `a-${thread_id}`, thread_id, status: 'escalated', intent: 'arrival_notice', shipment_id: 's1' },
  ...{ follow_up_count: 2, escalation_reason: 'Unclear answer', reply_parsed: { summary: 'Late' }, ...more },
})
const NO = { error: { message: 'Not allowed' } }

let server: ReturnType<typeof fakeDb>
beforeEach(() => {
  server = fakeDb({
    'rpc.fn_email_my_mailboxes': [box('shared', 'imp', 'Import'), box('personal', 'me', null)],
    email_messages: [
      {
        ...{ id: 'm1', thread_id: 't1', from_name: 'Agent', from_address: 'x@sea.example', to_addresses: ['imp'] },
        ...{ cc_addresses: ['cc@sea.example'], is_sent: true, sent_by_agent: true, body_text: 'Hi' },
        attachments: [{ name: 'bl.pdf', size: 2048 }],
      },
    ],
    email_threads: [
      thread('t1', { is_read: false, has_attachments: true, message_count: 3 }),
      thread('t2', { subject: null, from_address: null }),
    ],
    agent_email_threads: [agent('t1')],
    agent_email_outbox: [{ id: 'o1', agent_thread_id: 'a-t1', subject: 'Again', body_html: '<p>Please</p>' }],
    shipments: [{ id: 's1', reference: 'IMP-1' }],
    email_folders: [
      { id: 'f1', name: 'Customs', mailbox_id: 'imp', user_mailbox_id: null, display_order: 1 },
      { id: 'f2', name: 'Private', mailbox_id: null, user_mailbox_id: 'me', display_order: 1 },
    ],
  })
  backend.is = server.db
  localStorage.clear()
})
afterEach(() => vi.unstubAllGlobals())
type Part = Omit<Awaited<ReturnType<typeof partOf>>, 'show'>
const inbox = () => partOf(InboxClient, { companyId: 'nile' })
const row = (part: Part, words: string) =>
  [...part.at.querySelectorAll<HTMLElement>('button')].find(b => b.textContent?.includes(words))!
const click = (el: HTMLElement) => act(async () => el.click())
const folderAnswers = (body: object) => {
  const asked = vi.fn()
  vi.stubGlobal('fetch', async (_: string, init: { body: string }) => {
    asked(JSON.parse(init.body))
    return { ok: true, json: async () => body }
  })
  return asked
}
const asked = (on: string) => server.calls.filter(c => c.on === on)

it('inbox: the mailboxes are asked for by name, so that the same one opens every time', async () => {
  await inbox()
  expect(asked('rpc.fn_email_my_mailboxes')[0].filters.filter(f => f[0] === 'order')).toEqual([
    ['order', 'function_name'],
    ['order', 'email_address'],
  ])
})

it('inbox: the mailbox and the folder are part of the question for the newest mail', async () => {
  const part = await inbox()
  const filters = () => asked('email_messages').at(-1)!.filters
  expect(filters()).toContainEqual(['eq', 'email_threads.mailbox_id', 'imp'])
  expect(filters()).toContainEqual(['is', 'email_threads.folder_id', null])
  await part.press('My Inbox')
  expect(filters()).toContainEqual(['not', 'email_threads.user_mailbox_id', 'is', null])
  await part.press('Sent')
  expect(filters()).toContainEqual(['eq', 'is_sent', true])
  expect(filters()).not.toContainEqual(['is', 'email_threads.folder_id', null])
  await part.leave()
})

it('inbox: a list that cannot be read says why, and never shows the e-mails of the folder before', async () => {
  const part = await inbox()
  expect(part.text()).toContain('Subject t1')
  server.answers.email_messages = NO
  await part.press('Sent')
  expect(part.text()).toContain('Not allowed')
  expect(part.text()).not.toContain('Subject t1')
  expect(part.text()).not.toContain('Nothing sent yet')
  server.answers.email_messages = []
  await part.press('TRY AGAIN')
  expect(part.text()).toContain('Nothing sent yet')
  expect(part.text()).not.toContain('Not allowed')
  await part.leave()
})

it('inbox: an empty list says whether it is the search, the filter or the folder', () => {
  expect(emptyText('x', 'unread', 'inbox')).toBe('Nothing matches that search.')
  for (const folder of ['inbox', 'sent', 'f1'])
    expect(emptyText('', 'unread', folder)).toBe('Nothing matches this filter.')
  expect(emptyText('', 'all', 'inbox')).toBe('No emails in the last 30 days.')
  expect(emptyText('', 'all', 'f1')).toContain('This folder is empty.')
})

it('inbox: what the AI started stands on the list, and a person takes it over or decides about a follow-up', async () => {
  const part = await inbox()
  for (const words of ['1 NEED YOU', 'REPLY NOW', 'FOLLOW-UP NEEDS OK', 'IMP-1', '(no subject)', '(3)'])
    expect(part.text()).toContain(words)
  expect(part.at.querySelector('[data-icon=attachment]')).not.toBeNull()
  await part.type('nothing like this')
  expect(part.text()).toContain('Nothing matches that search.')
  await part.type('')
  await click(row(part, 'Subject t1'))
  for (const words of [
    '2 follow-ups sent',
    'Why it came to you: Unclear answer',
    'the reply: Late',
    'SENT BY AGENT',
    'Cc: cc@',
  ])
    expect(part.text()).toContain(words)
  await part.press('Send follow-up')
  expect(server.last('rpc.fn_agent_email_approve', 'call')).toEqual({ p_outbox: 'o1', p_approve: true })
  expect(part.button('Send follow-up')).toBeUndefined()
  server.answers['rpc.fn_agent_email_take_over'] = NO
  await part.press('Take over')
  expect(part.button('Take over')).toBeDefined()
  server.answers['rpc.fn_agent_email_take_over'] = null
  await part.press('Take over')
  expect(part.text()).toContain('A person took this over')
  await part.press('Close')
  expect(part.text()).not.toContain('A person took this over')
  await part.leave()
})

it('inbox: folders are made, renamed and deleted; a refusal keeps the typed name', async () => {
  const part = await inbox()
  expect(part.text()).toContain('Customs')
  expect(part.text()).not.toContain('Private')
  let sent = folderAnswers({ ok: false, error: 'Name taken' })
  await part.press('+ New')
  await part.type('Bank', 'input[placeholder="Folder name"]')
  await part.press('Create')
  expect(sent).toHaveBeenLastCalledWith({ action: 'create', kind: 'shared', mailbox_id: 'imp', name: 'Bank' })
  expect(part.at.querySelector<HTMLInputElement>('input[placeholder="Folder name"]')?.value).toBe('Bank')
  expect(part.text()).toContain('Name taken')
  sent = folderAnswers({ ok: true, id: 'f1' })
  await part.press('Create')
  expect(asked('email_threads').at(-1)?.filters).toContainEqual(['eq', 'folder_id', 'f1'])
  await part.press('Rename')
  await part.type('Duties', 'nav input')
  const name = part.at.querySelector('nav input')!
  await act(async () => name.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
  expect(sent).toHaveBeenLastCalledWith({ action: 'rename', id: 'f1', name: 'Duties' })
  await part.press('✕')
  await part.press('Keep')
  await part.press('✕')
  await part.press('Delete')
  expect(sent).toHaveBeenLastCalledWith({ action: 'delete', id: 'f1' })
  expect(part.text()).toContain('Its emails are back in the Inbox')
  await part.leave()
})

it('inbox: an e-mail is moved from its list, only within its own mailbox, and by dragging', async () => {
  const part = await inbox()
  const sent = folderAnswers({ ok: true })
  await click(row(part, 'Subject t1'))
  const choice = part.at.querySelector('select[aria-label="Move to folder"]')!
  expect(choice.textContent).toBe('In InboxMove to Customs')
  await part.type('f1', 'select[aria-label="Move to folder"]')
  expect(sent).toHaveBeenLastCalledWith({ action: 'move', thread_id: 't1', folder_id: 'f1' })
  expect(part.text()).not.toContain('Subject t1')
  const data = { types: ['text/x-byk-thread'], getData: () => 't2', setData: vi.fn() }
  const drag = (el: Element, name: string) =>
    act(async () => el.dispatchEvent(Object.assign(new Event(name, { bubbles: true }), { dataTransfer: data })))
  await drag(row(part, '(no subject)'), 'dragstart')
  expect(data.setData).toHaveBeenCalledWith('text/x-byk-thread', 't2')
  await drag(row(part, 'Customs'), 'dragover')
  await drag(row(part, 'Customs'), 'drop')
  expect(sent).toHaveBeenLastCalledWith({ action: 'move', thread_id: 't2', folder_id: 'f1' })
  expect(part.text()).toContain('No emails in the last 30 days.')
  await part.leave()
})

it('inbox: finding a shipment says that it is searching, not that nothing matches', async () => {
  vi.useFakeTimers()
  const part = await inbox()
  await click(row(part, 'Subject t1'))
  await part.press('Link to shipment')
  expect(part.text()).not.toContain('No shipments match.')
  const wait = () => act(async () => vi.advanceTimersByTimeAsync(300))
  server.answers.v_shipments = NO
  await wait()
  expect(part.text()).toContain('Not allowed')
  expect(part.text()).not.toContain('No shipments match.')
  server.answers.v_shipments = [{ id: 's2', reference: 'EXP-2', module_code: 'FOU', counterparty_name: 'Bakery' }]
  await part.type('EXP', 'input[placeholder^="Find a shipment"]')
  await wait()
  server.answers.shipment_email_links = [{ id: 'l1', shipment_id: 's1', linked_by_agent_id: null, via_link_id: 'v' }]
  await click(row(part, 'EXP-2'))
  expect(server.last('rpc.fn_email_link_shipments', 'call')).toEqual({ p_thread: 't1', p_shipments: ['s2'] })
  expect(part.text()).toContain('Linked to IMP-1AUTO')
  server.answers.v_shipments = []
  await part.type('nothing', 'input[placeholder^="Find a shipment"]')
  await wait()
  expect(part.text()).toContain('No shipments match.')
  await part.leave()
  vi.useRealTimers()
})

it('inbox: the mailboxes that come with the page show at once, and an answer behind it changes only what is new', async () => {
  const mailboxes = [box('shared', 'imp', 'Import'), box('personal', 'me', null)] as never
  const { renderToString } = await import('react-dom/server')
  const { createElement } = await import('react')
  const first = renderToString(createElement(InboxClient, { companyId: 'nile', mailboxes }))
  expect(first).toContain('Import')
  expect(renderToString(createElement(InboxClient, { companyId: 'nile', mailboxes: [] }))).toContain('Email Setup')
  expect(renderToString(createElement(InboxClient, { companyId: 'nile' }))).toContain('LOADING…')

  const part = await partOf(InboxClient, { companyId: 'nile', mailboxes })
  expect(part.text()).toContain('Subject t1')
  expect(asked('rpc.fn_email_my_mailboxes')).toHaveLength(1)
  expect(asked('email_threads')).toHaveLength(1) // the same mailboxes: the list is not read twice
  await part.leave()

  server.answers['rpc.fn_email_my_mailboxes'] = NO
  const kept = await partOf(InboxClient, { companyId: 'nile', mailboxes })
  expect(kept.text()).toContain('Subject t1')
  expect(kept.text()).not.toContain('Not allowed')
  await kept.leave()

  server.answers['rpc.fn_email_my_mailboxes'] = [box('shared', 'exp', 'Export')]
  const older = await partOf(InboxClient, { companyId: 'nile', mailboxes })
  expect(older.button('Export')).toBeDefined()
  expect(older.button('Import')).toBeUndefined()
  await older.leave()
})

it('inbox: mailboxes that nobody could read are never shown as "none", and are asked for again', async () => {
  const mailboxes = server.answers['rpc.fn_email_my_mailboxes']
  server.answers['rpc.fn_email_my_mailboxes'] = NO
  const part = await partOf(InboxClient, { companyId: 'nile', kind: 'shared' })
  expect(part.text()).toContain('Not allowed')
  expect(part.text()).not.toMatch(/No shared mailbox is available|No mailbox connected/)
  server.answers['rpc.fn_email_my_mailboxes'] = mailboxes
  await part.press('TRY AGAIN')
  expect(part.text()).toContain('Subject t1')
  expect(part.text()).not.toContain('Not allowed')
  await part.leave()
})
