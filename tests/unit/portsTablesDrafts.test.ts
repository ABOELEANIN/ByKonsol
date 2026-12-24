// @vitest-environment jsdom
// The port picker, the headings of a table that are dragged and widened, and the order editor.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useOrderDraft } from '@/features/orders/hooks/useOrderDraft'
import { markMissing } from '@/features/orders/lib/itemRules'
import type { Order, Party } from '@/features/orders/lib/ordersShared'
import type { Pref } from '@/shared/lib/tableLayout'
import { bindHeader, headerCells, snapshot } from '@/shared/ui/table/headerEvents'
import { fakeDb } from './support/fakeDb'
import { screenOf } from './support/hook'
import { partOf } from './support/part'

const { client } = vi.hoisted(() => ({ client: { db: {} as object } }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => client.db }))
import PortPicker from '@/shared/ui/PortPicker'

let server: ReturnType<typeof fakeDb>
const NO = { error: { message: 'Not allowed' } }

describe('the port picker', () => {
  const PORT = { seaport: true, airport: false, dryport: true, country: 'EG', country_name: 'Egypt' }
  const PORTS = [
    { ...PORT, code: 'EGALY', name: 'Alexandria' },
    { ...PORT, code: 'EGAKH', name: 'Akhmim', seaport: false, dryport: false, country_name: '' },
  ]
  type Props = Parameters<typeof PortPicker>[0]
  const onChange = vi.fn()
  let page: Awaited<ReturnType<typeof partOf<Props>>>
  async function open(value: string, answer: unknown = PORTS) {
    server = fakeDb({ 'rpc.fn_unlocode_search': answer })
    client.db = server.db
    onChange.mockClear()
    page = await partOf<Props>(PortPicker, { value, onChange })
  }
  afterEach(() => page.leave())
  const search = async (words: string) => {
    await page.type(words)
    await act(() => new Promise(done => setTimeout(done, 280)))
  }

  it('shows the name of a chosen code; it can be changed or cleared', async () => {
    await open('EGALY')
    expect(page.text()).toContain('EGALY · Alexandria (Egypt)')
    await page.press('Change')
    await search('akh')
    expect(page.text()).toContain('SEA · DRY')
    await page.press('EGAKHAkhmim EG')
    expect(onChange).toHaveBeenLastCalledWith('EGAKH')
    expect(page.text()).toContain('EGAKH · Akhmim (EG)')
    await page.press('×')
    expect(onChange).toHaveBeenLastCalledWith('')
  })

  it('a code that is not in the list stays visible as it is', async () => {
    await open('XXOLD')
    expect(page.text()).toContain('XXOLD')
    await page.show({ value: '', onChange })
    expect(page.text()).toBe('')
  })

  it('tells nothing found from a search without an answer, and asks only from two letters on', async () => {
    await open('', [])
    await search('a')
    expect(server.calls).toHaveLength(0)
    await search('zz')
    expect(page.text()).toContain('No matching port in UN/LOCODE')
    server.answers['rpc.fn_unlocode_search'] = NO
    await search('zzz')
    expect(page.text()).toContain('Not allowed')
  })

  it('words that were not picked do not stay in the box as if they were a port', async () => {
    await open('')
    await search('alex')
    expect(page.at.querySelectorAll('[role=option]')).toHaveLength(2)
    await act(
      async () => void page.at.querySelector('input')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })),
    )
    expect(page.at.querySelectorAll('[role=option]')).toHaveLength(2)
    await act(async () => void document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })))
    expect(page.at.querySelector('input')?.value).toBe('')
    expect(onChange).not.toHaveBeenCalled()
  })
})

