import { describe, expect, it } from 'vitest'
import {
  aiAsks,
  boxName,
  canCancel,
  canPause,
  canResume,
  canRewind,
  canSkip,
  dur,
  isSlowest,
  slowestTime,
  type RunBox,
} from '@/features/shipments/lib/run'

const box = (node_id: string, status: string, minutes?: number, data?: RunBox['data']) =>
  ({
    node_id,
    status,
    entered_at: '2026-01-01T10:00:00Z',
    done_at: minutes === undefined ? null : new Date(Date.UTC(2026, 0, 1, 10, minutes)).toISOString(),
    data,
  }) as RunBox

describe('the workflow run of a shipment', () => {
  it('says how long something took', () => {
    const from = '2026-01-01T10:00:00Z'
    expect(dur(null)).toBe('—')
    expect(dur(from, '2026-01-01T10:00:20Z')).toBe('<1m')
    expect(dur(from, '2026-01-01T10:05:00Z')).toBe('5m')
    expect(dur(from, '2026-01-01T13:10:00Z')).toBe('3h 10m')
    expect(dur(from, '2026-01-05T12:00:00Z')).toBe('4d 2h')
  })

  it('names a box by its step, its label, or its kind', () => {
    const v = {
      nodes: [
        { id: 's', kind: 'STEP', label: 'x', step_id: 'st' },
        { id: 'u', kind: 'STEP', label: null, step_id: 'gone' },
        { id: 'l', kind: 'TIMER', label: 'Wait a day', step_id: null },
        { id: 'a', kind: 'START', label: null, step_id: null },
        { id: 'z', kind: 'END', label: null, step_id: null },
        { id: 'k', kind: 'APPROVAL', label: null, step_id: null },
      ],
      names: { st: 'Book the truck' },
    }
    expect(['s', 'u', 'l', 'a', 'z', 'k', 'none', null].map(id => boxName(v, id))).toEqual([
      'Book the truck',
      'Step',
      'Wait a day',
      'THE TRIGGER',
      'End',
      'APPROVAL',
      '',
      '',
    ])
  })

  it('marks the slowest box only when there is something to compare', () => {
    const flow = [box('a', 'DONE', 5), box('b', 'DONE', 9), box('c', 'SKIPPED', 30), box('d', 'ACTIVE')]
    const slowest = slowestTime(flow)
    expect(flow.map(f => isSlowest(f, slowest))).toEqual([false, true, false, false])
    expect(slowestTime([box('a', 'DONE', 5)])).toBe(0)
    expect(isSlowest(box('a', 'DONE', 0), 0)).toBe(false)
  })

  it('finds what the AI asks, and what a person can do', () => {
    const asks = box('a', 'WAITING', undefined, { pending: { summary: 'send' } })
    expect(aiAsks([asks, box('b', 'WAITING'), { ...asks, status: 'DONE' }])).toEqual([asks])
    const can = (s: string) => [canPause(s), canResume(s), canCancel(s)]
    expect(can('RUNNING')).toEqual([true, false, true])
    expect(can('PAUSED')).toEqual([false, true, true])
    expect(can('FAILED')).toEqual([false, true, true])
    expect(can('COMPLETED')).toEqual([false, false, false])
    expect(can('CANCELLED')).toEqual([false, false, false])
    expect(['FAILED', 'WAITING', 'RETRY', 'DONE'].map(s => canSkip(box('a', s)))).toEqual([true, true, true, false])
    expect(canRewind(box('a', 'DONE'), 'STEP', 'RUNNING')).toBe(true)
    expect(canRewind(box('a', 'SKIPPED'), 'STEP', 'RUNNING')).toBe(false)
    expect(canRewind(box('a', 'DONE'), 'START', 'RUNNING')).toBe(false)
    expect(canRewind(box('a', 'DONE'), 'STEP', 'CANCELLED')).toBe(false)
  })
})
