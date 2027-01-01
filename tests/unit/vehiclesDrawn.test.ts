// My MAP draws the vehicle of the shipment, by its VARIANT CODE: at the border, on the road, beside a warehouse and as a pin.
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { axlesIn, trailerRow, withAxles } from '@/features/my-map/lib/axles'
import { closeUpSpec } from '@/features/my-map/lib/closeUpOf'
import { withEstimates } from '@/features/my-map/lib/estimate'
import type { Carrier, MapData, Ship } from '@/features/my-map/lib/mapLib'
import { besideOf, broughtBy, modelNames } from '@/features/my-map/lib/realModels'
import { statusOf } from '@/features/my-map/lib/shipCard'
import { inTurn } from '@/features/my-map/lib/closeupScene'
import { spread, vehicleAt } from '@/features/my-map/lib/vehicleLabels'
import { trucksOf, vehiclesAmong, vehiclesOf } from '@/features/my-map/lib/vehiclesOf'
import { drawnVehicles } from '@/shared/lib/vehiclePictures'

const ship = (s: Partial<Ship>) => ({ reference: 'A', mode: 'LAND', load: 'IFTL', packages: 90, ...s }) as Ship
const carrier = (c: Partial<Carrier> = {}) => ({ key: 't', kind: 'TRUCK', name: 'Truck 1', ...c }) as Carrier
const site = (kind: string) => ({ name: 'Kerem Abu Salem', kind, sub: undefined, pin: undefined, country: 'EG' })
const atBorder = (...all: Ship[]) => closeUpSpec('k', all, null, { ...site('CUSTOMS'), sub: 'TWIN|EG|IL|Kerem|ILKRM' })!
const trucksIn = (names: string[]) => names.filter(n => n.startsWith('truck-'))