describe('the headings of a table', () => {
  let pref: Pref | undefined
  let table: HTMLTableElement
  const labels = ['NO', 'NAME', 'DATE']
  /** Three columns of 100 pixels beside each other. */
  beforeEach(() => {
    pref = undefined
    document.body.innerHTML = `<table><thead><tr>${labels.map(l => `<th>${l}</th>`).join('')}</tr></thead></table>`
    table = document.querySelector('table')!
    const kit = {
      metaOf: () => ({ h: 't1', labels }),
      prefOf: () => pref,
      update: (_: string, to: (p: Pref) => Pref) => void (pref = to(pref || {})),
    }
    headerCells(table)?.forEach((th, i) => {
      th.getBoundingClientRect = () => ({ left: i * 100, right: i * 100 + 100, width: 100 }) as DOMRect
      bindHeader(th, kit)
    })
  })
  const cell = (i: number) => headerCells(table)![i]
  const point = (at: EventTarget, name: string, clientX = 0) =>
    at.dispatchEvent(new MouseEvent(name, { clientX, bubbles: true, cancelable: true }))
  const drag = (at: EventTarget, name: string, kept: Record<string, string>, clientX = 0) => {
    const dataTransfer = {
      ...{ types: Object.keys(kept), effectAllowed: '' },
      ...{ getData: (k: string) => kept[k] || '', setData: (k: string, v: string) => void (kept[k] = v) },
    }
    const event = Object.assign(new MouseEvent(name, { clientX, bubbles: true, cancelable: true }), { dataTransfer })
    at.dispatchEvent(event)
    return event
  }

  it('the edge widens a column, never below the least width, and the click after it does not sort', async () => {
    const sorts = vi.fn()
    cell(1).addEventListener('click', sorts)
    point(cell(1), 'pointermove', 197)
    expect(cell(1).hasAttribute('data-tk-edge')).toBe(true)
    expect(drag(cell(1), 'dragstart', {}).defaultPrevented).toBe(true)
    point(cell(1), 'pointerdown', 197)
    point(window, 'pointermove', 247)
    expect(pref?.widths).toEqual({ NO: 100, NAME: 150, DATE: 100 })
    point(window, 'pointermove', -500)
    expect(pref?.widths?.NAME).toBe(48)
    point(window, 'pointerup')
    point(cell(1), 'click')
    expect(sorts).not.toHaveBeenCalled()
    await new Promise(done => setTimeout(done, 1))
    point(cell(1), 'click')
    expect(sorts).toHaveBeenCalledTimes(1)
    point(window, 'pointermove', 900)
    expect(pref?.widths?.NAME).toBe(48)
  })

  it('the middle of a heading does not widen it', () => {
    point(cell(1), 'pointermove', 197)
    point(cell(1), 'pointermove', 150)
    expect(cell(1).hasAttribute('data-tk-edge')).toBe(false)
    point(cell(1), 'pointerdown', 150)
    point(window, 'pointermove', 300)
    expect(pref).toBeUndefined()
  })

  it('a heading is dropped before or after another one, by the half it is over', () => {
    const kept: Record<string, string> = {}
    drag(cell(0), 'dragstart', kept)
    expect(cell(0).hasAttribute('data-tk-dragging')).toBe(true)
    drag(cell(2), 'dragover', kept, 210)
    expect(cell(2).getAttribute('data-tk-drop')).toBe('l')
    drag(cell(2), 'dragleave', kept)
    drag(cell(2), 'dragover', kept, 290)
    drag(cell(2), 'drop', kept)
    drag(cell(0), 'dragend', kept)
    expect(pref?.order).toEqual(['NAME', 'DATE', 'NO'])
    expect(cell(2).hasAttribute('data-tk-drop')).toBe(false)
  })

  it('nothing else can be dropped: a file, another table, or the heading itself', () => {
    expect(drag(cell(1), 'dragover', { Files: 'x' }).defaultPrevented).toBe(false)
    drag(cell(1), 'drop', { Files: 'x' })
    drag(cell(1), 'drop', { 'text/x-byk-col': '{broken' })
    drag(cell(1), 'drop', { 'text/x-byk-col': '{"h":"t2","label":"NO"}' })
    drag(cell(1), 'drop', { 'text/x-byk-col': '{"h":"t1","label":"NAME"}' })
    expect(pref).toBeUndefined()
  })

  it('a table with joined headings is left alone; an unseen column gets the usual width', () => {
    cell(0).getBoundingClientRect = () => ({ width: 0 }) as DOMRect
    expect(snapshot(table, labels, { widths: { DATE: 70 } })).toEqual({ NO: 140, NAME: 100, DATE: 70 })
    cell(0).colSpan = 2
    expect(headerCells(table)).toBeNull()
    expect(headerCells(document.createElement('table'))).toBeNull()
  })
})

