// @vitest-environment jsdom
// The bar over the workflow drawing: its state, who is editing, and what may be pressed now.
import { expect, it, vi } from 'vitest'
import FlowHeader from '@/features/flows/components/FlowHeader'
import type { FlowB } from '@/features/flows/components/useFlowBuilder'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const bar = async (given: object) => {
  const server = fakeDb({})
  const names = [
    'toggleFs',
    'setShowHistory',
    'setTesting',
    'setPicker',
    'setShowGallery',
    'setShowDescribe',
    'setShowAi',
  ]
  const more = ['takeOver', 'fitSoon', 'toggleSpeed', 'check', 'publish', 'discard', 'startRun']
  const did = Object.fromEntries([...names, ...more].map(n => [n, vi.fn()])) as Record<string, ReturnType<typeof vi.fn>>
  const m = {
    ...{ templateId: 't1', supabase: server.db, status: { t: 'LIVE', c: 'green' }, errors: 0, warns: 0, tpl: null },
    ...{ lock: { mine: true, can_edit: true }, run: async (ask: () => unknown) => ask(), ...did, ...given },
  }
  return { did, server, page: await partOf(FlowHeader, { m: m as unknown as FlowB }) }
}
const off = (page: Awaited<ReturnType<typeof bar>>['page'], name: string) => page.button(name)?.disabled

it('a workflow that never ran is turned on; one without changes cannot be published again', async () => {
  const first = await bar({})
  await first.page.press('TURN ON · PUBLISH')
  expect(first.did.publish).toHaveBeenCalled()
  expect(first.page.button('▶ START A RUN')).toBeUndefined()
  await first.page.leave()
  const same = await bar({ tpl: { flow_version: 2, flow_dirty: false, flow_published_at: '2026-12-24T08:00:00Z' } })
  expect(same.page.text()).toContain('LAST PUBLISHED')
  expect(off(same.page, 'PUBLISH CHANGES')).toBe(true)
  await same.page.press('▶ START A RUN')
  expect(same.did.startRun).toHaveBeenCalled()
  await same.page.leave()
  const changed = await bar({ tpl: { flow_version: 2, flow_dirty: true }, errors: 1, warns: 2 })
  await changed.page.press('DISCARD CHANGES')
  await changed.page.press('CHECK FOR MISTAKES · 1✕ 2!')
  expect(changed.did.discard).toHaveBeenCalled()
  expect(off(changed.page, 'PUBLISH CHANGES')).toBe(false)
  await changed.page.leave()
})

it('tells who is editing; a manager can take over, others only look', async () => {
  const since = new Date(Date.now() - 5 * 60_000).toISOString()
  const other = await bar({ ro: true, lock: { mine: false, can_edit: true, by: 'Mona', since } })
  expect(other.page.text()).toContain('Mona is editing this workflow (since')
  for (const name of ['✨ DESCRIBE IT', 'READY-MADE', 'TIDY UP', 'TURN ON · PUBLISH'])
    expect(off(other.page, name)).toBe(true)
  await other.page.press('TAKE OVER')
  expect(other.did.takeOver).toHaveBeenCalled()
  await other.page.leave()
  const nobody = await bar({ ro: true, lock: { mine: false, can_edit: true } })
  expect(nobody.page.text()).toContain('Someone is editing')
  await nobody.page.leave()
  const viewer = await bar({ ro: true, lock: { mine: false, can_edit: false } })
  expect(viewer.page.text()).toContain('only logistics managers can change workflows')
  expect(viewer.page.button('TAKE OVER')).toBeUndefined()
  expect(off(viewer.page, '▶ TEST RUN')).toBe(true)
  await viewer.page.leave()
})

it('opens its windows and tidies up, then shows all of it', async () => {
  const { page, did, server } = await bar({ ai: { connected: true } })
  const opens = { '✨ DESCRIBE IT': 'setShowDescribe', 'READY-MADE': 'setShowGallery', 'AI SETTINGS': 'setShowAi' }
  for (const [name, call] of Object.entries({ ...opens, '▶ TEST RUN': 'setTesting', HISTORY: 'setShowHistory' })) {
    await page.press(name)
    expect(did[call]).toHaveBeenCalledWith(true)
  }
  await page.press('REPLAY A RUN')
  expect(did.setPicker?.mock.calls[0]?.[0](false)).toBe(true)
  await page.press('⤢ FULL SCREEN')
  await page.press('SHOW SPEED')
  await page.press('TIDY UP')
  expect(server.last('rpc.fn_flow_autolayout', 'call')).toEqual({ p_template: 't1' })
  expect(did.fitSoon).toHaveBeenCalled()
  await page.leave()
  const on = await bar({ fs: true, speed: {}, replay: {} })
  for (const name of ['⤡ EXIT FULL SCREEN', 'HIDE SPEED', 'REPLAYING…']) expect(on.page.button(name)).toBeDefined()
  await on.page.leave()
})
