// The icon set: every page and group of the side menu has a picture, and every picture is there for both themes.
import { existsSync } from 'node:fs'
import { expect, it } from 'vitest'
import { GROUPS, TOP, adminItems, modules, navItems, platformItems } from '@/features/navigation/components/sidebarNav'
import { FIELD_TYPES } from '@/features/work/forms'
import { findIcons, iconEntries, iconGroups } from '@/features/platform/lib/iconUses'
import { ownIconsCss } from '@/shared/lib/ownIcons'
import { EQUIPMENT, loadIcon, modesOf } from '@/shared/lib/loadTypes'
import { COMPLIANCE_ICONS, GROUP_ICONS, MODULE_ICONS, NEEDED_ICONS, PAGE_ICONS, pictureOf } from '@/shared/ui/iconMap'
import { ICON_NAMES } from '@/shared/ui/iconNames'
import { FIELD_ICONS } from '@/shared/ui/toolIcons'

// A new page without a picture: add it to NEEDED_ICONS and PAGE_ICONS (iconMap.ts), then the Portal Super Admin sees it
// in ICON LIBRARY and uploads the picture.
it('every menu page, group and module, and every field type has a picture', () => {
  const pages = [...TOP, ...GROUPS.flatMap(g => g.items), ...navItems, ...adminItems, ...platformItems].map(i => i.href)
  expect(pages.filter(h => !PAGE_ICONS[h])).toEqual([])
  expect(GROUPS.filter(g => !GROUP_ICONS[g.key])).toEqual([])
  expect(modules.filter(m => !MODULE_ICONS[m.code])).toEqual([])
  expect(Object.keys(COMPLIANCE_ICONS).sort()).toEqual([
    'BWH',
    'COO',
    'CST',
    'DRW',
    'EDF',
    'EXF',
    'EXT',
    'EZN',
    'FNL',
    'FZN',
    'ICA',
    'IDA',
    'LCM',
    'QIZ',
    'REX',
    'RIM',
    'TAD',
    'TMP',
    'TRN',
  ])
  expect(FIELD_TYPES.filter(f => !FIELD_ICONS[f.type])).toEqual([])
})

it('every picture exists in dark and light', () => {
  const missing = ICON_NAMES.flatMap(n => ['dark', 'light'].map(t => `public/icons/v1/${t}/${pictureOf(n)}.webp`))
  expect(missing.filter(f => !existsSync(f))).toEqual([])
})

it('every mode of transport and type of equipment has a picture, a step of weight or volume has none', () => {
  const codes = [...modesOf('FIN'), ...modesOf('LIN')].map(m => m.code)
  expect([...codes, ...Object.keys(EQUIPMENT)].filter(c => !loadIcon(c))).toEqual([])
  expect(['DOM', 'JMOP', 'JMCL', 'TRCL', 'DEX'].map(loadIcon)).toEqual([
    'truck-jmop',
    'truck-jmop',
    'truck-jmcl',
    'truck-trcl',
    'mode-dex',
  ])
  expect(['<02CBM', '>50KGM', '', null].map(loadIcon)).toEqual([undefined, undefined, undefined, undefined])
})

it('ICON LIBRARY lists every icon once, with the place that shows it', () => {
  const all = iconEntries()
  expect(new Set(all.map(i => i.name)).size).toBe(ICON_NAMES.length + NEEDED_ICONS.length)
  expect(all.filter(i => !i.uses.length).map(i => i.name)).toEqual([])
  const shipments = all.find(i => i.name === 'shipments')
  expect(shipments?.uses).toEqual([
    { place: 'Side menu', area: 'MYLOGISTICS', label: 'SHIPMENTS' },
    { place: 'Website' },
  ])
  // the trucks in their classes, also those whose picture is still missing
  const groups = iconGroups(all, () => false)
  const classes = groups.find(g => g.title === 'Truck type')?.inner?.map(g => [g.title, g.items?.length])
  expect(classes).toEqual([
    ...[
      ['Tomnya', 3],
      ['Dababa', 3],
      ['Jumbo', 3],
    ],
    ...[
      ['Trailer', 9],
      ['Van', 1],
    ],
  ])
  expect(groups[0].items?.map(i => i.name)).toEqual(NEEDED_ICONS.map(n => n.name))
  expect(findIcons(all, 'menu speed', s => s)).toEqual([])
  expect(findIcons(all, 'admin speed', s => s).map(i => i.name)).toEqual(['speed'])
  expect(findIcons(all, 'geschwindigkeit', s => (s === 'SPEED' ? 'Geschwindigkeit' : s)).length).toBe(1)
})

it('an uploaded picture replaces the built-in one, and a name cannot carry style text', () => {
  const at = '2026-12-23T10:00:00Z'
  const css = ownIconsCss([
    { name: 'speed', updated_at: at },
    { name: "x']{}body{display:none}", updated_at: at },
  ])
  expect(css).toContain(`--icon-dark:url(/icons/own/speed/dark/${Date.parse(at)})!important`)
  expect(css).not.toContain('body')
  expect(css).not.toMatch(/['"<>&]/)
})
