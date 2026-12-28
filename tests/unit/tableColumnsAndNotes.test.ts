// @vitest-environment jsdom
// The COLUMNS button on every table, the log of server errors, messages and e-mails in lists, notes on the workflow drawing,
// shipments of an e-mail, API integrations, the columns of a report, details of a service, and the steps of a shipment.
import { act, createElement, Fragment, type FunctionComponent } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: {} as object, path: '/orders' }))
const flash = vi.hoisted(() => vi.fn())
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('next/navigation', () => ({
  usePathname: () => now.path,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))
vi.mock('@/shared/ui/kit', async kit => ({ ...(await kit<object>()), useToast: () => ({ flash, node: null }) }))
import { useIntegrations } from '@/features/admin/components/integrations/useIntegrations'
import { CompareBar, ReplayBar, SelectionBar } from '@/features/flows/components/canvas/Bars'
import { useFlowNotes } from '@/features/flows/components/useFlowNotes'
import { ItemsFilters, ItemsHeader } from '@/features/items/components/list/ItemsTop'
import { ServicePart } from '@/features/items/components/setup/details/ServicePart'
import { useDetailsTab } from '@/features/items/components/setup/useDetailsTab'
import InboxList from '@/features/messaging/components/InboxList'
import { useInboxShipments } from '@/features/messaging/components/useInboxShipments'
import { MessagesPanel } from '@/features/messaging/components/whatsapp/MessagesPanel'
import ImportMapper from '@/features/orders/components/ImportMapper'
import { PhaseList } from '@/features/shipments/components/detail/PhaseList'
import { onRequestError } from '@/instrumentation'
import TableKit from '@/shared/ui/TableKit'

const NO = { error: { message: 'Not allowed' } }
let server: ReturnType<typeof fakeDb>
let page: { leave: () => Promise<unknown> } | null
const start = (answers: Record<string, unknown> = {}) => {
  server = fakeDb(answers)
  now.db = server.db
}
const wait = (ms: number) => act(async () => void (await new Promise(r => setTimeout(r, ms))))
/** The column settings are loaded when they are opened. */
const comes = async (at: Element, what: string) => {
  for (let i = 0; i < 100 && !at.querySelector(what); i++) await wait(50)
}
/** A part drawn with only the values that it reads. */
const draw = async (Part: unknown, props: object = {}) => {
  const p = await partOf(Part as FunctionComponent<object>, props)
  page = p
  await p.unfold()
  return p
}
/** A hook run with only the values that it reads. */
const run = async <T>(hook: () => T) => {
  const s = await screenOf(hook)
  page = s
  return s
}
const click = (el: Element | null | undefined) => act(async () => (el as HTMLElement).click())
const sent = (name: string) => server.calls.filter(c => c.on === `rpc.${name}`).map(c => c.value)
beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  page = null
  now.path = '/orders'
  start()
})
afterEach(async () => {
  await page?.leave()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('the COLUMNS button of a table', () => {
  const Page = ({ admin }: { admin?: boolean }) =>
    createElement(
      Fragment,
      null,
      createElement('div', { className: 'byk-main' }, [
        createElement('table', { key: 't' }, [
          createElement(
            'thead',
            { key: 'h' },
            createElement(
              'tr',
              null,
              ['A', 'B', 'C'].map(l => createElement('th', { key: l }, l)),
            ),
          ),
          createElement(
            'tbody',
            { key: 'b' },
            createElement(
              'tr',
              null,
              ['1', '2', '3'].map(l => createElement('td', { key: l }, l)),
            ),
          ),
        ]),
      ]),
      createElement(TableKit, { isSuperAdmin: admin }),
    )
  const point = (el: Element, type = 'pointermove') =>
    act(async () => void el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 5, clientY: 5 })))

  it('hides, moves and resets columns, for one person and for everyone', async () => {
    const p = await draw(Page, { admin: true })
    await wait(300)
    await point(p.at.querySelector('td') as Element)
    await p.press('⚙ COLUMNS')
    await comes(p.at, '[aria-label="Show A"]')
    const style = () => p.at.querySelector('style')?.textContent
    await click(p.at.querySelector('[aria-label="Show B"]'))
    expect(p.button('⚙ COLUMNS (2/3)')).toBeTruthy()
    expect(style()).toContain(':nth-child(2){display:none!important}')
    await click(p.at.querySelector('[aria-label="Show A"]'))
    expect(p.at.querySelector<HTMLInputElement>('[aria-label="Show C"]')?.disabled).toBe(true)
    await click(p.at.querySelector('[aria-label="Move C left"]'))
    const names = () => [...p.at.querySelectorAll('input[type=checkbox]')].map(b => b.getAttribute('aria-label'))
    expect(names()).toEqual(['Show A', 'Show C', 'Show B'])
    await click(p.at.querySelector('[aria-label="Move C right"]'))
    expect(names()).toEqual(['Show A', 'Show B', 'Show C'])
    await p.press('SET AS DEFAULT')
    await p.press('RESET TABLE')
    expect(p.button('⚙ COLUMNS · DEFAULT (1/3)')).toBeTruthy()
    expect(p.at.querySelector('[role=status]')?.textContent).toContain('Default saved')
    await p.press('CLEAR DEFAULT')
    expect(p.button('⚙ COLUMNS')).toBeTruthy()
    await p.press('RESET ALL USERS TO DEFAULT')
    await p.press('CANCEL')
    await p.press('RESET ALL USERS TO DEFAULT')
    await p.press('YES, RESET ALL')
    expect(p.at.querySelector('[role=status]')?.textContent).toContain('Reset done')
    await p.press('DONE')
    expect(p.button('DONE')).toBeUndefined()
    await act(async () => void window.dispatchEvent(new Event('scroll')))
    expect(p.button('⚙ COLUMNS')).toBeUndefined()
  })

  it('goes when the pointer leaves the table, and closes on a press elsewhere', async () => {
    const p = await draw(Page)
    await wait(300)
    const cell = p.at.querySelector('td') as Element
    await point(cell)
    await point(cell)
    await p.press('⚙ COLUMNS')
    await point(cell)
    expect(p.button('SET AS DEFAULT')).toBeUndefined()
    await point(document.body, 'pointerdown')
    expect(p.button('DONE')).toBeUndefined()
    await point(p.button('⚙ COLUMNS') as Element)
    await point(p.at)
    expect(p.button('⚙ COLUMNS')).toBeTruthy()
    await act(
      async () => void p.at.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 900, clientY: 900 })),
    )
    expect(p.button('⚙ COLUMNS')).toBeUndefined()
  })
})

