// My MAP close-up: what each load type looks like (owner, 29 December 2026).
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { loadName, loadNames } from '@/features/my-map/lib/cargoModels'
import { closeUpSpec } from '@/features/my-map/lib/closeUpOf'
import type { Carrier, Ship } from '@/features/my-map/lib/mapLib'
import { addContainers, boxesOf, containerOf, filesOf } from '@/features/my-map/lib/palletLoads'
import { modelNames, type RealModel } from '@/features/my-map/lib/realModels'

const ship = (more: Partial<Ship>) =>
  ({ reference: 'A', mode: 'SEA', containers: [], goods: 'Olive oil', gross_kg: 2400, ...more }) as Ship
const carrier = (kind: string, vessel_type: string | null = null) =>
  ({ key: 'c', kind, name: 'Nile Star', vessel_type, state: 'UNDERWAY' }) as unknown as Carrier
const place = { name: 'Alexandria', kind: 'PORT', sub: undefined, pin: undefined, country: 'EG' }
const travels = (s: Ship, c: Carrier) => closeUpSpec('k', [s], c, null)!
const waits = (s: Ship) => closeUpSpec('k', [s], null, place)!.cargo[0]

it('the types of the containers are read from the equipment of a shipment', () => {
  expect(boxesOf('(2/CNDYGP-20ST, 1/CNDYGP-40HC)')).toEqual(['CNDYGP-20ST', 'CNDYGP-20ST', 'CNDYGP-40HC'])
  expect([boxesOf('(12.50/CBM)'), boxesOf('(1/TRGCDV-AX03)'), boxesOf(null)]).toEqual([[], [], []])
})

describe('by sea', () => {
  it('OFCL shows each container as its own type, and says them', () => {
    const { cargo } = travels(ship({ load: 'OFCL', equipment: '(5/CNDYGP-20ST, 1/CNCLRF-40HC)' }), carrier('VESSEL'))
    expect([cargo[0].units, cargo[0].label]).toEqual([6, '5/CNDYGP-20ST, 1/CNCLRF-40HC · 2,400 kg'])
    expect(loadName('C40', cargo[0], 'CNCLRF-40HC')).toBe('CNCLRF-40HC')
    expect(loadNames('ship-container-feeder', cargo)).toEqual([
      'cargo-container-40',
      'cargo-container-20',
      'cargo-container-reefer',
    ])
  })
  it('every type of the equipment list is a container of its own', () => {
    const types = [
      'CNDYGP-20ST',
      'CNDYGP-40ST',
      'CNDYGP-40HC',
      'CNOPOT-20ST',
      'CNOPOT-40ST',
      'CNCLRF-20ST',
      'CNCLRF-40HC',
      'CNFLFR-20ST',
      'CNFLFR-40HC',
      'CNTKLQ-2024',
    ]
    const said = `(${types.map(t => `1/${t}`).join(', ')})`
    expect(boxesOf(said)).toEqual(types)
    const model = { name: 'any', scene: new THREE.Group(), slots: [], size: [2, 2.6, 12] } as unknown as RealModel
    model.scene.add(new THREE.Group())
    const loads: Record<string, RealModel> = {}
    for (const file of types.flatMap(filesOf)) loads[file] = model
    addContainers(THREE, loads, [{ load: 'OFCL', boxes: types }])
    expect(types.filter(t => !loads[t])).toEqual([])
  })
  it('without known types the number of containers counts', () =>
    expect(waits(ship({ load: 'OFCL', containers: ['A', 'B', 'C', 'D', 'E'] }))).toMatchObject({ units: 5, boxes: [] }))
  it('OLCL is one container with one pallet, OCNS is one with several', () => {
    const [lcl, cns] = ['OLCL', 'OCNS'].map(load => waits(ship({ load, containers: ['A'] })))
    expect([lcl.units, containerOf(lcl), containerOf(cns), containerOf(cns, 'CNDYGP-40HC')]).toEqual([
      ...[1, 'open-lcl', 'open-cns', 'open-cns-40'],
    ])
    const loads: Record<string, RealModel> = {}
    addContainers(THREE, loads, [lcl, cns, { load: 'OCNS', boxes: ['CNDYGP-40HC'] }])
    const pallets = Object.values(loads).map(({ scene }) => {
      let n = 0
      scene.traverse(o => o instanceof THREE.Mesh && o.material.name === 'goods' && n++)
      return n
    })
    expect(pallets).toEqual([1, 8, 16])
  })
  it('containers go on a ship for containers', () => {
    const on = (load: string, type: string) => modelNames(travels(ship({ load }), carrier('VESSEL', type)))[0]
    expect([on('OLCL', 'Bulk carrier'), on('OFCL', 'Ro-Ro'), on('OCNS', 'Reefer')]).toEqual([
      ...['ship-container-feeder', 'ship-container-feeder', 'ship-reefer'],
    ])
  })
})

