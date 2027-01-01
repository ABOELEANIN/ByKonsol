// @vitest-environment jsdom
// What keeps its way back (workflow, website), what is searched and paged (register), and the zones page.
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_CONTENT } from '@/components/landing/content'
import { useFlowUndo } from '@/features/flows/components/useFlowUndo'
import { useWebsiteEditor } from '@/features/platform/hooks/useWebsiteEditor'
import type { Rep, ReportArgs } from '@/features/reports/data/reports'
import { useRegister } from '@/features/reports/hooks/useRegister'
import { useZones } from '@/features/zones/hooks/useZones'
import type { Period } from '@/features/zones/lib/zones'
import type { Db } from '@/infra/supabase/types'
import { downloadCsv } from '@/shared/lib/download'
import { fakeDb, type Call } from './support/fakeDb'
import { screenOf } from './support/hook'

const backend = vi.hoisted(() => ({ is: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => backend.is }))
vi.mock('@/shared/lib/download', () => ({ downloadCsv: vi.fn() }))

const NO = { error: { message: 'Not allowed' } }
let server: ReturnType<typeof fakeDb>
let screen: { leave: () => Promise<unknown> }
const flash = vi.fn()
const onSwapped = vi.fn()
beforeEach(() => {
  server = fakeDb()
  backend.is = server.db
  localStorage.clear()
  flash.mockClear()
  onSwapped.mockClear()
  vi.mocked(downloadCsv).mockClear()
})
afterEach(async () => {
  await screen.leave()
  vi.restoreAllMocks()
})
const kept = async <T>(opened: Promise<T & typeof screen>) => {
  const s = await opened
  screen = s
  return s
}

const undo = (ro = false) => {
  let n = 0
  server.answers['rpc.fn_flow_snapshot'] = () => ({ draft: ++n })
  const db = server.db as unknown as Db
  const load = async () => {}
  return kept(screenOf(() => useFlowUndo({ supabase: db, templateId: 't1', ro, flash, load, onSwapped })))
}
const fine = async () => ({ data: 7, error: null })
const refused = async () => ({ data: null, error: { message: 'Not allowed' } })

it('a change of a workflow can be undone and done again', async () => {
  const s = await undo()
  expect(await s.does(h => h.run(fine, 'Added'))).toBe(7)
  expect([s.now.is.undoCount, s.now.is.redoCount]).toEqual([1, 0])
  await s.does(h => h.undo())
  expect(server.last('rpc.fn_flow_load', 'call')).toMatchObject({ p_snap: { draft: 1 }, p_summary: 'undid a change' })
  expect([s.now.is.undoCount, s.now.is.redoCount]).toEqual([0, 1])
  await s.does(h => h.redo())
  expect(server.last('rpc.fn_flow_load', 'call')).toMatchObject({ p_snap: { draft: 2 }, p_summary: 'redid a change' })
  expect(onSwapped).toHaveBeenCalledTimes(2)
  await s.does(h => h.forget())
  expect(s.now.is.undoCount).toBe(0)
})

it('a refused change takes away its own way back and not the one before it', async () => {
  const s = await undo()
  await s.does(h => h.run(fine))
  await s.does(h => h.run(refused))
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  expect(s.now.is.undoCount).toBe(1)
  server.answers['rpc.fn_flow_snapshot'] = NO
  await s.does(h => h.run(refused))
  expect(s.now.is.undoCount).toBe(1)
  server.answers['rpc.fn_flow_load'] = NO
  await s.does(h => h.undo())
  expect(s.now.is.undoCount).toBe(1)
})

it('somebody who only looks changes nothing', async () => {
  const s = await undo(true)
  const change = vi.fn(fine)
  await s.does(h => h.run(change))
  await s.does(h => h.undo())
  expect(change).not.toHaveBeenCalled()
  expect(flash).toHaveBeenCalledWith('View only: someone else is editing this workflow', false)
})

const T1 = '2026-12-24T08:00:00Z'
const page = (name: string) => ({ ...DEFAULT_CONTENT, footer: { note: name } })
const website = (at: string | null = T1) => kept(screenOf(() => useWebsiteEditor(page('OLD'), at, 'Mona')))
const DRAFT = 'byk-landing-draft'

