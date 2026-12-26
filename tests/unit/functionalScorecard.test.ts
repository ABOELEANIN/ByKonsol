// The scorecard cannot be made better than the evidence (scenario 33 of the programme V7.2).
import { describe, expect, it } from 'vitest'
import { NAMES, capped, countsOf, isReady, missingProofs, pointsOf, weighted } from '../../scripts/score-rules.mjs'

const of = (...statuses: string[]) => statuses.map((status, i) => ({ id: `X-${i}`, status }))
const MET = { gate: 'g', state: 'met', evidence: '99_verdict.sql' }

describe('what counts', () => {
  it('what is open earns nothing, however it is called', () => {
    for (const status of Object.keys(NAMES).filter(s => s !== 'pass' && s !== 'partial'))
      expect(weighted(of('pass', status)), status).toBe(0.5)
    expect(weighted(of('pass', 'partial'))).toBe(0.75)
    expect(weighted([])).toBe(0)
  })
  it('the older formula lets a later criterion lower a share and never raise it', () => {
    const list = [...of('pass', 'fail'), { id: 'N', status: 'pass', since: 'v7.2' }]
    expect(capped(list)).toBe(0.5)
    expect(weighted(list)).toBeCloseTo(2 / 3)
    expect(capped([...of('pass'), { id: 'N', status: 'unverified', since: 'v7.2' }])).toBe(0.5)
  })
  it('adds the areas up by their weights', () => {
    const areas = [
      { weight: 60, criteria: of('pass', 'fail') },
      { weight: 40, criteria: of('pass') },
    ]
    expect(pointsOf(areas, weighted)).toBe(70)
    expect(countsOf(areas.flatMap(a => a.criteria))).toMatchObject({ pass: 2, fail: 1, blocked: 0 })
  })
})

describe('what stops it', () => {
  it('a check that is not in its file stops the scorecard', () => {
    const words = (file: string) => (file === 'a.sql' ? 'one, two' : '')
    expect(missingProofs('S', [{ file: 'a.sql', check: 'two' }], words)).toEqual([])
    expect(missingProofs('S', [{ file: 'a.sql', check: 'three' }], words)).toEqual(['S: "three" is not in a.sql'])
    expect(missingProofs('S', [{ file: 'gone.sql', check: 'one' }], words)).toHaveLength(1)
    expect(missingProofs('S', [], words)).toEqual(['S: no check'])
  })
  it('a gate without its evidence keeps the release from being called ready', () => {
    expect(isReady([MET], of('pass'))).toBe(true)
    expect(isReady([{ ...MET, evidence: '' }], of('pass'))).toBe(false)
    expect(isReady([MET, { ...MET, state: 'open' }], of('pass'))).toBe(false)
    expect(isReady([MET], of('pass', 'unverified'))).toBe(false)
    expect(isReady([], of('pass'))).toBe(false)
  })
})
