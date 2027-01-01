// The pictures of the vehicles: found by the code, and every file is there.
import { existsSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { vehiclePicture } from '@/features/my-map/lib/pins'
import { loadIcon } from '@/shared/lib/loadTypes'
import { graphicPicture } from '@/shared/lib/mapPictures'
import { drawnVehicles, isDrawn, vehicleFile, vehicleName } from '@/shared/lib/vehiclePictures'
import { pictureOf } from '@/shared/ui/iconMap'

const KINDS = ['icon', 'map', 'model'] as const
const FOLDER = { icon: 'icons/v1/dark', map: 'icons/v1/map', model: 'models/v1' }
const fileOf = (kind: (typeof KINDS)[number], name: string) =>
  `public/${FOLDER[kind]}/${name}.${kind === 'model' ? 'glb' : 'webp'}`

it('a variant code has the picture of its base code, else of its family, else the nearest one', () => {
  const icon = (code: string) => vehicleFile('icon', code)
  expect(['PUEGTM-SC42', 'PUEGTM', 'puegtm'].map(icon)).toEqual(Array(3).fill('truck-puegtm'))
  expect(icon('PUEBXX-DC44')).toBe('truck-pueb')
  expect([icon('RTIMBX-DY42'), icon('TRVCDV-AX03'), icon('TRCGCM-AX03')]).toEqual([
    'truck-rtbk',
    'truck-trgcds',
    'truck-trgcdv',
  ])
  expect(vehicleFile('model', 'TRCGCM-AX03')).toBe('truck-trlb')
  expect(['PU', 'RT', 'TR', 'TU'].map(icon)).toEqual(['truck-puegdb', 'truck-rtegjm', 'truck-trgcdv', 'truck-trgcds'])
  expect(KINDS.map(kind => vehicleFile(kind, 'VNPNPV-SW42'))).toEqual(['mode-dex', 'truck-vnsvcr', 'van-delivery'])
})

it('any other code is no vehicle', () => {
  const others = ['', null, undefined, 'FCL', 'TRUCK', 'TRO', 'route', '40HC', 'PUEGT', 'PUEGTM-SC4', 'RTEGJM-DY42X']
  expect(others.map(c => vehicleFile('icon', c))).toEqual(others.map(() => undefined))
  expect(others.map(vehicleName)).toEqual(others.map(() => undefined))
})

it('every class has a file for each kind of picture, and no file is forgotten', () => {
  for (const kind of KINDS) {
    const shown = ['PU', 'VN', 'RT', 'TR', 'TU'].map(c => vehicleFile(kind, c)!)
    expect([...shown, ...drawnVehicles(kind)].filter(n => !existsSync(fileOf(kind, n)))).toEqual([])
    const there = readdirSync(`public/${FOLDER[kind]}`).filter(f => /^truck-[a-z]+\.(webp|glb)$/.test(f))
    const names = there.map(f => f.replace(/\.\w+$/, '')).filter(n => n !== 'truck-route')
    expect(names.sort()).toEqual(drawnVehicles(kind))
  }
  expect([isDrawn('icon', 'RTEGJM-DY42'), isDrawn('icon', 'RTEGXX-DY42')]).toEqual([true, false])
})

it('the app shows a vehicle under its own name, so an uploaded picture takes its place', () => {
  expect(loadIcon('RTGCBX-DY42')).toBe('truck-rtgcbx')
  expect(pictureOf('truck-rtgcbx')).toBe('truck-rtegjm')
  expect(pictureOf('truck-route')).toBe('truck-route')
  const own = 'var(--graphic-truck-rtgcbx,url(/icons/v1/map/truck-rtegjm.webp))'
  expect(graphicPicture('truck-rtgcbx')).toBe(own)
  expect(vehiclePicture('TRUCK', 'RTGCBX-DY42')).toContain(own)
  expect(vehiclePicture('TRUCK', 'DEX')).toContain('/truck-vnsvcr.webp')
})