it('the website editor starts from what is live now and brings back the draft of that version only', async () => {
  server.answers.site_content = { content: page('LIVE'), updated_at: '2026-12-24T09:00:00Z' }
  localStorage.setItem(DRAFT, JSON.stringify({ base: T1, c: page('STALE') }))
  const s = await website()
  expect(s.now.is.c.footer.note).toBe('LIVE')
  expect(s.now.is.dirty).toBe(false)
  await s.leave()
  localStorage.setItem(DRAFT, JSON.stringify({ base: '2026-12-24T09:00:00Z', c: page('MINE') }))
  const again = await website()
  expect(again.now.is.c.footer.note).toBe('MINE')
  expect(again.now.is.dirty).toBe(true)
  expect(again.now.is.note?.text).toContain('Your unpublished changes')
})

it('publishing asks before it replaces a newer version, and tells when it was refused', async () => {
  server.answers.site_content = { content: page('OLD'), updated_at: T1 }
  server.answers['rpc.fn_publish_site'] = '2026-12-24T10:00:00Z'
  const s = await website()
  await s.does(h => h.set(() => page('NEW')))
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(false)
  server.answers.site_content = { updated_at: '2026-12-24T09:30:00Z' }
  await s.does(h => h.publish())
  expect(ask).toHaveBeenCalledTimes(1)
  expect(server.last('rpc.fn_publish_site', 'call')).toBeUndefined()
  server.answers.site_content = NO
  await s.does(h => h.publish())
  expect(s.now.is.note).toEqual({ text: 'Not published: Not allowed', ok: false })
  server.answers.site_content = { updated_at: T1 }
  await s.does(h => h.publish())
  expect(server.last('rpc.fn_publish_site', 'call')).toMatchObject({ p_key: 'landing', p_content: page('NEW') })
  expect(s.now.is.dirty).toBe(false)
  expect(s.now.is.live).toMatchObject({ at: '2026-12-24T10:00:00Z', by: 'you' })
})

it('discarding and the original design ask first, and can be undone with the keyboard', async () => {
  server.answers.site_content = { content: page('OLD'), updated_at: T1 }
  const s = await website()
  const ask = vi.spyOn(window, 'confirm').mockReturnValue(true)
  await s.does(h => h.resetToOriginal())
  expect(s.now.is.c.footer.note).toBe(DEFAULT_CONTENT.footer.note)
  const z = (shiftKey: boolean) =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, shiftKey, bubbles: true }))
  await s.does(() => z(false))
  expect(s.now.is.c.footer.note).toBe('OLD')
  await s.does(() => z(true))
  expect(s.now.is.c.footer.note).toBe(DEFAULT_CONTENT.footer.note)
  await s.does(h => h.discard())
  expect(s.now.is.c.footer.note).toBe('OLD')
  ask.mockReturnValue(false)
  await s.does(h => h.resetToOriginal())
  expect(s.now.is.c.footer.note).toBe('OLD')
})

const ship = (id: string) => ({ id, reference: id })
const rep = (total: number, ...ids: string[]) =>
  ({ shipments_total: total, shipments: ids.map(ship) }) as unknown as Rep
const register = () => {
  const [report, args] = [rep(3, 'a', 'b'), { p_from: '2026-01-01', p_to: '2026-12-31' } as ReportArgs]
  return kept(screenOf(() => useRegister(report, args)))
}
const ids = (rows: { id: string }[]) => rows.map(r => r.id).join('')
const later = (ms: number) => new Promise(done => setTimeout(done, ms))

it('the register is searched in the database, and without words it is the report again', async () => {
  server.answers['rpc.fn_reports'] = rep(1, 'z')
  const s = await register()
  await s.does(h => h.setQ('zz'))
  await s.does(() => later(330))
  expect([ids(s.now.is.rows), s.now.is.total]).toEqual(['z', 1])
  expect(server.last('rpc.fn_reports', 'call')).toMatchObject({ p_q: 'zz', p_offset: 0 })
  await s.does(h => h.setQ(' '))
  expect([ids(s.now.is.rows), s.now.is.total]).toEqual(['ab', 3])
  server.answers['rpc.fn_reports'] = NO
  await s.does(h => h.setQ('yy'))
  await s.does(() => later(330))
  expect(s.now.is.err).toBe('Not allowed')
  expect(s.now.is.busy).toBe(false)
})