describe('the log of server errors', () => {
  const at = { routerKind: 'App', routePath: '/x/[id]', routeType: 'route' }
  it('keeps the path without what was asked for, and never breaks the answer', async () => {
    const ask = vi.fn(async (..._: unknown[]) => new Response())
    vi.stubGlobal('fetch', ask)
    vi.stubEnv('NEXT_RUNTIME', 'edge')
    await onRequestError(new Error('x'), { path: '/x', method: 'GET' }, at)
    vi.stubEnv('NEXT_RUNTIME', 'nodejs')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '')
    await onRequestError(new Error('x'), { path: '/x', method: 'GET' }, at)
    expect(ask).not.toHaveBeenCalled()
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db')
    vi.stubEnv('SUPABASE_SECRET_KEY', '')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'k')
    await onRequestError(
      Object.assign(new Error('Broken'), { digest: 7 }),
      { path: '/x/1?secret=2', method: 'GET' },
      at,
    )
    ask.mockRejectedValueOnce(new Error('offline'))
    await onRequestError(null, { path: '', method: '' }, { routerKind: '', routePath: '', routeType: '' })
    const rows = ask.mock.calls.map(c => JSON.parse((c[1] as { body: string }).body))
    expect(rows[0]).toEqual({
      path: '/x/1',
      method: 'GET',
      route: '/x/[id]',
      route_type: 'route',
      message: 'Broken',
      digest: '7',
    })
    expect(rows[1]).toEqual({ path: '', method: '', route: '', route_type: '', message: '', digest: null })
  })
})

