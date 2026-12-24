// My MAP close-up: which cargo model stands for which goods, and how many fill a place.
import { describe, expect, it } from 'vitest'
import { fitInto, loadName, loadNames, natureOf } from '@/features/my-map/lib/cargoModels'

const item = (goods: string | null, hs: string | null = null, mode = 'LAND') => ({
  ...{ ref: 'A', color: '#000000', label: '', units: 1 },
  goods,
  hs,
  mode,
})

describe('what the goods are', () => {
  it.each([
    ['Frozen fish', null, 'COLD'],
    ['Diesel generator', null, 'HEAVY'],
    ['Steel coils', null, 'METAL'],
    ['Olive oil', null, 'LIQUID'],
    ['Portland cement', null, 'BAGS'],
    ['Spare parts', null, 'MACHINE'],
    ['قمح', '1001.99', 'BAGS'],
    ['لحوم', '0202', 'COLD'],
    ['Shirts', '6105100000', 'OTHER'],
    [null, null, 'OTHER'],
  ])('%s %s is %s', (goods, hs, nature) => expect(natureOf({ goods, hs })).toBe(nature))
})

it('each room has its own kind of load', () => {
  expect(loadName('C40', item('Frozen fish'))).toBe('cargo-container-reefer')
  expect(loadName('C20', item('Olive oil'))).toBe('cargo-container-tank')
  expect(loadName('FLOOR', item('Olive oil'))).toBe('cargo-drums')
  expect(loadName('FLOOR', null)).toBe('cargo-pallet')
  expect(['SEA', 'AIR', 'LAND'].map(mode => loadName('YARD', item('Shirts', null, mode)))).toEqual([
    'cargo-container-20',
    'cargo-air-pallet',
    'cargo-pallet',
  ])
})

it('only the models that are needed are asked for', () => {
  expect(loadNames('ship-tanker-oil', [item('Oil')])).toEqual([])
  expect(loadNames('truck-tanker', [item('Oil')])).toEqual([])
  expect(loadNames('truck-container', [item('Shirts')])).toEqual(['cargo-container-40'])
  expect(loadNames('plane-turboprop', [])).toEqual(['cargo-air-pallet', 'cargo-air-container'])
})

describe('how a load fills its place', () => {
  it('several stand side by side and on each other', () => {
    const fit = fitInto([2.44, 2.6, 12.2], [6.4, 5.2, 12.2])
    expect([fit.count, fit.scale, fit.turned]).toEqual([[2, 2, 1], 1, false])
  })
  it('a long container is turned in a wide place', () => {
    const fit = fitInto([2.44, 2.6, 6.06], [6.06, 2.6, 2.44])
    expect([fit.count, fit.turned, fit.size]).toEqual([[1, 1, 1], true, [6.06, 2.6, 2.44]])
  })
  it('one that is too wide becomes a little smaller', () => {
    const fit = fitInto([1.6, 1.6, 1.5], [1.05, 1.5, 1.6])
    expect(fit.scale).toBeCloseTo(0.735)
    expect(fit.count).toEqual([1, 1, 1])
  })
})
