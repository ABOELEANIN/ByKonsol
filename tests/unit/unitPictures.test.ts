// The pictures of containers and ULDs: found by the code of Master Data, and every one that is shown has a file.
import { existsSync, readdirSync } from 'node:fs'
import { expect, it } from 'vitest'
import { boxesOf, filesOf, isLong } from '@/features/my-map/lib/palletLoads'
import { graphicGroups } from '@/features/platform/lib/graphics'
import { findIcons, iconEntries, iconGroups } from '@/features/platform/lib/iconUses'
import { vehicleTitle } from '@/features/platform/lib/vehicleGroups'
import { loadIcon } from '@/shared/lib/loadTypes'
import { drawnUnits, feetOf, pictureFile, unitName } from '@/shared/lib/unitPictures'
import type { Vehicles } from '@/shared/lib/vehicles'

/** Variant code, the name of its picture, the icon and the model of today */
const CONTAINERS = [
  ['CNDYGP-20ST', 'container-20gp', 'container-20gp', 'cargo-container-20'],
  ['CNDYGP-40ST', 'container-40gp', 'container-40gp', 'cargo-container-40'],
  ['CNDYGP-40HC', 'container-40hc', 'container-40hc', 'cargo-container-40'],
  ['CNDYGP-45HC', 'container-cndygp-45', 'container-cndygp-45', 'container-cndygp-45'],
  ['CNDYGP-10ST', 'container-cndygp-10', 'container-cndygp-10', 'container-cndygp-10'],
  ['CNBKPW-30PW', 'container-cnbkpw-30', 'container-cnbkpw-30', 'container-cnbkpw-30'],
  ['CNCLRF-40HC', 'container-40rf', 'container-40rf', 'cargo-container-reefer'],
  ['CNOPHT-20ST', 'container-cnopht-20', 'container-cnopht-20', 'container-cnopht-20'],
  ['CNFLPL-40PL', 'container-cnflpl-40', 'container-cnflpl-40', 'container-cnflpl-40'],
  ['CNTKGS-20GA', 'container-cntkgs-20', 'container-cntkgs-20', 'container-cntkgs-20'],
  // without pictures of its own: the nearest ones
  ['CNACXX-45HC', 'container-cnacxx-45', 'container-40hc', 'cargo-container-40'],
  ['CNTKLQ-2026', 'container-20tk', 'container-20tk', 'cargo-container-tank'],
]

it.each(CONTAINERS)('%s is kept as %s and shows %s and %s', (code, name, icon, model) => {
  expect([loadIcon(code), pictureFile(name), ...filesOf(code)]).toEqual([name, icon, model])
  expect(boxesOf(`(2/${code})`)).toEqual([code, code])
  const files = [`icons/v1/dark/${icon}.webp`, `icons/v1/light/${icon}.webp`, `models/v1/${model}.glb`]
  expect(files.filter(f => !existsSync(`public/${f}`))).toEqual([])
})

it('a ULD has the name of its type, and a new one shows airfreight until it has a picture', () => {
  expect(['ULCAKE-LDQA', 'ULCAKE', 'ULCLAK-BDQA'].map(unitName)).toEqual(['uld-ulcake', 'uld-ulcake', 'uld-ulcaak'])
  expect([pictureFile('uld-ulcake'), pictureFile('uld-ulcxxx')]).toEqual(['uld-ulcake', 'mode-afr'])
  expect(['ULCAKE-LDQA', 'ULPPMC-MDQA', 'ULCXXX-LDQA'].flatMap(filesOf)).toEqual([
    ...['cargo-air-container', 'uld-ulppmc', 'cargo-air-pallet'],
  ])
})

it('the codes of before keep their pictures, and other names stay as they are', () => {
  expect(['20GP', '40HC', 'CNDYGP', 'TRGCDV-AX03', '', null].map(unitName)).toEqual(Array(6).fill(undefined))
  const names = ['container-tracking', 'container-20gp', 'truck-route', 'truck-rtgcbx', 'settings']
  expect(names.map(pictureFile)).toEqual(names)
})