describe('the order editor', () => {
  const line = (line_no: number, item_code: string) => ({
    ...{ line_no, item_code, description_ar: '', description_en: 'Yarn', uom: 'KGM', qty: 2, hs_code: '' },
    unit_price: 1.5,
  })
  const ORDER = {
    ...{ id: 'o1', order_no: 'PO-1', order_date: '2026-12-01', stakeholder_id: 'p1', status: 'open' },
    ...{ incoterm: null, currency: null, notes: null, stakeholders: { name: 'Old name' } },
    lines: [line(2, 'B'), line(1, 'A')],
  } as unknown as Order
  const party = (id: string, key: string) => ({ id, key, name: `Party ${key}`, tax_id: '' }) as Party
  const lock = { open: vi.fn(), keep: vi.fn(), close: vi.fn() }
  const flash = vi.fn()
  const load = vi.fn()
  let screen: Awaited<ReturnType<typeof screenOf<ReturnType<typeof useOrderDraft>>>>
  async function editor(given: Record<string, unknown> = {}, isManager = true, parties = [party('p1', 'K1')]) {
    vi.resetAllMocks()
    lock.open.mockResolvedValue({})
    lock.keep.mockResolvedValue(true)
    server = fakeDb({ purchase_orders: ORDER, ...given })
    screen = await screenOf(() =>
      useOrderDraft({
        ...{ supabase: server.db as never, kind: 'PO', company: 'c1', flash, parties, headCols: [], lineCols: [] },
        ...{ isManager, lock: lock as never, load, setBusy: () => {} },
      }),
    )
  }
  afterEach(() => screen.leave())
  const saved = () => (server.last('rpc.fn_save_orders', 'call') as { p_orders: Record<string, unknown>[] }).p_orders[0]

  it('starts from the order as it is now, with its lines in order, and saves it once', async () => {
    await editor()
    await screen.does(h => h.startEdit({ ...ORDER, order_no: 'PO-OLD' }))
    expect(screen.now.is.draft).toMatchObject({ order_no: 'PO-1', lines: [{ line_no: 1 }, { line_no: 2 }] })
    expect(screen.now.is.partyText).toBe('Party K1 · K1')
    expect(screen.now.is.draftTotal).toBe(6)
    await screen.does(h => h.setLine(0, { qty: 4 }))
    await screen.does(h => h.removeLine(1))
    await screen.does(h => h.saveDraft())
    expect(saved()).toMatchObject({ id: 'o1', stakeholder_id: 'p1', lines: [{ item_code: 'A', qty: 4 }] })
    expect(flash).toHaveBeenLastCalledWith(expect.stringMatching(/PO-1 saved$/))
    expect(screen.now.is.draft).toBeNull()
    expect(lock.close).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('an organization that is not in the list keeps the name of the order', async () => {
    await editor({}, true, [])
    await screen.does(h => h.startEdit(ORDER))
    expect(screen.now.is.partyText).toBe('Old name')
  })

  it('says who is editing it, why it cannot be opened, and lets the order go again', async () => {
    await editor()
    lock.open.mockResolvedValue({ heldBy: 'Mona' })
    await screen.does(h => h.startEdit(ORDER))
    expect(flash).toHaveBeenLastCalledWith('Mona · Editing this order right now, try again later', false)
    lock.open.mockResolvedValue({ error: 'Down' })
    await screen.does(h => h.startEdit(ORDER))
    expect(flash).toHaveBeenLastCalledWith('Down', false)
    expect(lock.close).not.toHaveBeenCalled()
    lock.open.mockResolvedValue({})
    server.answers.purchase_orders = NO
    await screen.does(h => h.startEdit(ORDER))
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    server.answers.purchase_orders = null
    await screen.does(h => h.startEdit(ORDER))
    expect(flash).toHaveBeenLastCalledWith('You cannot change this order', false)
    expect(lock.close).toHaveBeenCalledTimes(2)
    expect(screen.now.is.draft).toBeNull()
  })

  it('a new order needs a picked organization and known codes; a refused save keeps the draft', async () => {
    await editor({ 'rpc.fn_save_orders': NO }, true, [party('', 'K2')])
    await screen.does(h => h.startNew())
    await screen.does(h => h.pickParty('Party'))
    await screen.does(h => h.saveDraft())
    expect(flash.mock.lastCall?.[0]).toMatch(/^Check: choose an external organization, order number, line 1$/)
    await screen.does(h => h.pickParty('Party K2 · K2'))
    await screen.does(h => h.setLine(0, line(1, 'NEW-1')))
    await screen.does(h => h.setDraft(d => d && { ...d, order_no: 'PO-9' }))
    markMissing('new-1', true)
    await screen.does(h => h.saveDraft())
    expect(flash.mock.lastCall?.[0]).toContain('Some codes are not in Goods & Services')
    markMissing('new-1', false)
    await screen.does(h => h.saveDraft())
    expect(saved()).toMatchObject({ partner_key: 'K2', stakeholder_id: undefined })
    expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
    expect(screen.now.is.draft?.order_no).toBe('PO-9')
    await screen.does(h => h.addLine())
    expect(screen.now.is.draft?.lines.map(l => l.line_no)).toEqual([1, 2])
  })

  it('nothing is saved after the order was taken over; a new organization waits for the manager', async () => {
    await editor({}, false)
    await screen.does(h => h.startEdit(ORDER))
    lock.keep.mockResolvedValue(false)
    await screen.does(h => h.saveDraft())
    expect(server.last('rpc.fn_save_orders', 'call')).toBeUndefined()
    lock.keep.mockResolvedValue(true)
    await screen.does(h => h.setNewParty({ name: 'Fresh', tax_id: '1', country: 'EG', category: 'VENDOR' }))
    await screen.does(h => h.saveDraft())
    expect(saved()).toMatchObject({ stakeholder: { name: 'Fresh' }, stakeholder_id: undefined })
    expect(flash.mock.lastCall?.[0]).toContain("waiting for the Logistics Manager's approval")
  })
})