describe('messages in a list', () => {
  it('WhatsApp: who, which way, which shipment, and the file', async () => {
    const msg = { created_at: '2026-01-01T00:00:00Z', phone: '201001234567', status: 'waiting_setup' }
    const msgs = [
      {
        ...msg,
        id: '1',
        direction: 'in',
        body: 'Hello',
        shipment_id: 's1',
        shipments: { reference: 'IM-1' },
        users: { full_name: 'Mona' },
      },
      {
        ...msg,
        id: '2',
        direction: 'out',
        body: 'Bye',
        shipment_id: 's2',
        media_path: 'f/1',
        media_name: 'bl.pdf',
        status: 'odd',
      },
      { ...msg, id: '3', direction: 'out', body: 'Third', status: 'sent' },
    ]
    const onFile = vi.fn()
    const p = await draw(MessagesPanel, { msgs, whose: 'MY ', onFile })
    expect(p.text()).toMatch(/← INMonaIM-1Hello.*WAITING SETUP.*OUT →.*openBye bl.pdfODD.*—Third/)
    await p.press('bl.pdf')
    expect(onFile).toHaveBeenCalledWith('f/1')
    await p.type('zzz', 'input')
    expect(p.text()).toContain('NOTHING MATCHES')
    await p.show({ msgs: [], whose: '', onFile })
    expect(p.text()).toContain('NO WHATSAPP MESSAGES YET')
  })

  it('e-mail: the assistant, the mailbox and the folder of a conversation', async () => {
    const threads = [
      {
        id: 't1',
        subject: null,
        from_address: null,
        message_count: 3,
        has_attachments: true,
        snippet: 'Hi',
        mailbox_id: 'b1',
        folder_id: 'f1',
      },
      { id: 't2', subject: 'Offer', from_address: 'a@b.c', message_count: 1, is_read: true, mailbox_id: 'b2' },
      { id: 't3', subject: 'Plain', from_address: 'x@b.c', message_count: 1, is_read: true, mailbox_id: 'none' },
    ]
    const calls = { setDropOn: vi.fn(), setDragging: vi.fn(), openThread: vi.fn(), load: vi.fn() }
    const m = {
      ...{
        scope: 'all',
        filter: 'all',
        folder: 'sent',
        loading: false,
        q: '',
        listWhy: '',
        open: { id: 't2' },
        shown: threads,
      },
      agents: new Map([
        ['t1', { id: 'a1', status: 'WAITING_REPLY', shipment_id: 's1' }],
        ['t2', { id: 'a2', status: 'NEEDS_YOU', shipment_id: 's2' }],
      ]),
      pending: new Map([['a1', { id: 'm' }]]),
      refs: new Map([['s1', 'IM-1']]),
      folders: [{ id: 'f1', name: 'Claims' }],
      boxes: [
        { id: 'b1', kind: 'personal' },
        { id: 'b2', kind: 'function', email_address: 'docs@b.c' },
      ],
      ...calls,
    }
    const p = await draw(InboxList, { m })
    const rows = () => [...p.at.querySelectorAll('button')].map(b => b.textContent)
    expect(rows()[0]).toMatch(/—.*\(no subject\) \(3\) Hi.*FOLLOW-UP NEEDS OK IM-1.*CLAIMS/)
    expect(rows()[1]).toMatch(/Offer.*SHIPMENT/)
    await click(p.at.querySelector('button'))
    const data = { setData: vi.fn(), effectAllowed: '' }
    const drag = (type: string) =>
      act(
        async () =>
          void p.at
            .querySelector('button')
            ?.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), { dataTransfer: data })),
      )
    await drag('dragstart')
    await drag('dragend')
    expect([data.setData.mock.calls[0], calls.openThread.mock.calls[0][0].id]).toEqual([
      ['text/x-byk-thread', 't1'],
      't1',
    ])
    expect(calls.setDragging.mock.lastCall).toEqual([null])
    await p.show({ m: { ...m, shown: [], folder: 'inbox' } })
    expect(rows()).toEqual([])
    await p.show({ m: { ...m, shown: [], listWhy: 'No connection' } })
    expect(p.at.querySelector('[role=alert]')?.textContent).toContain('No connection')
    await p.show({ m: { ...m, loading: true } })
    expect(p.text()).toContain('Loading…')
  })
})