it('the length is read from the code, and a long container takes two places', () => {
  expect(['CNDYDM-53HC', '45HC', '20GP', 'CBM', null].map(feetOf)).toEqual([53, 45, 20, 0, 0])
  expect(['CNDYDM-53HC', '40GP', 'open-cns-40', 'CNDYGP-20HC', undefined].map(isLong)).toEqual([
    ...[true, true, true, false, false],
  ])
})

const unit = (code: string, name: string, ends: string[]) => ({
  ...{ code, name, use: null, find: name.toLowerCase() },
  variants: ends.map(end => ({ end, name: end })),
})
const list: Vehicles = {
  classes: [
    { code: 'CN', name: 'Container', modes: ['OFCL'] },
    { code: 'UL', name: 'Unit load device', modes: ['ACAO'] },
  ],
  families: [
    { code: 'CNDY', name: 'Dry cargo' },
    { code: 'ULC', name: 'Aircraft container' },
  ],
  vehicles: [
    unit('CNDYGP', 'Dry freight', ['20ST', '20HC', '40ST', '40HC', '45HC', '30ST']),
    unit('ULCAAK', 'AAK container', ['BDQA']),
    unit('ULCLAK', 'LAK container', ['BDQA']),
  ],
}

it('ICON LIBRARY shows a container once for each picture, a ULD once for each type, and asks for what is missing', () => {
  const entries = iconEntries(list)
  const groups = iconGroups(entries, () => false, list)
  const equipment = groups.find(g => g.title === 'EQUIPMENT TYPES')!
  const [containers, ulds] = equipment.inner!
  expect([containers.code, containers.inner![0].code, ulds.code, ulds.inner![0].code]).toEqual([
    'CN',
    'CNDY',
    'UL',
    'ULC',
  ])
  expect(containers.inner![0].items!.map(i => vehicleTitle(i.vehicle!))).toEqual([
    ...['CNDYGP-20FT-DRY FREIGHT', 'CNDYGP-40FT-DRY FREIGHT', 'CNDYGP-40HC-DRY FREIGHT', 'CNDYGP-45FT-DRY FREIGHT'],
    'CNDYGP-30FT-DRY FREIGHT',
  ])
  expect(ulds.inner![0].items!.map(i => i.name)).toEqual(['uld-ulcaak'])
  expect(findIcons(entries, 'ulclak-bdqa', t => t).map(i => i.name)).toEqual(['uld-ulcaak'])
  expect(groups[0].items!.map(i => i.name)).toEqual(['container-cndygp-30'])
  expect(new Set(entries.map(i => i.name)).size).toBe(entries.length)
})

it('APP GRAPHICS SETTINGS shows their 3D models by code, and no picture on the map', () => {
  const groups = graphicGroups(() => false, list)
  const [map, models] = ['MY MAP', '3D MODELS'].map(title => groups.find(g => g.title === title)!)
  expect(JSON.stringify(map)).not.toMatch(/cndygp|ulcaak/i)
  const [cn, ul] = ['CN', 'UL'].map(code => models.inner!.find(g => g.code === code)!.inner![0].items!)
  expect(cn.map(g => g.file)).toEqual([
    ...['cargo-container-20', 'cargo-container-40', 'cargo-container-40', 'container-cndygp-45'].map(
      n => `/models/v1/${n}.glb`,
    ),
  ])
  expect(ul.map(g => g.file)).toEqual(['/models/v1/uld-ulcaak.glb'])
  const cargo = models.inner!.find(g => g.title === 'CARGO')!.items!.map(g => g.name)
  expect([cargo.includes('cargo-container-40'), cargo.includes('cargo-container-flat')]).toEqual([false, true])
})

it('every container and ULD with pictures has all its files, and no file is forgotten', () => {
  const there = (folder: string) =>
    readdirSync(`public/${folder}`)
      .map(f => f.replace(/\.\w+$/, ''))
      .filter(f => /^(container-cn|uld-)/.test(f))
      .sort()
  const all = drawnUnits().sort()
  expect(all.length).toBe(49)
  for (const folder of ['icons/v1/dark', 'icons/v1/light']) expect(there(folder)).toEqual(all)
  const models = all.filter(n => n !== 'uld-ulcake')
  for (const folder of ['models/v1', 'models/v1/pictures']) expect(there(folder)).toEqual(models)
})
