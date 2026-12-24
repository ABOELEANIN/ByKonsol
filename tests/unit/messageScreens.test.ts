// @vitest-environment jsdom
// The inbox, WhatsApp, WeCom and the e-mails of a shipment: what a press does, and what is said when it is refused.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'

const { flash, client, router } = vi.hoisted(() => ({
  flash: vi.fn(),
  client: { db: {} as object },
  router: { push: vi.fn() },
}))
vi.mock('next/navigation', () => ({ useRouter: () => router }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
vi.mock('@/infra/cache/lastSeen', () => ({ lastGet: async () => null, lastPut: vi.fn() }))
vi.mock('@/shared/ui/kit', async original => ({
  ...(await original<object>()),
  useToast: () => ({ flash, node: null }),
}))
import { useInbox } from '@/features/messaging/components/useInbox'
import { useConnectForm } from '@/features/messaging/hooks/useConnectForm'
import { useChat, useConversations } from '@/features/messaging/hooks/useWecom'
import { useWaStatus, useWhatsApp, useWhatsAppMessages } from '@/features/messaging/hooks/useWhatsApp'
import type { Conversation } from '@/features/messaging/lib/wecomScreen'
import { useShipmentEmails } from '@/features/shipments/hooks/useShipmentEmails'

const NO = { error: { message: 'Not allowed' } }
const said = () => flash.mock.lastCall
const opened = vi.fn()
const asks = { confirm: vi.fn(() => true) }
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  vi.stubGlobal('open', opened)
  vi.stubGlobal('confirm', asks.confirm)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
  history.replaceState(null, '', '/')
})
async function screen<T>(hook: () => T, given: Record<string, unknown>) {
  const fake = fakeDb(given, { id: 'me' })
  client.db = fake.db
  const asked = (on: string) => fake.calls.filter(c => c.on === on)
  return { ...(await screenOf(hook)), asked, answers: fake.answers, last: fake.last }
}
const answering = (body: unknown, status = 200) => {
  const asked = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', asked)
  return asked
}

describe('the inbox', () => {
  const box = (kind: string, id: string) => ({
    ...{ kind, mailbox_id: id, email_address: `${id}@nile.example`, function_name: 'Import', is_active: true },
  })
  const THREAD = { id: 't1', subject: 'Arrival', mailbox_id: 'shared', user_mailbox_id: null, is_read: true }
  const MESSAGE = {
    ...{ id: 'm1', thread_id: 't1', from_address: 'agent@sea.example', body_text: 'Arrived' },
    attachments: [{ name: 'bl.pdf', size: 12, mime: 'application/pdf', storage_path: 'a/bl.pdf' }],
  }
  const HOME = {
    'rpc.fn_email_my_mailboxes': [box('personal', 'mine'), box('function', 'shared')],
    email_messages: [MESSAGE],
    email_threads: [THREAD],
  }
  const inbox = (given: Record<string, unknown> = {}) =>
    screen(() => useInbox({ companyId: 'nile' }), { ...HOME, ...given })

  it('opens the e-mail named in the address, in its own tab', async () => {
    history.replaceState(null, '', '/inbox?thread=t1')
    const { now } = await inbox()
    expect(now.is.open?.id).toBe('t1')
    expect(now.is.scope).toBe('shared')
    expect(now.is.msgs.map(m => m.id)).toEqual(['m1'])
  })

  it('an e-mail in the address that is not there is told apart from one that could not be read', async () => {
    history.replaceState(null, '', '/inbox?thread=t9')
    await inbox({ email_threads: [] })
    expect(said()).toEqual(['That email is not in a mailbox you can open', false])
    await inbox({ email_threads: NO })
    expect(flash.mock.calls).toContainEqual(['Not allowed', false])
  })

  it('messages that cannot be read say so, and nothing can be answered', async () => {
    const { now, does } = await inbox({ email_messages: NO })
    await does(h => h.openThread(THREAD as never))
    expect(now.is.msgsFailed).toBe('Not allowed')
    await does(h => h.startReply('reply'))
    expect(now.is.compose).toBeNull()
  })

  it('an answer goes from the mailbox of the e-mail, unless that is no longer connected', async () => {
    const { now, does } = await inbox()
    await does(h => h.openThread(THREAD as never))
    await does(h => h.startReply('forward'))
    expect(now.is.compose).toMatchObject({
      box: { id: 'shared' },
      source: { last: { attachments: [{ name: 'bl.pdf', size: 12 }] } },
    })
    await does(h => h.setCompose(null))
    await does(h => h.openThread({ ...THREAD, mailbox_id: 'gone' } as never))
    await does(h => h.startReply('reply'))
    expect(now.is.compose).toBeNull()
    expect(said()).toEqual(['This mailbox is no longer connected', false])
  })

  it('an e-mail that was not archived stays in the list', async () => {
    const { now, does, answers } = await inbox({ 'email_threads.update': [] })
    await does(h => h.archive(THREAD as never))
    expect(said()).toEqual(['This row was changed or deleted by somebody else. Reload the page.', false])
    expect(now.is.shown.map(t => t.id)).toEqual(['t1'])
    answers['email_threads.update'] = [{ id: 't1' }]
    await does(h => h.archive(THREAD as never))
    expect(now.is.shown).toEqual([])
  })

  it('attachments open for a short time, and say when they cannot', async () => {
    const { does, answers } = await inbox({ 'storage.createSignedUrl': { signedUrl: 'https://files/bl' } })
    const file = MESSAGE.attachments[0]
    await does(h => h.download(file as never))
    expect(opened).toHaveBeenCalledWith('https://files/bl', '_blank')
    await does(h => h.download({ ...file, storage_path: null } as never))
    expect(said()).toEqual(['This attachment was not stored', false])
    answers['storage.createSignedUrl'] = NO
    await does(h => h.download(file as never))
    expect(said()).toEqual(['Not allowed', false])
    expect(opened).toHaveBeenCalledTimes(1)
  })

  it('CHECK MAIL asks every mailbox of the tab, and reads the list again after 20 seconds', async () => {
    const { now, does, asked, answers } = await inbox()
    await does(h => h.setScope('all'))
    vi.useFakeTimers()
    await does(h => h.syncNow())
    expect(asked('rpc.fn_email_sync_now')).toHaveLength(2)
    expect(now.is.syncing).toBe(true)
    const before = asked('email_messages').length
    await does(() => vi.advanceTimersByTimeAsync(20_000))
    expect(now.is.syncing).toBe(false)
    expect(asked('email_messages').length).toBeGreaterThan(before)
    answers['rpc.fn_email_sync_now'] = NO
    await does(h => h.syncNow())
    expect(now.is.syncing).toBe(false)
    expect(said()).toEqual(['Not allowed', false])
  })

  it('a refused ARCHIVE leaves the e-mail in the list', async () => {
    const { now, does, answers } = await inbox({ 'email_threads.update': NO })
    await does(h => h.archive(THREAD as never))
    expect(now.is.shown).toHaveLength(1)
    answers['email_threads.update'] = null
    await does(h => h.openThread(THREAD as never))
    await does(h => h.archive(THREAD as never))
    expect(now.is.shown).toHaveLength(0)
    expect(now.is.open).toBeNull()
  })
})