describe('the shipments of an e-mail', () => {
  const thread = { id: 't1' }
  const hook = (toast: () => void, setLinked: () => void, open: object | null = thread) => {
    const props = { supabase: server.db, toast, open, setLinked } as unknown as Parameters<typeof useInboxShipments>[0]
    return run(() => useInboxShipments(props))
  }

  it('are read, searched, linked and unlinked', async () => {
    start({
      shipment_email_links: [
        { id: 'l1', shipment_id: 's1' },
        { id: 'l2', shipment_id: 's2' },
      ],
      shipments: [{ id: 's1', reference: 'IM-1' }],
      'rpc.fn_email_unlink_shipment': 1,
      v_shipments: [{ id: 's1', reference: 'IM-1' }],
    })
    const toast = vi.fn()
    let linked = new Set(['t1'])
    const setLinked = vi.fn((f: (s: Set<string>) => Set<string>) => void (linked = f(linked)))
    const s = await hook(toast, setLinked as never)
    await s.does(h => h.showShipments('t1'))
    expect(s.now.is.shipLinks.map(l => l.reference)).toEqual(['IM-1', 'Shipment'])
    await s.does(h => h.setShipPick({ q: 'IM,(', found: null }))
    await wait(300)
    expect(s.now.is.shipPick?.found).toHaveLength(1)
    await s.does(h => h.linkShipment('s3'))
    expect(sent('fn_email_link_shipments')).toEqual([{ p_thread: 't1', p_shipments: ['s3'] }])
    await s.does(h => h.unlinkShipment('nothing'))
    await s.does(h => h.unlinkShipment('l1'))
    expect([s.now.is.shipLinks.map(l => l.id), linked.size]).toEqual([['l2'], 1])
    await s.does(h => h.unlinkShipment('l2'))
    expect(linked.size).toBe(0)
  })

  it('a refusal is told; an answer for the e-mail before does not land under this one', async () => {
    start({
      shipment_email_links: [{ id: 'l1', shipment_id: 's1' }],
      shipments: [{ id: 's1', reference: 'IM-1' }],
      'rpc.fn_email_link_shipments': NO,
    })
    const toast = vi.fn()
    const s = await hook(toast, vi.fn())
    await s.does(h => h.showShipments('t1'))
    await s.does(h => h.linkShipment('s3'))
    await s.does(h => h.unlinkShipment('l1'))
    expect(toast.mock.calls).toEqual([
      ['Not allowed', 'error'],
      ['Only the person who linked it, or an admin, can unlink this', 'error'],
    ])
    server.answers['rpc.fn_email_link_shipments'] = 1
    server.answers.shipment_email_links = []
    await s.does(h => h.showShipments('t2'))
    const reads = server.calls.filter(c => c.on === 'shipment_email_links').length
    await s.does(h => h.linkShipment('s3')) // asked for t1
    expect(server.calls.filter(c => c.on === 'shipment_email_links')).toHaveLength(reads)
    server.answers.shipment_email_links = NO
    await s.does(h => h.showShipments('t1'))
    expect(toast).toHaveBeenLastCalledWith('Not allowed', 'error')
    server.answers.v_shipments = NO
    await s.does(h => h.setShipPick({ q: '', found: null }))
    await wait(300)
    expect(s.now.is.shipPick).toMatchObject({ found: null, why: 'Not allowed' })
    await s.leave()
    const none = await hook(toast, vi.fn(), null)
    await none.does(h => Promise.all([h.linkShipment('s'), h.unlinkShipment('l')]))
    expect(sent('fn_email_unlink_shipment')).toHaveLength(1)
  })
})

describe('notes on the drawing of a workflow', () => {
  const note = { id: 'n1', text: 'Old' }
  const hook = (more: object = {}) => {
    const props = {
      ...{
        supabase: server.db,
        templateId: 'w1',
        ro: false,
        flash,
        load: vi.fn(async () => {}),
        checkpoint: vi.fn(async () => {}),
      },
      ...{
        setNotes: vi.fn((f: (as: object[]) => object[]) => f([note, { id: 'n2' }])),
        centre: () => ({ x: 500, y: 300 }),
        ...more,
      },
    }
    return run(() => useFlowNotes(props as unknown as Parameters<typeof useFlowNotes>[0]))
  }

  it('a new one opens; saving one does not close another', async () => {
    start({ 'workflow_annotations.insert': { id: 'n9' }, 'workflow_annotations.update': [{ id: 'n1' }] })
    const s = await hook()
    await s.does(h => h.addNote())
    expect(server.last('workflow_annotations', 'insert')).toMatchObject({ pos_x: 390, pos_y: 260, kind: 'NOTE' })
    expect(s.now.is.noteEdit).toBe('n9')
    await s.does(h => h.saveNote(note as never, { text: 'New' }))
    expect(s.now.is.noteEdit).toBe('n9')
    await s.does(h => h.setNoteEdit('n1'))
    await s.does(h => h.saveNote(note as never, { text: 'Old' }))
    expect(s.now.is.noteEdit).toBeNull()
  })

  it('words that were not saved stay in their box', async () => {
    start({ 'workflow_annotations.insert': NO, 'workflow_annotations.update': NO })
    const s = await hook()
    await s.does(h => h.addNote(1, 2))
    await s.does(h => h.setNoteEdit('n1'))
    await s.does(h => h.saveNote(note as never, { text: 'New' }))
    expect([s.now.is.noteEdit, flash.mock.calls.length]).toEqual(['n1', 2])
    await s.leave()
    start({})
    const none = await hook()
    await none.does(h => h.addNote(1, 2))
    expect(none.now.is.noteEdit).toBeNull()
    await none.leave()
    const read = await hook({ ro: true })
    await read.does(h => h.addNote())
    await read.does(h => h.saveNote(note as never, { text: 'x' }))
    expect(flash).toHaveBeenLastCalledWith('View only', false)
  })
})