describe('the vehicles of a shipment', () => {
  it('come from the equipment behind its number, else from its truck', () => {
    expect(vehiclesOf(ship({ equipment: '(1/RTEGJM-DY42, 2/TRGCDV-AX03)', truck: 'PUEGDB-SC42' }))).toEqual([
      ...['RTEGJM-DY42', 'TRGCDV-AX03', 'TRGCDV-AX03'],
    ])
    expect(vehiclesOf(ship({ truck: 'DEXP' }))).toEqual(['DEXP'])
    // a parcel at home in a van of its own type; only without one in the van of the couriers
    expect(vehiclesOf(ship({ equipment: '(1/VNGCPV-SC42)', truck: 'DEXP' }))).toEqual(['VNGCPV-SC42'])
    const none = ['(2/CNDYGP-40HC)', '(1/ULCAKE-LDQA)', '(12.24/CBM)', null].map(equipment => ship({ equipment }))
    expect(none.map(vehiclesOf)).toEqual([[], [], [], []])
    expect(vehiclesAmong([ship({ truck: 'DEXP' }), ship({ equipment: '(2/RTEGJM-DY42)' })]).trucks).toHaveLength(2)
  })
  it('each has what the booking says about it, and nothing is made up', () => {
    const own = (no: string | null, code: string) => ({ no, code, driver: 'Magdy', phone: '+20 160', kg: 231 })
    const five = '(1/TRHPER-AX03, 2/PUEGTM-SC42)'
    const trucks = [own('T 2', 'PUEGTM-SC42'), own('T 1', 'TRHPER-AX03')]
    expect(trucksOf(ship({ equipment: five, trucks }))).toEqual([
      ...[trucks[1], trucks[0], { no: null, code: 'PUEGTM-SC42' }],
    ])
    // a truck whose type nobody entered belongs to the vehicle that is left; a part load shows it without a type
    expect(trucksOf(ship({ equipment: '(1/PUEGTM-SC42)', trucks: [own('T 3', '')] }))[0]).toMatchObject({
      ...{ no: 'T 3', code: 'PUEGTM-SC42' },
    })
    expect(trucksOf(ship({ load: 'ILTL', equipment: '(3/CBM)', trucks: [own('T 4', '')] }))[0].no).toBe('T 4')
    expect(trucksOf(ship({ equipment: null }))).toEqual([])
  })
  it('every vehicle gets its part of the cargo in turn', () => {
    const slots = [0, 0, 0, 1, 1].map((car, i) => ({ p: [i, 0, 0], type: 'REAL', car }))
    expect(inTurn(slots).map(s => s.car)).toEqual([0, 1, 0, 1, 0])
    const spec = atBorder(ship({ load: null, equipment: '(5/RTEGJM-DY42)', packages: 500 }))
    expect(spec.cargo[0].units % 5).toBe(0)
    expect(spec.cargo[0]).toMatchObject({ alone: true })
  })
  it('the labels of several vehicles stand side by side and never on each other', () => {
    expect(spread([[100, 50]], [900, 500], 90)).toEqual([[100, 60]])
    for (const size of [
      [900, 560],
      [390, 700],
    ]) {
      const at = spread(
        Array.from({ length: 8 }, (_, i) => [200 + i * 4, 300 - i]),
        size,
        60,
      )
      at.forEach(([x, y], i) => {
        expect(x).toBeGreaterThanOrEqual(68)
        expect(x).toBeLessThanOrEqual(size[0] - 68)
        expect(y + 60).toBeLessThanOrEqual(size[1])
        at.slice(0, i).forEach(([a, b]) => expect(Math.abs(a - x) >= 136 || Math.abs(b - y) >= 60).toBe(true))
      })
    }
  })
  it('a click finds the vehicle that stands at that point, and no other', () => {
    const at = (x: number) => ({ mid: new THREE.Vector3(x, 0, 0), size: [2.5, 3, 10], ref: 'A', at: x }) as never
    const hit = (x: number, y: number) =>
      vehicleAt([at(0), at(6)], new THREE.Group() as never, { point: new THREE.Vector3(x, y, 4) as never })
    expect(hit(6, 1)?.at).toBe(6)
    expect([hit(3, 1), hit(6, 0)]).toEqual([undefined, undefined])
  })
  it('a border draws each of them, and a closed trailer only when nothing is known', () => {
    for (const model of drawnVehicles()) {
      const code = `${model.slice(6).toUpperCase()}-AX02`
      if (code.startsWith('TU')) continue // a tractor alone carries nothing
      const names = modelNames(atBorder(ship({ equipment: `(1/${code})` })))
      expect(names[1]).toBe(model)
    }
    const two = atBorder(ship({ equipment: '(1/RTEGJM-DY42, 1/PUEGTM-SC42)' }), ship({ reference: 'B', load: 'ILTL' }))
    expect(two.cargo.map(c => c.trucks)).toEqual([['RTEGJM-DY42', 'PUEGTM-SC42'], ['']])
    expect(trucksIn(modelNames(two)).slice(0, 3)).toEqual(['truck-rtegjm', 'truck-puegtm', 'truck-trgcdv'])
  })
  it('the road shows all that drive together, and the pin the largest', () => {
    const s = ship({ equipment: '(1/PUEGDB-SC42, 1/RTEGJM-DY42)', truck: 'PUEGDB-SC42' })
    const spec = closeUpSpec('k', [s], carrier({ vessel_type: 'RTEGJM-DY42' }), null)!
    expect(trucksIn(modelNames(spec))).toEqual(['truck-puegdb', 'truck-rtegjm'])
    const way = {
      carrier_key: 't',
      carrier_kind: 'TRUCK',
      status: 'IN_TRANSIT',
      origin_code: 'A',
      dest_code: 'B',
    } as const
    const moving = ship({
      ...way,
      equipment: '(1/RTEGJM-DY42)',
      ends: [30, 31, 31, 32],
      etd: '2027-01-01',
      eta: '2027-01-03',
    })
    const ways = {
      'LAND|A|B|30|31|31|32': [
        [30, 31, 0],
        [31, 32, 150],
      ] as [number, number, number][],
    }
    const d = { shipments: [moving], carriers: [] } as unknown as MapData
    expect(withEstimates(d, ways, Date.parse('2027-01-02')).carriers[0].vessel_type).toBe('RTEGJM-DY42')
  })
  it('beside a warehouse stand the ones that brought the goods, and no other truck', () => {
    const at = (kind: string, s: Partial<Ship>) => closeUpSpec('k', [ship(s)], null, { ...site(kind), name: 'Hall 1' })!
    const spec = at('WAREHOUSE', { truck: 'PUEGTM-SC42' })
    expect(trucksIn(modelNames(spec))).toEqual(['truck-puegtm'])
    expect(besideOf('place-warehouse', spec.cargo)).toEqual(['equip-forklift'])
    expect(trucksIn(modelNames(at('WAREHOUSE', {})))).toEqual(['truck-trgccs'])
    expect(broughtBy('place-sea-port', spec.cargo)).toEqual([])
  })
})