describe('the e-mails of a shipment', () => {
  const LINK = { id: 'l1', thread_id: 't1' }
  const emails = (given: Record<string, unknown> = {}) =>
    screen(() => useShipmentEmails('s1', flash), {
      shipment_email_links: [LINK],
      email_threads: [{ id: 't1' }],
      ...given,
    })

  it('only who linked an e-mail unlinks it', async () => {
    const { does, answers } = await emails({ 'rpc.fn_email_unlink_shipment': 0 })
    await does(h => h.unlink(LINK as never))
    expect(said()?.[0]).toContain('Only the person who linked it')
    answers['rpc.fn_email_unlink_shipment'] = NO
    await does(h => h.unlink(LINK as never))
    expect(said()).toEqual(['Not allowed', false])
    answers['rpc.fn_email_unlink_shipment'] = 1
    await does(h => h.unlink(LINK as never))
    expect(said()).toEqual(['Unlinked. The email stays in the Inbox', true])
  })

  it('a refused link stays open to be tried again', async () => {
    const { does, answers } = await emails({ 'rpc.fn_email_link_shipments': NO })
    expect(await does(h => h.link({ id: 't2' } as never))).toBe(false)
    answers['rpc.fn_email_link_shipments'] = 1
    expect(await does(h => h.link({ id: 't2' } as never))).toBe(true)
  })

  it('taking over from the agent opens the inbox, unless it is refused', async () => {
    const { does, answers } = await emails({ 'rpc.fn_agent_email_take_over': NO })
    await does(h => h.intervene({ id: 'a1', thread_id: 't1' } as never))
    expect(router.push).not.toHaveBeenCalled()
    answers['rpc.fn_agent_email_take_over'] = 1
    await does(h => h.intervene({ id: 'a1', thread_id: 't1' } as never))
    expect(router.push).toHaveBeenCalledWith('/inbox?thread=t1')
  })
})

describe('connecting a mailbox by its servers', () => {
  const form = (given: Record<string, unknown> = {}) => {
    const onSaved = vi.fn()
    const useForm = () => useConnectForm({ kind: 'personal', defaultEmail: 'mona@nile.example', onSaved })
    return screen(useForm, { 'rpc.fn_email_save_imap': 'box1', ...given }).then(s => ({ ...s, onSaved }))
  }

  it('is saved with what stands in the form, and its mail is fetched', async () => {
    const { now, does, asked, last, onSaved } = await form()
    await does(h => h.choosePreset('zoho'))
    expect(now.is.preset).toBe('zoho')
    expect(now.is.f.imap_host).toContain('zoho')
    await does(h => h.set('password', 'typed'))
    await does(h => h.save())
    expect(last('rpc.fn_email_save_imap', 'call')).toMatchObject({ p_email: 'mona@nile.example', p_password: 'typed' })
    expect(asked('rpc.fn_email_sync_now').map(c => c.value)).toEqual([{ p_kind: 'personal', p_mailbox: 'box1' }])
    expect(onSaved).toHaveBeenCalledTimes(1)
  })

  it('a refusal and a lost connection are told in the form', async () => {
    const { now, does, onSaved } = await form({ 'rpc.fn_email_save_imap': NO })
    await does(h => h.save())
    expect(now.is.err).toBe('Not allowed')
    expect(onSaved).not.toHaveBeenCalled()
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('no connection')))
    await does(h => h.runTest())
    expect(now.is.err).toBe('no connection')
    expect(now.is.busy).toBe('')
  })
})