describe('the bars above the drawing', () => {
  it('chosen boxes, a run that is replayed, and a comparison', async () => {
    const calls = Object.fromEntries(
      ['setSel', 'copySel', 'duplicate', 'selectBranch', 'groupSel', 'deleteSel'].map(k => [k, vi.fn()]),
    )
    const p = await draw(SelectionBar, { m: { accent: '#fff', sel: new Set(['a', 'b']), ro: false, ...calls } })
    for (const b of ['COPY', 'DUPLICATE', 'SELECT WHAT FOLLOWS', 'PUT IN FOLDER', 'DELETE', 'CLEAR']) await p.press(b)
    expect(Object.values(calls).map(f => f.mock.calls.length)).toEqual([1, 1, 1, 1, 1, 1])
    await p.leave()
    const m = {
      rmap: { flow: { n1: { status: 'ACTIVE' }, n2: { status: 'DONE' } } },
      nodeById: () => ({ kind: 'TASK' }),
      ...{ setPicker: vi.fn(), exitReplay: vi.fn(), setInspect: vi.fn() },
    }
    const replay = { flow_status: 'RUNNING', is_test: true, reference: 'IM-1', done: 1, total: 4 }
    const bar = await draw(ReplayBar, { m, replay })
    expect(bar.text()).toMatch(/Test run IM-1.*1 of 4 boxes.*updating live.*click the blue box/)
    await bar.press('CHANGE RUN')
    await bar.press('EXIT REPLAY')
    expect([m.setPicker, m.exitReplay, m.setInspect].map(f => f.mock.calls.length)).toEqual([1, 1, 1])
    await bar.show({ m, replay: { ...replay, flow_status: 'ODD', is_test: false } })
    expect(bar.text()).toMatch(/^Run IM-1ODD/)
    await bar.show({ m, replay: { ...replay, flow_status: null } })
    await bar.leave()
    const diff = {
      label: 'v1',
      marks: { a: 'ADDED', b: 'CHANGED', c: 'ADDED' },
      removed: ['1', '2', '3', '4'],
      arrowsAdded: 2,
      arrowsRemoved: 1,
    }
    const onClose = vi.fn()
    const cmp = await draw(CompareBar, { diff, onClose })
    expect(cmp.text()).toMatch(/2 new·1 changed·4 removed \(1, 2, 3…\)·arrows \+2 −1/)
    await cmp.press('CLOSE')
    await cmp.show({ diff: { ...diff, removed: ['1'] }, onClose })
    expect(cmp.text()).toContain('1 removed (1)')
    await cmp.show({ diff: { ...diff, removed: [] }, onClose })
    expect(cmp.text()).toContain('0 removed·')
  })
})

