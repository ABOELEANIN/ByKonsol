// @vitest-environment jsdom
// The vehicles of Master Data by VARIANT CODE (docs/adr/0124): which fit a mode, how one is found and chosen, what is said when a figure is missing.
import { createElement, type FunctionComponent } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import {
  classesFor,
  baseSaid,
  familiesFor,
  firstVariant,
  fitsMode,
  isVehicle,
  kindFor,
  kindOf,
  sizeSaid,
  vehicleOf,
  vehiclesFor,
} from '@/shared/lib/vehicles'
import { VehicleCarries, VehicleName } from '@/shared/ui/VehicleName'
import VehiclePicker from '@/shared/ui/VehiclePicker'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'
import { VEHICLES } from './support/vehicles'

const now = vi.hoisted(() => ({ db: null as unknown }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
type Page = Awaited<ReturnType<typeof partOf<object>>>
let page: Page | undefined
afterEach(() => page?.leave())
const show = async <P extends object>(part: FunctionComponent<P>, props: P) => {
  const p = await partOf(part, props)
  page = p as never
  return p
}

const codes = (mode: string | undefined, part = '', typed = '') =>
  vehiclesFor(VEHICLES, mode, part, typed).map(v => v.code)

it('knows a variant code, and which modes take it', () => {
  expect(['PUEGTM-SC42', 'TRGCDS-AX03', 'TUSTDC-DY42', 'PUEGTM', 'TMN', '40HC', null].map(isVehicle)).toEqual([
    true,
    true,
    false,
    false,
    false,
    false,
    false,
  ])
  expect(['CNDYGP-40HC', 'ULCAKE-LDQA', 'CNDYGP'].map(isVehicle)).toEqual([true, true, false])
  expect(['DOMT', 'IGRP', 'DEXP', 'OFCL'].map(m => fitsMode('TRGCDS-AX03', m))).toEqual([true, true, false, false])
  expect(['DOMT', 'FEXP', 'DEXP', 'ACAO'].map(m => fitsMode('VNSVCR-L1H1', m))).toEqual([true, true, true, false])
})

it('offers cargo vans for parcels, and never a tractor unit', () => {
  expect(codes('FEXP')).toEqual(['VNSVCR'])
  expect(codes('DOMT')).toEqual(['PUEGTM', 'RTEGJM', 'TRGCDS', 'VNSVCR'])
  expect(codes(undefined)).not.toContain('TUSTDC')
  expect(classesFor(VEHICLES, 'DEXP').map(c => c.code)).toEqual(['VN'])
  expect(familiesFor(VEHICLES, 'DOMT', 'TR').map(f => f.code)).toEqual(['TRGC'])
  expect(familiesFor(VEHICLES, undefined, '').map(f => f.code)).toEqual(['PUEG', 'RTEG', 'TRGC', 'VNSV'])
})

it('finds a vehicle by class, family, code, variant code or a name in any language', () => {
  expect(codes('DOMT', 'RT')).toEqual(['RTEGJM'])
  expect(codes('DOMT', 'PUEG')).toEqual(['PUEGTM'])
  for (const typed of ['trgcds', 'TRGCDS-AX02', 'semi dropside']) expect(codes('DOMT', '', typed)).toEqual(['TRGCDS'])
  expect(codes('DOMT', '', 'جامبو')).toEqual(['RTEGJM'])
  expect(codes('DOMT', '', 'jumbo steel')).toEqual([])
})

it('takes a container for OFCL and OCNS and a unit load device by air, each in its own mode only', () => {
  expect(['OFCL', 'OCNS', 'ACAO', 'DOMT', 'OLCL', null].map(kindFor)).toEqual([
    ...['CONTAINER', 'CONTAINER', 'ULD', 'VEHICLE', undefined, undefined],
  ])
  expect(['CNDYGP-40HC', 'ULCAKE-LDQA', 'PUEGTM-SC42'].map(kindOf)).toEqual(['CONTAINER', 'ULD', 'VEHICLE'])
  expect(['OFCL', 'OCNS', 'ACAO', 'IFTL'].map(m => fitsMode('CNDYGP-40HC', m))).toEqual([true, true, false, false])
  expect(['OFCL', 'ACAO'].map(m => fitsMode('ULCAKE-LDQA', m))).toEqual([false, true])
  expect([codes('OFCL'), codes('ACAO'), codes('OFCL', '', '40hc')]).toEqual([
    ['CNDYGP', 'CNOPOT'],
    ['ULCAKE'],
    ['CNDYGP'],
  ])
  expect(baseSaid(vehicleOf(VEHICLES, 'ULCAKE-LDQA')!.variant)).toBe('1.562 × 1.534 m')
})

it('starts a trailer with three axles', () => {
  const [jumbo, trailer] = ['RTEGJM', 'TRGCDS'].map(c => VEHICLES.vehicles.find(v => v.code === c)!)
  expect([firstVariant(trailer, ''), firstVariant(trailer, 'AX02'), firstVariant(jumbo, '')]).toEqual([
    'AX03',
    'AX02',
    'DY42',
  ])
  expect([...jumbo.variants, trailer.variants[0]].map(sizeSaid)).toEqual(['4 × 2 × 2 m', null, '13.6 × 2.45 m'])
  expect(vehicleOf(VEHICLES, 'RTEGJM-ZZ99')).toBeNull()
  expect(vehicleOf(null, 'RTEGJM-DY42')).toBeNull()
})

it('says that the vehicles did not come, and asks again', async () => {
  now.db = fakeDb({ 'rpc.fn_vehicles': { error: { message: 'down' } } }).db
  const p = await show(VehiclePicker, { pick: vi.fn(), close: vi.fn() })
  expect(p.text()).toContain('Something went wrong')
})

it('chooses a vehicle and its variant, and says when the payload is missing', async () => {
  now.db = fakeDb({ 'rpc.fn_vehicles': VEHICLES }).db
  const [pick, close] = [vi.fn(), vi.fn()]
  const p = await show(VehiclePicker, { pick, close, mode: 'DOMT' })
  expect(p.button('CHOOSE THIS VEHICLE')!.disabled).toBe(true)
  await p.fill('VEHICLE CLASS', 'RT')
  expect(p.text()).not.toContain('Courier van')
  await p.press('RTEGJMJumbo')
  expect(p.text()).toContain('RTEGJM-DY42')
  expect(p.text()).toContain('3,000 kg')
  await p.fill('CAB, SIZE OR AXLES', 'XC42')
  expect(p.text()).toContain('Payload is missing. Ask the supplier before loading.')
  expect(p.text()).toContain('No size of the cargo space')
  await p.press('CHOOSE THIS VEHICLE')
  expect(pick).toHaveBeenCalledWith('RTEGJM-XC42')
  expect(close).toHaveBeenCalled()
  await p.fill('SEARCH', 'nothing like this')
  expect(p.text()).toContain('No vehicle found')
})

it.each([
  [
    'OFCL',
    'CNDYGPDry freightEnd doors',
    'Payload 28,130 kg · Volume 33.2 m³ · Cargo space 5.9 × 2.352 × 2.395 m',
    'CONTAINER',
  ],
  [
    'OFCL',
    'CNOPOTOpen topEnd and roof',
    'Payload is missing. Ask the carrier before loading. · No size of the cargo space',
    'CONTAINER',
  ],
  [
    'ACAO',
    'ULCAKEAircraft containerLD-3',
    'Payload 1,515 kg · Volume 4.3 m³ · Size of the base 1.562 × 1.534 m',
    'ULD',
  ],
])('by %s the window says what %s carries', async (mode, line, said, word) => {
  now.db = fakeDb({ 'rpc.fn_vehicles': VEHICLES }).db
  const pick = vi.fn()
  const p = await show(VehiclePicker, { pick, close: vi.fn(), mode })
  expect(p.text()).not.toContain('Jumbo')
  await p.press(line)
  expect(p.text()).toContain(said)
  await p.press(`CHOOSE THIS ${word}`)
  expect(pick.mock.calls[0][0]).toMatch(/^(CN|UL)[A-Z]{4}-[A-Z0-9]{4}$/)
})

it('says what a code means; another code says nothing', async () => {
  now.db = fakeDb({ 'rpc.fn_vehicles': VEHICLES }).db
  const Both = () =>
    createElement(
      'div',
      null,
      createElement(VehicleName, { code: 'RTEGJM-XC42' }),
      createElement(VehicleCarries, { code: 'PUEGTM-SC42' }),
      createElement(VehicleName, { code: '40HC' }),
    )
  const p = await show(Both, {})
  expect(p.text()).toBe('Jumbo · Extended cabEstimated payload 750 kg · Cargo space 1.6 × 1 m')
})