describe('at a cross-border customs site', () => {
  const border = { ...place, kind: 'CUSTOMS' }
  const at = (s: Partial<Ship>, where = border) =>
    closeUpSpec('k', [ship({ mode: 'LAND', packages: 90, ...s })], null, where)!
  it('the cargo stays inside its truck: IFTL full, ILTL one pallet, IGRP several', () => {
    const units = ['IFTL', 'ILTL', 'IGRP'].map(load => at({ load }).cargo[0])
    expect(units.map(c => [c.trucks, c.units])).toEqual([
      [[''], 14],
      [[''], 1],
      [[''], 6],
    ])
    expect(modelNames(at({ load: 'IFTL' }))).toContain('truck-trgcdv')
  })
  it('a train, a ship and a truck at another place bring none', () => {
    const others = [
      at({ load: 'IFTL', mots: ['RAIL'] }),
      at({ mode: 'SEA', load: 'OFCL' }),
      at({ load: 'IFTL' }, place),
    ]
    expect(others.map(o => [o.cargo[0].trucks, modelNames(o).includes('truck-trgcdv')])).toEqual(
      others.map(() => [undefined, false]),
    )
  })
})

describe('by land and air', () => {
  it('ILTL is one pallet and IGRP several, in a closed trailer', () => {
    const spec = (load: string) => travels(ship({ mode: 'LAND', load, packages: 90 }), carrier('TRUCK'))
    expect(['ILTL', 'IGRP'].map(l => [modelNames(spec(l)), spec(l).cargo[0].units])).toEqual([
      [['truck-trgcdv', 'cargo-pallet'], 1],
      [['truck-trgcdv', 'cargo-pallet'], 6],
    ])
    // a truck of its own stays that truck
    expect(modelNames(travels(ship({ mode: 'LAND', load: 'ILTL' }), carrier('TRUCK', 'PUEGDB-SC42')))[0]).toBe(
      'truck-puegdb',
    )
  })
  it('at a port or site only the pallets are seen', () => {
    const [ltl, grp] = ['ILTL', 'IGRP'].map(load => waits(ship({ mode: 'LAND', load, packages: 5 })))
    expect([ltl, grp].map(c => [loadName('YARD', c), c.units])).toEqual([
      ['cargo-pallet', 1],
      ['cargo-pallet', 2],
    ])
  })
  it('air freight is one pallet with its weight on it', () => {
    const { cargo } = travels(ship({ mode: 'AIR', gross_kg: 90_000 }), carrier('FLIGHT'))
    expect(cargo[0]).toMatchObject({ units: 1, written: '90,000 kg', bulk: 60 })
    expect(waits(ship({ mode: 'AIR', gross_kg: null })).written).toBeUndefined()
    expect(loadName('BELLY', cargo[0])).toBe('cargo-air-pallet')
  })
  it('air freight in known ULDs shows each of them', () => {
    const { cargo } = travels(
      ship({ mode: 'AIR', gross_kg: 900, equipment: '(2/ULCAKE-LDQA, 1/ULPPMC-MDQA)' }),
      carrier('FLIGHT'),
    )
    expect(cargo[0]).toMatchObject({ units: 3, written: '900 kg', label: '2/ULCAKE-LDQA, 1/ULPPMC-MDQA · 900 kg' })
    expect(loadNames('plane-turboprop', cargo)).toEqual(['cargo-air-pallet', 'cargo-air-container', 'uld-ulppmc'])
  })
})