it('the next page is added, and the file holds every shipment', async () => {
  server.answers['rpc.fn_reports'] = (c: Call) => {
    const from = (c.value as { p_offset: number }).p_offset
    return rep(3, ...['a', 'b', 'c'].slice(from, from + 2))
  }
  const s = await register()
  await s.does(h => h.more())
  expect(ids(s.now.is.rows)).toBe('abc')
  await s.does(h => h.download())
  expect(downloadCsv).toHaveBeenCalledWith('shipment-register', [
    { reference: 'a' },
    { reference: 'b' },
    { reference: 'c' },
  ])
})

const zones = () => kept(screenOf(() => useZones('FREE_ZONE', flash)))
const PERIOD = { id: 'p1' } as Period

it('the zones page says why it cannot be read; the lines are those of the open period', async () => {
  server.answers['rpc.fn_zone_home'] = NO
  const s = await zones()
  expect([s.now.is.home, s.now.is.why]).toEqual([null, 'Not allowed'])
  server.answers['rpc.fn_zone_home'] = { periods: [] }
  await s.does(h => h.load())
  expect([s.now.is.home, s.now.is.why]).toEqual([{ periods: [] }, ''])
  server.answers['rpc.fn_zone_period_lines'] = NO
  await s.does(h => h.period.open(PERIOD))
  expect([s.now.is.lines, s.now.is.linesWhy]).toEqual([null, 'Not allowed'])
  server.answers['rpc.fn_zone_period_lines'] = [{ lot: 'L1' }]
  await s.does(h => h.loadLines('p1'))
  expect(s.now.is.lines).toEqual([{ lot: 'L1' }])
  await s.does(h => h.period.close())
  expect(s.now.is.lines).toBeNull()
})

it('a window of the zones page closes only when its change was stored', async () => {
  const s = await zones()
  await s.does(h => h.period.open(PERIOD))
  server.answers['rpc.fn_zone_period_close'] = NO
  await s.does(h => h.closePeriod('p1', 'R1'))
  expect(s.now.is.period.row).toEqual(PERIOD)
  expect(flash).toHaveBeenLastCalledWith('Not allowed', false)
  delete server.answers['rpc.fn_zone_period_close']
  await s.does(h => h.closePeriod('p1', 'R1'))
  expect(s.now.is.period.row).toBeNull()
  expect(flash).toHaveBeenLastCalledWith('Closed')
  await s.does(h => h.period.open(PERIOD))
  expect(await s.does(h => h.reopenPeriod('p1', 'Wrong count'))).toBe(true)
  expect(server.last('rpc.fn_zone_period_reopen', 'call')).toEqual({ p_period: 'p1', p_reason: 'Wrong count' })
  type Z = ReturnType<typeof useZones>
  const saves: [string, (h: Z) => unknown][] = [
    [
      'fn_zone_period_save',
      h => h.addPeriod({ regime: 'FZN', first_day: '2026-01-01', last_day: '2026-12-31', note: '' }),
    ],
    ['fn_zone_period_save', h => h.saveCounts({ id: 'p1' })],
    ['fn_zone_certificate_save', h => h.saveCertificate({} as Parameters<Z['saveCertificate']>[0])],
    ['fn_zone_certificate_step', h => h.saveStep({ id: 'c1' })],
    ['fn_zone_licence_save', h => h.saveLicence({} as Parameters<Z['saveLicence']>[0])],
    ['fn_zone_rule_save', h => h.saveRule({ id: 'r1' } as Parameters<Z['saveRule']>[0])],
    ['fn_zone_rule_end', h => h.endRule('r1', '2026-12-31')],
  ]
  for (const [name, save] of saves) {
    const before = server.calls.length
    await s.does(save)
    expect(server.calls.slice(before).map(c => c.on)).toContain(`rpc.${name}`)
  }
})