describe('API integrations', () => {
  const api = (answers: Record<string, unknown>) => {
    const ask = vi.fn(async (url: string, _init: { body: string }) => {
      const a = answers[url]
      if (a instanceof Error) throw a
      return a instanceof Response ? a : new Response(JSON.stringify(a ?? {}))
    })
    vi.stubGlobal('fetch', ask)
    return ask
  }
  const weather = { code: 'W', provider_name: 'Weather', category: 'B', commercial_use_allowed: 'NO' }
  const provider = weather as unknown as Parameters<ReturnType<typeof useIntegrations>['setEnabled']>[0]

  it('are searched, switched, tested and synchronised', async () => {
    start({
      'rpc.fn_intel_providers': [weather, { ...weather, code: 'A', category: 'A' }],
      'rpc.fn_intel_provider': { ...weather, jobs: [] },
      'rpc.fn_intel_all_get': false,
    })
    const ask = api({
      '/api/intel/test': { ok: true, detail: 'Answers' },
      '/api/intel/admin': { ok: true, configured: 1, checked: 2 },
      '/api/intel/sync': { results: [{ ok: true, fetched: 3, inserted: 2, updated: 1 }] },
    })
    vi.stubGlobal('confirm', () => true)
    const s = await run(() => useIntegrations())
    expect([s.now.is.categories, s.now.is.allOn]).toEqual([['A', 'B'], false])
    await s.does(h => h.jobSet('j', { on: true })) // nothing is open
    await s.does(h => h.openProvider('W'))
    await s.does(h => h.testConn('W'))
    await s.does(h => h.setEnabled(provider, true))
    await s.does(h => h.setEnabled(provider, false))
    await s.does(h => h.setTab('MONITORING'))
    await s.does(h => h.setAll(true))
    await s.does(h => h.setAll(false))
    await s.does(h => h.jobSet('j', { on: false }))
    await s.does(h => h.syncNow('j'))
    await s.does(h => h.checkCreds())
    expect(flash.mock.calls.map(c => c[0])).toEqual([
      ...['W: Answers', 'Weather switched on', 'Weather switched off', 'All APIs switched on', 'All APIs switched off'],
      ...['j: 3 fetched, 2 new, 1 updated', '1 of 2 credential variables are set on the server'],
    ])
    expect(JSON.parse(ask.mock.calls.filter(c => c[0].endsWith('admin'))[1][1].body)).toMatchObject({ override: true })
    expect(sent('fn_intel_provider')).toHaveLength(6)
    await s.does(h => h.setTab('DATA'))
    await s.does(h => {
      h.setBox('1, 2 3,4')
      h.setSince('2026-01-01')
      h.setDq('a b')
    })
    await s.does(h => h.loadData())
    expect(sent('fn_intel_search').at(-1)).toMatchObject({
      p_min_lat: 1,
      p_max_lon: 4,
      p_q: 'a b',
      p_since: '2026-01-01T00:00:00.000Z',
    })
    expect(s.now.is.exportUrl('data', 'csv')).toBe('/api/intel/export?what=data&format=csv&q=a%20b')
  })

  it('a window that was closed meanwhile stays closed, and refusals are told', async () => {
    start({ 'rpc.fn_intel_provider': { ...weather, jobs: [] } })
    let answer = (_: Response) => {}
    vi.stubGlobal('fetch', () => new Promise<Response>(r => (answer = r)))
    const s = await run(() => useIntegrations())
    await s.does(h => h.openProvider('W'))
    let test: Promise<void> | undefined
    await s.does(h => void (test = h.testConn('W')))
    await s.does(h => h.setOpen(null))
    await act(async () => {
      answer(new Response('{"ok":true}'))
      await test
    })
    expect(s.now.is.open).toBeNull()
    api({
      '/api/intel/test': new Response('no', { status: 500 }),
      '/api/intel/admin': new Error('offline'),
      '/api/intel/sync': { results: [{ ok: false, error: 'Limit' }] },
    })
    vi.stubGlobal('confirm', () => false)
    for (const name of ['providers', 'provider', 'monitor', 'search', 'all_get'])
      server.answers[`rpc.fn_intel_${name}`] = NO
    flash.mockClear()
    await s.does(h => h.testConn('W'))
    await s.does(h => h.setEnabled(provider, true))
    await s.does(h => h.setAll(true))
    await s.does(h => h.syncNow('j'))
    await s.does(h => h.openProvider('W'))
    await s.does(h => h.setTab('DATA'))
    expect(flash.mock.calls.map(c => c[0])).toEqual([
      ...['Failed (500)', 'Not allowed', 'offline', 'j: Limit', 'Not allowed', 'Not allowed', 'Not allowed'],
    ])
    expect(s.now.is.why).toEqual({ list: 'Not allowed', monitor: 'Not allowed' })
    await s.leave()
    page = await run(() => useIntegrations())
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  })
})

