import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { PhaseList, toolsOf } from '@/features/shipments/detail'
import { stepsByPhase, toolOfStep } from '@/features/shipments/lib/phases'
import type { SystemTool } from '@/lib/tools'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }), usePathname: () => '/shipments/s' }))

const phase = (id: string, position: number) => ({ id, position, name: 'Phase ' + id })
const step = (id: string, position: number, of: ReturnType<typeof phase> | null) => ({
  id,
  steps: {
    ...{ id: 'd' + id, name: 'Step ' + id, position, is_external: null, sla_hours: null, tool_type: null },
    phase_id: of?.id ?? '',
    phases: of,
  },
})
const tool = (code: string, more: Partial<SystemTool> = {}) =>
  ({ code, status: 'ACTIVE', show_on_shipment: true, modules: [], ...more }) as unknown as SystemTool

describe('the process on the page of a shipment', () => {
  it('puts the steps under their phases, in the order of the template', () => {
    const [a, b] = [phase('a', 1), phase('b', 2)]
    const rows = [step('4', 2, b), step('3', 1, b), step('2', 9, a), step('1', 1, a), step('x', 1, null)]
    const found = stepsByPhase([...rows, { id: 'gone', steps: null }])
    expect(found.map(p => [p.phase.id, p.steps.map(s => s.id)])).toEqual([
      ['a', ['1', '2']],
      ['b', ['3', '4']],
    ])
    expect(found[0].steps[0].stepDef.name).toBe('Step 1')
  })

  it('offers the tools in use, for all modules or for this one', () => {
    const tools = [
      tool('ALL'),
      tool('FIN', { modules: ['FIN'] }),
      tool('OFF', { status: 'OFF' }),
      tool('HIDDEN', { show_on_shipment: false }),
    ]
    expect(toolsOf(tools, 'FIN').map(t => t.code)).toEqual(['ALL', 'FIN'])
    expect(toolsOf(tools, 'LOU').map(t => t.code)).toEqual(['ALL'])
    expect(toolsOf(tools, null).map(t => t.code)).toEqual(['ALL'])
    expect(toolOfStep(tools, 'HIDDEN')?.code).toBe('HIDDEN')
    expect(toolOfStep(tools, 'OFF')).toBeUndefined()
    expect(toolOfStep(tools, null)).toBeUndefined()
  })

  it('begins with THE TRIGGER: the day the shipment was created', () => {
    const steps = [{ ...step('1', 1, phase('a', 1)), status: 'PENDING' }]
    const m = { id: 's', reference: null, color: '#fff', canSkip: true, tools: [] }
    const shown = (created?: string) =>
      renderToStaticMarkup(createElement(PhaseList, { steps: steps as never, m: { ...m, created } }))
    expect(shown('2026-12-27T10:00:00Z')).toMatch(/THE TRIGGER.*27 Dec 2026.*Phase a/)
    expect(shown()).not.toContain('THE TRIGGER')
  })

  it('goes on with THE PLAN: waiting for Logistics, or the day the route was planned', () => {
    const steps = [{ ...step('1', 1, phase('a', 1)), status: 'PENDING' }]
    const m = { id: 's', reference: null, color: '#fff', canSkip: true, tools: [], created: '2026-12-27T10:00:00Z' }
    const shown = (planned_at: string | null) =>
      renderToStaticMarkup(createElement(PhaseList, { steps: steps as never, m: { ...m, plan: { planned_at } } }))
    expect(shown(null)).toMatch(/THE TRIGGER.*THE PLAN.*Waits for the Logistics team.*Phase a/)
    expect(shown('2026-12-28T10:00:00Z')).toMatch(/THE PLAN.*Route planned by the Logistics team.*28 Dec 2026.*Phase a/)
  })

  it('ends with THE SHIPMENT and THE JOURNEY, without a process of its own', () => {
    const m = { id: 's', reference: null, color: '#fff', canSkip: true, tools: [], created: '2026-12-27T10:00:00Z' }
    const none = {
      carrier: null,
      vessel: null,
      voyage: null,
      docs: null,
      gate: null,
      etd: null,
      eta: null,
      confirmation: null,
      loading: null,
    }
    const shown = (atd: string | null, more: object = {}) =>
      renderToStaticMarkup(
        createElement(PhaseList, {
          ...{
            steps: [],
            m: { ...m, journey: { now: { ...none, atd, ata: null }, booking: null, finished: false }, ...more },
          },
        }),
      )
    expect(shown(null)).toMatch(/THE SHIPMENT.*has its number.*27 Dec 2026.*THE JOURNEY.*Waits for the Logistics team/)
    expect(shown('2026-12-29T00:00:00Z')).toMatch(/THE JOURNEY.*The goods left.*29 Dec 2026/)
    expect(shown(null, { request: true, journey: null })).toMatch(/THE SHIPMENT.*Waits for the Logistics team/)
    expect(shown(null, { request: true, journey: null })).not.toContain('THE JOURNEY')
  })

  it('no answer is not shown as "no steps"', () => {
    const m = { id: 's', reference: null, color: '#fff', canSkip: true, tools: [] }
    const shown = (steps: null | []) => renderToStaticMarkup(createElement(PhaseList, { steps, m }))
    expect(shown(null)).toContain('role="alert"')
    expect(shown([])).not.toContain('role="alert"')
  })
})
