// My MAP close-up: the trucks, containers and ULDs of a shipment at the side, and what is not entered.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { ShipUnits } from '@/features/my-map/components/ship/ShipUnits'
import type { Ship } from '@/features/my-map/lib/mapLib'

const html = (s: Partial<Ship>, chosen: number | null = null) =>
  renderToStaticMarkup(createElement(ShipUnits, { s: s as Ship, chosen }))

it('each truck has its number, weight, driver and mobile number, and the one that was clicked is marked', () => {
  const trucks = [
    { no: 'Truck 1', code: 'PUEGTM-SC42', driver: 'Driver One', phone: '+20 160 000 0001', kg: 231 },
    { no: 'Truck 2', code: 'PUEGTM-SC42', driver: null, phone: null, kg: null },
  ]
  const out = html({ mode: 'LAND', equipment: '(2/PUEGTM-SC42)', trucks }, 1)
  for (const text of ['Truck 1', 'Truck 2', 'Driver One', '231 kg', 'tel:+201600000001']) expect(out).toContain(text)
  expect(out.match(/Not entered/g)).toHaveLength(3)
  expect(out.match(/aria-current/g)).toHaveLength(1)
  expect(out.indexOf('aria-current')).toBeGreaterThan(out.indexOf('Truck 1'))
})
it('each container has its number and weight and no driver; a ULD says ULD number', () => {
  const box = (no: string | null, code: string) => ({ no, code, kg: 2199.5 })
  const sea = html({
    ...{ mode: 'SEA', equipment: '(2/CNDYGP-40HC)' },
    boxes: [box('DEMU3010363', 'CNDYGP-40HC'), box(null, 'CNDYGP-40HC')],
  })
  for (const text of ['CONTAINERS', 'Container number', 'DEMU3010363', 'Not entered']) expect(sea).toContain(text)
  expect(sea).not.toContain('Driver name')
  const air = html({ mode: 'AIR', equipment: '(1/ULCAKE-LDQA)', boxes: [box('AKE30631AC', 'ULCAKE-LDQA')] })
  expect(air).toContain('ULD number')
})
it('a shipment without any says nothing', () => {
  expect(html({ mode: 'AIR', equipment: '(300/KGM)' })).toBe('')
})
