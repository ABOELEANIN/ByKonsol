import { describe, expect, it } from 'vitest'
import { carrierState, hasArrived, isMoving, journeyDone, statusOf } from '@/features/my-map/lib/shipCard'
import { journeySteps, type Carrier, type Ship } from '@/features/my-map/lib/mapLib'

const ship = (status: string) => ({ status, direction: 'IMPORT', mode: 'SEA' }) as Ship
const carrier = (c: Partial<Carrier>) => ({ kind: 'VESSEL', nav: null, state: null, progress: null, ...c }) as Carrier

describe('card of a shipment', () => {
  it('the journey is done step by step, with the share of the carrier on the way', () => {
    const steps = journeySteps(ship('BOOKED'))
    const one = 1 / (steps.length - 1)
    const way = steps.indexOf('IN_TRANSIT')
    expect(journeyDone(ship(steps[0]), null)).toBe(0)
    expect(journeyDone(ship(steps[steps.length - 1]), null)).toBe(1)
    const half = carrier({ state: 'UNDERWAY', progress: 0.5 })
    expect(journeyDone(ship('IN_TRANSIT'), half)).toBeCloseTo((way + 0.5) * one)
    expect(journeyDone(ship('IN_TRANSIT'), { ...half, state: 'MOORED' })).toBeCloseTo(way * one)
    expect(journeyDone(ship('ARRIVED'), half)).toBeCloseTo(steps.indexOf('ARRIVED') * one)
    expect(journeyDone(ship('SOMETHING_NEW'), half)).toBe(0)
  })
  it('knows what has arrived, and names a status it does not know', () => {
    expect(['CLEARED', 'IN_TRANSIT'].map(s => hasArrived(ship(s)))).toEqual([true, false])
    expect(statusOf(ship('SOMETHING_NEW'))).toEqual({ label: 'SOMETHING_NEW', color: '#94A3B8', below: null })
  })
  it('an own status comes first, with the status of the app below it', () => {
    const own = (color?: string) => statusOf({ status: 'ARRIVED', own: { name: 'At the gate', color } })
    expect(own('#123456')).toEqual({ label: 'At the gate', color: '#123456', below: 'Arrived' })
    expect(own().color).toBe(statusOf({ status: 'ARRIVED' }).color)
  })
  it('says in the word of its kind whether a carrier moves', () => {
    const moving = [{ state: 'UNDERWAY' }, { nav: 'active' }, { nav: 'Under way using engine' }, { nav: 'Moored' }]
    expect(moving.map(c => isMoving(carrier(c)))).toEqual([true, true, true, false])
    const words = (['VESSEL', 'FLIGHT', 'TRUCK'] as const).map(kind => carrier({ kind }))
    expect(words.map(c => carrierState(c, true))).toEqual(['Under way', 'Airborne', 'On the road'])
    expect(words.map(c => carrierState(c, false))).toEqual(['In port', 'On the ground', 'Parked'])
  })
})