describe('WhatsApp', () => {
  const MINE = { phone: '201001234567', verified_at: '2026-12-01', alerts: {} }

  it('a phone is unlinked after a question; a refusal leaves it linked', async () => {
    const { now, does, answers, asked } = await screen(() => useWhatsApp({ myId: 'me', status: null, flash }), {
      ...{ user_whatsapp: MINE, 'rpc.fn_wa_unlink': NO },
    })
    asks.confirm.mockReturnValueOnce(false)
    await does(h => h.unlink())
    expect(asked('rpc.fn_wa_unlink')).toHaveLength(0)
    await does(h => h.unlink())
    expect(now.is.mine?.phone).toBe(MINE.phone)
    expect(said()).toEqual(['Not allowed', false])
    answers['rpc.fn_wa_unlink'] = null
    await does(h => h.unlink())
    expect(now.is.mine).toBeNull()
  })

  it('a code that was asked for can be cancelled; a refused one is told', async () => {
    const { now, does, answers } = await screen(() => useWhatsApp({ myId: 'me', status: null, flash }), {
      'rpc.fn_wa_link_start': NO,
    })
    await does(h => h.start())
    expect(now.is.pending).toBeNull()
    answers['rpc.fn_wa_link_start'] = { code: '012345', phone: '2010' }
    await does(h => h.start())
    expect(now.is.pending?.code).toBe('012345')
    await does(h => h.cancel())
    expect(now.is.pending).toBeNull()
  })

  it('files open in a new window, and the status is not ready without an answer', async () => {
    const { does, answers } = await screen(() => useWhatsAppMessages({ flash }), {
      'storage.createSignedUrl': { signedUrl: 'https://files/photo' },
    })
    await does(h => h.openFile('p'))
    expect(opened).toHaveBeenCalledWith('https://files/photo', '_blank', 'noopener')
    answers['storage.createSignedUrl'] = NO
    await does(h => h.openFile('p'))
    expect(said()).toEqual(['This file cannot be opened', false])
    answering({}, 500)
    const { now } = await screen(useWaStatus, {})
    expect(now.is.status).toEqual({ ready: false, number: null })
  })
})

describe('WeCom', () => {
  const TALK = { id: 'c1', organization_id: 'nile' } as Conversation
  const chat = (given: Record<string, unknown> = {}) =>
    screen(() => useChat(TALK, async () => {}, flash), { wa_messages: [], ...given })
  const photo = new File(['x'], 'cargo photo (1).jpg', { type: 'image/jpeg' })

  it('sends a file under a safe name, and nothing when it cannot be stored', async () => {
    const asked = answering({ ok: true })
    const { does, last, answers } = await chat()
    expect(await does(h => h.sendFile(photo))).toBe(true)
    const [path] = last('storage', 'upload') as [string]
    expect(path).toMatch(/^nile\/outbox\/me\/\d+-cargo_photo_1_\.jpg$/)
    expect(JSON.parse(String(asked.mock.lastCall?.[1]?.body))).toEqual({
      ...{ contact: 'c1', path, name: 'cargo photo (1).jpg', mime: 'image/jpeg' },
    })
    answers['storage.upload'] = NO
    expect(await does(h => h.sendFile(photo))).toBe(false)
    expect(await does(h => h.sendFile(new File([], 'empty')))).toBe(false)
    expect(said()).toEqual(['A file can have up to 16 MB', false])
    expect(asked).toHaveBeenCalledTimes(1)
  })

  it('a message without a connection is told as not sent', async () => {
    vi.stubGlobal('fetch', async () => Promise.reject(new Error('no connection')))
    const { does } = await chat()
    expect(await does(h => h.sendText('Hello'))).toBe(false)
    expect(said()).toEqual(['no connection', false])
  })

  it('opens a file, and says that the conversations cannot be read', async () => {
    const { does, answers } = await chat({ 'storage.createSignedUrl': { signedUrl: 'https://files/x' } })
    await does(h => h.openFile('x'))
    expect(opened).toHaveBeenCalledTimes(1)
    answers['storage.createSignedUrl'] = NO
    await does(h => h.openFile('x'))
    expect(said()).toEqual(['This file cannot be opened', false])
    const list = await screen(() => useConversations(), { 'rpc.fn_wecom_conversations': NO })
    expect(list.now.is).toMatchObject({ list: null, why: 'The conversations cannot be read now' })
    list.answers['rpc.fn_wecom_conversations'] = []
    await list.does(h => h.reload())
    expect(list.now.is).toMatchObject({ list: [], why: '' })
  })
})
