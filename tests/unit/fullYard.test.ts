// My MAP close-up: every container and ULD of a shipment is drawn, also in a yard that is too small, with its number on it.
import { expect, it } from 'vitest'
import { closeUpSpec } from '@/features/my-map/lib/closeUpOf'
import { textOn } from '@/features/my-map/lib/closeupScene'
import type { Ship } from '@/features/my-map/lib/mapLib'
import { containersOf } from '@/features/my-map/lib/vehiclesOf'
import { cellsOf, yardPlan } from '@/features/my-map/lib/yard'

const ground = [-15, -9, -3, 3, 9, 15].flatMap(x => [11.8, 17.8, 23.8].map(z => [x, 0.1, z]))

it('a full yard has a place for every piece, and only pieces of one stack share it', () => {
  for (const count of [19, 54, 200]) {
    const cells = Array.from({ length: count }, (_, i) => [4, 2, 1][i % 3])
    const plan = yardPlan(cells, ground)
    expect(plan.filter(Boolean)).toHaveLength(count)
    plan.forEach((a, i) => {
      expect(a.cells).toBe(cells[i])
      expect(Math.abs(a.p[0]) + (a.cells * 3) / 2).toBeLessThanOrEqual(18)
      plan.slice(0, i).forEach(b => {
        if (a.stack === b.stack) return expect([b.p, b.cells]).toEqual([a.p, a.cells])
        const apart = Math.abs(a.p[2] - b.p[2]) >= 2.9 || Math.abs(a.p[0] - b.p[0]) >= ((a.cells + b.cells) * 3) / 2
        expect(apart).toBe(true)
      })
    })
  }
  expect([12.2, 6.06, 3.18].map(cellsOf)).toEqual([4, 2, 1])
})
it('the number stands on each container; a ULD has its weight on top; without a number only the weight of a shipment by air', () => {
  const box = (no: string | null, code: string, kg: number | null = 851) => ({ no, code, kg })
  const ship = (s: Partial<Ship>) => ({ reference: 'A', mode: 'SEA', load: 'OFCL', ...s }) as Ship
  const specOf = (s: Ship) => closeUpSpec('k', [s], null, { name: 'P', kind: 'PORT' } as never)!.cargo[0]
  const sea = ship({ equipment: '(2/CNDYGP-40HC)', boxes: [box('DEMU3010363', 'CNDYGP-40HC'), box(null, '')] })
  expect(containersOf(sea).map(b => b.no)).toEqual(['DEMU3010363', null])
  expect(specOf(sea).units).toBe(2)
  expect([0, 1].map(at => textOn(specOf(sea), at, at === 0))).toEqual([['DEMU3010363', 'DEMU3010363'], null])
  const air = ship({ mode: 'AIR', load: null, gross_kg: 851, equipment: '(1/ULCAKE-LDQA)' })
  const numbered = { ...air, boxes: [box('AKE30631AC', 'ULCAKE-LDQA')] }
  expect(textOn(specOf(numbered), 0, true)).toEqual(['AKE30631AC', '851 kg'])
  expect(textOn(specOf(air), 0, true)).toEqual(['851 kg', '851 kg'])
})
