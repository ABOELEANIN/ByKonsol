// The pictures of the vehicles: found by the code, and every file is there.
import { readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { vehiclePicture } from '@/features/my-map/lib/pins'
import { loadIcon } from '@/shared/lib/loadTypes'
import { graphicPicture } from '@/shared/lib/mapPictures'
import { drawnVehicles, vehicleFile, vehicleName } from '@/shared/lib/vehiclePictures'
import { pictureOf } from '@/shared/ui/iconMap'

it('a variant code has the pictures of its base code, a new vehicle those of its family or class', () => {
  expect(['RTGCCS-DY42', 'RTGCCS', 'rtgccs'].map(vehicleFile)).toEqual(Array(3).fill('truck-rtgccs'))
  expect(['RTGCXX-DY42', 'RTGC', 'RTXXXX'].map(vehicleFile)).toEqual(['truck-rtgcbx', 'truck-rtgcbx', 'truck-rtgcbx'])
  const classes = ['truck-pugcst', 'truck-vngcpv', 'truck-rtgcbx', 'truck-trgcdv', 'truck-turdst']
  expect(['PU', 'VN', 'RT', 'TR', 'TU'].map(vehicleFile)).toEqual(classes)
})

it('any other code is no vehicle', () => {
  const others = ['', null, undefined, 'OFCL', 'TRUCK', 'TRO', 'route', '40HC', 'PUEGT', 'PUEGTM-SC4', 'RTEGJM-DY42X']
  expect(others.map(vehicleFile)).toEqual(others.map(() => undefined))
  expect(others.map(vehicleName)).toEqual(others.map(() => undefined))
})

it.each(['icons/v1/dark', 'icons/v1/light', 'icons/v1/map', 'models/v1', 'models/v1/pictures'])(
  'all 254 vehicles have their file in %s, and no file is forgotten',
  folder => {
    const files = readdirSync(`public/${folder}`).filter(f => /^truck-.+\./.test(f))
    const names = files.map(f => f.replace(/\.\w+$/, '')).filter(n => n !== 'truck-route')
    expect(names.sort()).toEqual(drawnVehicles().sort())
    expect(names.length).toBe(254)
  },
)

it('the app shows a vehicle under its own name, so an uploaded picture takes its place', () => {
  expect(loadIcon('RTGCXX-DY42')).toBe('truck-rtgcxx')
  expect(pictureOf('truck-rtgcxx')).toBe('truck-rtgcbx')
  expect(pictureOf('truck-route')).toBe('truck-route')
  const own = 'var(--graphic-truck-rtgcxx,url(/icons/v1/map/truck-rtgcbx.webp))'
  expect(graphicPicture('truck-rtgcxx')).toBe(own)
  expect(vehiclePicture('TRUCK', 'RTGCXX-DY42')).toContain(own)
  expect(vehiclePicture('TRUCK', 'DEXP')).toContain('/truck-vnsvcr.webp')
})