describe('the axles', () => {
  const model = (rear: number[], tractor?: number) => {
    const scene = new THREE.Group()
    const add = (name: string, z: number, to: THREE.Object3D) => {
      const o = new THREE.Group()
      o.name = name
      o.position.z = z
      to.add(o)
      return o
    }
    // every axle has parts with names of their own
    rear.forEach((z, i) => add(`rear_${i + 1}_1`, 0, add(`rear_${i + 1}`, z, scene)))
    if (tractor == null) add('front_1', 2.06, scene)
    else {
      // as in the models: the tractor and its axles stand last, beside the trailer
      add('tractor', tractor + 1.88, scene)
      add('rear_1_2', tractor, scene)
    }
    return scene
  }
  const places = (scene: THREE.Object3D, kind = 'rear') =>
    scene.children
      .filter(o => o.name.startsWith(kind) && o.name !== 'rear_1_2')
      .map(o => +o.position.z.toFixed(2))
      .sort((a, b) => b - a)
  it('the code says how many', () => {
    const codes = [
      'TRGCDV-AX02',
      'TRGCDV-AX10',
      'TRGCDV-AXNN',
      'RTGCBX-DY42',
      'RTGCBX-SL64',
      'RTGCBX-DY84',
      'PUEGTM-SC42',
    ]
    expect([...codes, null].map(axlesIn)).toEqual([2, 10, undefined, 2, 3, 4, undefined, undefined])
  })
  it('a trailer has as many as its code says, and they stay behind the tractor', () => {
    const at = (end: string) => places(withAxles(model([-1.83, -3.14, -4.45], 4.42), `TRGCDV-${end}`))
    expect([at('AX03'), at('AXNN')]).toEqual([
      places(model([-1.83, -3.14, -4.45])),
      places(model([-1.83, -3.14, -4.45])),
    ])
    expect([at('AX01'), at('AX02')]).toEqual([[-3.14], [-2.49, -3.8]])
    for (let n = 4; n <= 10; n++) {
      const all = at(`AX${String(n).padStart(2, '0')}`)
      expect([all.length, all[0] <= 2.82]).toEqual([n, true])
      all.slice(1).forEach((z, i) => expect(all[i] - z).toBeGreaterThan(1))
    }
  })
  it('a modular trailer keeps its groups, a single axle gets others beside it', () => {
    expect(trailerRow([10, 9, -7, -8], 6, 20)).toBeNull()
    expect(trailerRow([-3], 2, 3)?.map(z => +z.toFixed(2))).toEqual([-1.69, -3])
  })
  it('a truck of three or four axles has two at the back, and then two in front', () => {
    const at = (end: string) => withAxles(model([-1.6]), `RTGCBX-${end}`)
    expect([at('DY42'), at('DY64'), at('DY84')].map(s => [places(s).length, places(s, 'front').length])).toEqual([
      ...[
        [1, 1],
        [2, 1],
        [2, 2],
      ],
    ])
    expect(places(withAxles(model([]), 'PUEGTM-SC42'))).toEqual([])
  })
})

it('a truck or plane is loading, only a ship is loading at a port', () => {
  const label = (mode?: Ship['mode']) => statusOf({ status: 'LOADING', own: null, mode }).label
  expect([label('SEA'), label('LAND'), label('AIR'), label()]).toEqual([
    ...['Loading at port', 'Loading', 'Loading', 'Loading at port'],
  ])
})
