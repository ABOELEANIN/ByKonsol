import { describe, expect, it } from 'vitest'
import { confidence, hrs, legalLine, planDone, stillNeeded, tagsOf, toggled } from '@/features/platform/lib/aiManager'

describe('how far the knowledge can be trusted', () => {
  it('grows with the closed shipments: 10 and 30', () => {
    expect([0, 9, 10, 29, 30].map(confidence)).toEqual(['LOW', 'LOW', 'MEDIUM', 'MEDIUM', 'HIGH'])
    expect([0, 9, 10, 50].map(stillNeeded)).toEqual([10, 1, 0, 0])
  })
})

it('a duration is in hours, and in days from two days on', () => {
  expect([null, 0, 47.94, 48, 60].map(hrs)).toEqual(['—', '0.0 h', '47.9 h', '2.0 d', '2.5 d'])
})

it('the silent plan is between nothing and all done', () => {
  expect([800, 731, 0, -5].map(planDone)).toEqual([0, 0, 100, 100])
  expect(planDone(365.5)).toBe(50)
})

it('tags are the words between commas', () => {
  expect(tagsOf(' ACI, ,form 4,')).toEqual(['ACI', 'form 4'])
  expect(tagsOf('')).toEqual([])
})

it('a choice is added or taken out', () => {
  expect(toggled(['a'], 'b')).toEqual(['a', 'b'])
  expect(toggled(['a', 'b'], 'a')).toEqual(['b'])
})

it('a legal update is described by what is known', () => {
  expect(legalLine({ authority: 'CBE', reference: '7', effective_on: '2027-01-01' })).toBe(
    'CBE  ·  7  ·  effective 2027-01-01',
  )
  expect(legalLine({ authority: null, reference: null, effective_on: null })).toBe('no reference')
})