describe('goods and services', () => {
  it('the top of the list follows who looks at it', async () => {
    const calls = {
      chooseCompany: vi.fn(),
      chooseType: vi.fn(),
      chooseStatus: vi.fn(),
      setQ: vi.fn(),
      open: vi.fn(),
      columnsChanged: vi.fn(),
    }
    const meta = {
      organization_name: 'North',
      companies: [{ tenant_id: 't1', name: 'North' }],
      types: [{ code: 'Y', name: 'Yarn' }],
      can_write: true,
    }
    const m = {
      isPlatformAdmin: true,
      allView: true,
      company: '',
      meta,
      canAdd: true,
      q: '',
      type: '',
      status: '',
      loading: false,
      total: 1,
      ...calls,
    }
    const p = await draw(ItemsHeader, { m })
    expect(p.text()).toContain('ALL ORGANIZATIONS')
    await p.press('+ NEW GOODS/SERVICE')
    expect(calls.open).toHaveBeenCalledWith(null)
    await p.show({ m: { ...m, isPlatformAdmin: false, allView: false, canAdd: false } })
    expect(p.text()).toContain('NORTH')
    await p.show({ m: { ...m, isPlatformAdmin: true, allView: false, meta: null } })
    await p.leave()
    const f = await draw(ItemsFilters, { m })
    expect(f.text()).toMatch(/1 GOODS\/SERVICE$/)
    await f.type('yarn', 'input')
    expect(calls.setQ).toHaveBeenCalledWith('yarn')
    await f.show({ m: { ...m, allView: false, total: 2 } })
    expect(f.at.querySelectorAll('select')).toHaveLength(2)
    expect(f.text()).toMatch(/2 GOODS & SERVICES$/)
    await f.show({ m: { ...m, allView: false, meta: null, loading: true } })
    expect(f.text()).toContain('LOADING…')
  })

  it('a service is billed by a unit of time only when it has a duration', async () => {
    let sv: Record<string, unknown> | null = null
    const setSv = (x: unknown) => void (sv = typeof x === 'function' ? x(sv) : (x as typeof sv))
    const props = (w = true) => ({
      m: {
        sv,
        setSv,
        w,
        svcOpts: [
          { value: 't|r', label: 'Freight' },
          { value: '', label: '—' },
        ],
      },
    })
    const p = await draw(ServicePart, props())
    expect(p.text()).toContain('NOT USED FOR THIS GOODS/SERVICE')
    const tick = async (nth: number) => {
      await click(p.at.querySelectorAll('input[type=checkbox]')[nth])
      await p.show(props())
      await p.unfold()
    }
    const fill = async (field: string, value: string) => {
      await p.fill(field, value)
      await p.show(props())
    }
    await tick(0)
    await fill('SERVICE CODE', 't|r')
    expect(sv).toMatchObject({ svc_tenant_id: 't', svc_row_key: 'r', billing_basis: 'FIXED' })
    await fill('SERVICE CODE', '')
    await fill('DEFAULT DURATION', '2')
    await fill('DURATION UNIT', 'DAY')
    await fill('BILLING BASIS', 'HOURLY')
    await tick(1)
    await fill('BILLING PERIOD', 'YEAR')
    await fill('REVENUE ACCOUNT', '4000')
    await fill('EXPENSE ACCOUNT', '5000')
    expect(sv).toMatchObject({
      svc_row_key: '',
      duration_unit: 'DAY',
      billing_period: 'YEAR',
      revenue_account: '4000',
      expense_account: '5000',
    })
    await fill('DEFAULT DURATION', '')
    await tick(1)
    expect(sv).toMatchObject({ duration_unit: '', is_subscription: false, billing_period: '' })
    await tick(0)
    expect(sv).toBeNull()
  })

  it('details are saved whole; a half-filled line stops the save', async () => {
    const item = {
      item: { brand: 'B', stackable: false },
      ...{ type_kind: 'RAW', manfacture: { a: true, b: 2 }, customers: [{ partner_uid: 'p1', name: 'North' }] },
      ...{
        substitutes: [{ code: 'S1' }],
        packs: [
          { pack_code: 'BOX', qty_in_base: 5, stackable: false },
          { pack_code: 'BAG', qty_in_base: 1 },
        ],
      },
    }
    start({ 'rpc.fn_itemx_get': item, 'rpc.fn_itemx_save': item })
    const list = (more: object) => [
      { code: 'C', name: 'N', active: true, tax_code: 'T', name_en: 'V', currency: 'EGP', ...more },
      { active: false },
    ]
    const meta = {
      can_write: true,
      tax_codes: list({}),
      categories: list({}),
      price_lists: list({}),
      countries: list({}),
      routings: list({}),
      services: [{ tenant_id: 't', row_key: 'r', code: 'C', name: 'N', unit: 'H' }, { code: 'D' }],
    }
    const props = { meta, supabase: server.db, tenant: 't1', flash, initialItem: 'y1' } as unknown as Parameters<
      typeof useDetailsTab
    >[0]
    const s = await run(() => useDetailsTab(props))
    expect(s.now.is).toMatchObject({ code: 'Y1', kind: 'RAW', mf: { a: true, b: '2' }, sv: null })
    expect([s.now.is.taxOpts, s.now.is.catOpts].map(o => o.length)).toEqual([2, 2])
    expect(s.now.is.svcOpts[1].label).toBe('C · N · H')
    await s.does(h => h.upPack(1, { qty_in_base: '' }))
    await s.does(h => h.save())
    expect(flash).toHaveBeenLastCalledWith('A line is not finished: fill it in or remove it', false)
    await s.does(h => h.upPack(1, { qty_in_base: '3' }))
    await s.does(h => h.save())
    expect(sent('fn_itemx_save')[0]).toMatchObject({
      p_data: {
        manfacture: { b: '2' },
        customers: [{ partner_uid: 'p1' }],
        substitutes: [{ code: 'S1' }],
        packs: [{ pack_code: 'BOX' }, { qty_in_base: '3' }],
      },
    })
    expect(flash).toHaveBeenLastCalledWith('Goods/service details saved')
    await s.does(h => h.reloadFiles())
    server.answers['rpc.fn_itemx_save'] = NO
    await s.does(h => h.save())
    server.answers['rpc.fn_itemx_get'] = NO
    await s.does(h => h.setCode('Y2'))
    expect(s.now.is).toMatchObject({ failed: 'Not allowed', d: null })
    await s.does(h => h.setCode(''))
    expect(s.now.is.failed).toBe('')
  })
})

describe('matching the columns of a report', () => {
  const rows = [
    ['PO Number', 'Supplier', 'Item code', 'Description', 'Qty', 'UOM', 'Unit price', 'Currency', 'Order date'],
    ['1', 'North', 'A', 'Yarn', '5', 'KG', '2', 'USD', '2026-01-01'],
    ['2', 'North', 'B', 'Cloth', '5', 'QQQ', '2', 'USD', '2026-01-01'],
  ]
  const base = {
    open: true,
    rows,
    fileName: 'report.xlsx',
    kind: 'PO',
    company: 't1',
    uomCodes: ['KGM'],
    onClose: vi.fn(),
    onApply: vi.fn(),
    flash,
  }

  it('says what is still needed; checks the rows when all is there', async () => {
    const onAi = vi.fn()
    const p = await draw(ImportMapper, {
      ...base,
      rows: [
        ['a', 'b'],
        ['1', '2'],
      ],
      onAi,
      note: 'Read as text',
    })
    expect(p.text()).toMatch(/REPORT\.XLSX.*Read as text.*Still needed: /)
    await p.press('LET AI READ IT INSTEAD')
    expect(onAi).toHaveBeenCalled()
    await p.leave()
    const q = await draw(ImportMapper, base)
    expect(q.text()).toContain('Pick a portal UOM for: QQQ.')
    expect(q.button('LET AI READ IT INSTEAD')).toBeUndefined()
  })
})

describe('the steps of a shipment', () => {
  const phase = (id: string, position: number) => ({ id, name: `Phase ${id}`, position })
  const step = (id: string, status: string, more: object) => ({
    id,
    status,
    steps: { name: `Step ${id}`, position: 1, tool_type: null, ...more },
  })
  const m = {
    ...{ id: 's1', reference: 'IM-1', color: '#fff', canSkip: true },
    tools: [{ code: 'MAP', status: 'ACTIVE', kind: 'LINK', name: 'Track', icon: '◈', url: 'https://t', color: '#fff' }],
  }

  it('stand under their phases, with their tool and time', async () => {
    const steps = [
      step('b', 'ODD', { phases: phase('2', 2), is_external: true, sla_hours: 24 }),
      step('a', 'COMPLETED', { phases: phase('1', 1), tool_type: 'MAP' }),
      step('c', 'PENDING', { phases: phase('1', 1), position: 2 }),
      step('d', 'PENDING', { phases: null }),
    ]
    const p = await draw(PhaseList, { steps, m })
    expect(p.text()).toMatch(/01Phase 11\/2.*Step a.*Track.*Step c.*02Phase 20\/1.*Step bEXT24h/)
    expect(p.at.querySelector('a[target=_blank]')).toBeTruthy()
    expect(p.text()).not.toContain('Step d')
    await p.show({ steps: [], m })
    expect(p.text()).toContain('NO WORKFLOW STEPS')
    await p.show({ steps: null, m })
    expect(p.at.querySelector('[role=alert]')).not.toBeNull()
  })
})
