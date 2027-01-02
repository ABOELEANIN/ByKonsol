// What ICON LIBRARY lists: every icon of the app and the places that show it.
import { NAV_CATALOG } from '@/features/navigation/catalog'
import { FIELD_TYPES } from '@/features/work/forms'
import { LOAD_TYPES, OTHER_MODES } from '@/shared/lib/loadTypes'
import { groupOf, MODULE_GROUPS } from '@/shared/lib/moduleGroups'
import {
  COMPLIANCE_ICONS,
  GROUP_ICONS,
  GROUP_BADGES,
  MODULE_ICONS,
  NEEDED_ICONS,
  PAGE_ICONS,
  type IconName,
} from '@/shared/ui/iconMap'
import type { Vehicles } from '@/shared/lib/vehicles'
import { ICON_NAMES } from '@/shared/ui/iconNames'
import { FIELD_ICONS, WEBSITE_ICONS, WORKFLOW_ICONS } from '@/shared/ui/toolIcons'
import { grouped, holds, type Group } from './groups'
import { isContainerOrUld, libraryVehicles, vehicleGroups, type LibraryVehicle } from './vehicleGroups'

/** `place` and `label` are interface texts; an icon without a label is told apart by its place. */
export type IconUse = { place: string; label?: string; area?: string }
/** `vehicle`: the icon of a vehicle, which goes by its code and description */
export type IconEntry = { name: IconName; needed: boolean; uses: IconUse[]; vehicle?: LibraryVehicle }

const WORKFLOW_LABELS: Record<keyof typeof WORKFLOW_ICONS, string> = {
  START: 'TRIGGER',
  TASK: 'TASK',
  DECISION: 'YES / NO',
  APPROVAL: 'APPROVAL',
  CONDITION: 'IF / ELSE',
  WAIT: 'WAIT',
  EMAIL: 'EMAIL',
  WEBHOOK: 'OUTSIDE TOOL',
  NOTIFY: 'NOTIFY',
  END: 'END',
  SUBFLOW: 'SUB-WORKFLOW',
  AI_AGENT: 'AI WORKER',
  AI_ROUTER: 'AI SORTER',
  AI_EXTRACT: 'AI READER',
  AI_WRITE: 'AI WRITER',
  AI_GUARD: 'SAFETY CHECK',
}

const BUTTONS: [IconName, IconUse][] = [
  ['search', { place: 'Buttons', label: 'Search' }],
  ['refresh', { place: 'Buttons', label: 'Refresh' }],
  ['download', { place: 'Buttons', label: 'Refresh' }],
  ['dark-mode', { place: 'Buttons', label: 'DARK' }],
  ['light-mode', { place: 'Buttons', label: 'LIGHT' }],
  ['act-as', { place: 'Buttons', label: 'ACT AS' }],
  ['sign-out', { place: 'Buttons', label: 'SIGN OUT' }],
  ['sidebar', { place: 'Side menu' }],
  ['bykonsol', { place: 'Side menu' }],
  ['my-profile', { place: 'Page', label: 'MY PROFILE' }],
  ['email-setup', { place: 'Page', label: 'ALL SETTINGS' }],
  ['whatsapp-setup', { place: 'Page', label: 'ALL SETTINGS' }],
  ['wecom-setup', { place: 'Page', label: 'ALL SETTINGS' }],
  ['super-admin-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['order-entry-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['item-entry-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['bom-entry-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['external-organization-entry-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['location-entry-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['user-module-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['company-profile-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['logistics-modules-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['compliance-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['exchange-rate-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['system-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['status-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['time-zone-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['document-settings', { place: 'Page', label: 'ALL SETTINGS' }],
  ['demo-organizations', { place: 'Page', label: 'ALL SETTINGS' }],
  ['departments', { place: 'Page', label: 'DEPARTMENTS' }],
  ['data-quality', { place: 'ADMIN PANEL', label: 'DATA QUALITY' }],
  ['speed', { place: 'ADMIN PANEL', label: 'SPEED' }],
  ['engineering-health', { place: 'ADMIN PANEL', label: 'ENGINEERING HEALTH' }],
  ['edit', { place: 'Buttons', label: 'EDIT' }],
  ['upgrade', { place: 'Buttons', label: 'UPGRADE TO PORTAL CUSTOMER' }],
  ['folder', { place: 'Page', label: 'Inbox' }],
  ['warning', { place: 'Page', label: 'Inbox' }],
  ['lock', { place: 'Page', label: 'DEPARTMENTS' }],
  ['key', { place: 'Page', label: 'Key column' }],
  ['pin', { place: 'Workflow editor', label: 'Pinned' }],
  ['create-with-ai', { place: 'Workflow editor', label: 'DESCRIBE THE WORKFLOW' }],
  ['shipping-request', { place: 'Page', label: 'NEW SHIPPING REQUEST' }],
  ['the-movement', { place: 'THE PLAN', label: 'THE MOVEMENT' }],
  ['the-service', { place: 'THE PLAN', label: 'THE SERVICE' }],
  ['the-tender', { place: 'THE PLAN', label: 'THE TENDER' }],
  ['the-shipment', { place: 'Page', label: 'THE SHIPMENT' }],
  ['quote-comparison', { place: 'THE PLAN', label: 'THE COMPARISON' }],
  ['unit-cbm', { place: 'EQUIPMENT TYPES', label: 'Cubic metre' }],
  ['unit-kgm', { place: 'EQUIPMENT TYPES', label: 'Kilogram' }],
  ['container-20gp', { place: 'EQUIPMENT TYPES', label: '20 ft container' }],
  ['container-40gp', { place: 'EQUIPMENT TYPES', label: '40 ft container' }],
  ['container-40hc', { place: 'EQUIPMENT TYPES', label: '40 ft high cube container' }],
  ['container-20ot', { place: 'EQUIPMENT TYPES', label: '20 ft open top container' }],
  ['container-40ot', { place: 'EQUIPMENT TYPES', label: '40 ft open top container' }],
  ['container-20rf', { place: 'EQUIPMENT TYPES', label: '20 ft reefer container' }],
  ['container-40rf', { place: 'EQUIPMENT TYPES', label: '40 ft reefer container' }],
  ['container-20fr', { place: 'EQUIPMENT TYPES', label: '20 ft flat rack' }],
  ['container-40fr', { place: 'EQUIPMENT TYPES', label: '40 ft flat rack' }],
  ['container-20tk', { place: 'EQUIPMENT TYPES', label: '20 ft tank container' }],
  ['settings', { place: 'MY MAP', label: 'Settings' }],
  ['map-routes', { place: 'MY MAP', label: 'Routes' }],
  ['map-replay', { place: 'MY MAP', label: 'Replay' }],
  ['customs', { place: 'MY MAP', label: 'Customs' }],
  ['map-full-screen', { place: 'MY MAP', label: 'Full screen' }],
  ['map-compass', { place: 'MY MAP', label: 'North up, reset the view' }],
  ['map-tilt', { place: 'MY MAP', label: 'Tilt the view' }],
  ['map-from-above', { place: 'MY MAP', label: 'View from above' }],
  ['map-home', { place: 'MY MAP', label: 'Back to my country' }],
  ['map-zoom-in', { place: 'MY MAP', label: 'Zoom in' }],
  ['map-zoom-out', { place: 'MY MAP', label: 'Zoom out' }],
  ['map-close-up', { place: 'MY MAP', label: 'Close-up view' }],
  ['map-status-in-transit', { place: 'MY MAP', label: 'In transit' }],
  ['map-status-at-customs', { place: 'MY MAP', label: 'At customs' }],
  ['map-status-delayed', { place: 'MY MAP', label: 'Delayed' }],
  ['map-turn-left', { place: 'MY MAP', label: 'Turn left' }],
  ['map-turn-right', { place: 'MY MAP', label: 'Turn right' }],
]

/** The order of the groups; one that is not named here comes first */
const PLACES = [
  ...['Side menu', 'ALL SETTINGS', 'ADMIN PANEL', ...MODULE_GROUPS.map(g => g.title), 'THE PLAN', 'MY MAP'],
  ...['Mode of transport', 'Load type', 'VEHICLES', 'EQUIPMENT TYPES', 'Workflow editor', 'Form builder'],
  ...['Buttons', 'Page', 'Website'],
]

type Add = (name: IconName | undefined, use: IconUse) => void

/** Every page and group of the side menu, under its menu area */
function addMenu(add: Add) {
  const { top, groups } = NAV_CATALOG()
  for (const p of top) add(PAGE_ICONS[p.href], { place: 'Side menu', label: p.label, area: 'Main menu' })
  for (const g of groups) {
    const area = groups.find(x => x.key === g.parent)?.label ?? g.label
    for (const p of g.items) add(PAGE_ICONS[p.href], { place: 'Side menu', label: p.label, area })
  }
  for (const g of groups)
    add(GROUP_ICONS[g.key], {
      ...{ place: 'Side menu', label: g.label },
      area: groups.find(x => x.key === g.parent)?.label ?? g.label,
    })
}

export function iconEntries(all: Vehicles | null = null): IconEntry[] {
  const uses = new Map<IconName, IconUse[]>()
  const add: Add = (name, use) => {
    if (!name) return
    const list = uses.get(name) ?? []
    if (!list.some(u => u.place === use.place && u.label === use.label)) list.push(use)
    uses.set(name, list)
  }
  addMenu(add)
  for (const g of MODULE_GROUPS) add(GROUP_BADGES[g.code], { place: g.title, label: g.code })
  for (const [code, name] of Object.entries(MODULE_ICONS)) add(name, { place: 'LOGISTICS MODULES', label: code })
  for (const [code, name] of Object.entries(COMPLIANCE_ICONS)) add(name, { place: groupOf(code).title, label: code })
  for (const kind of Object.keys(WORKFLOW_ICONS) as (keyof typeof WORKFLOW_ICONS)[])
    add(WORKFLOW_ICONS[kind], { place: 'Workflow editor', label: WORKFLOW_LABELS[kind] })
  for (const f of FIELD_TYPES) add(FIELD_ICONS[f.type], { place: 'Form builder', label: f.label })
  for (const [name, use] of BUTTONS) add(name, use)
  LOAD_TYPES.forEach(l => add(l.icon, { place: 'Load type', label: l.label }))
  OTHER_MODES.forEach(m => add(m.icon, { place: 'Mode of transport', label: m.label }))
  // A ULD that has no picture of its own yet (unitPictures.ts)
  add('mode-afr', { place: 'EQUIPMENT TYPES', label: 'ULDs' })
  for (const name of Object.values(WEBSITE_ICONS)) add(name, { place: 'Website' })
  const needed = NEEDED_ICONS.map(n => ({ name: n.name, needed: true, uses: [{ place: n.place, label: n.label }] }))
  const vehicles = libraryVehicles(all).map(vehicle => ({
    ...{ name: vehicle.name, needed: !vehicle.drawn, vehicle },
    uses: [{ place: isContainerOrUld(vehicle) ? 'EQUIPMENT TYPES' : 'VEHICLES', label: vehicle.description }],
  }))
  const others = ICON_NAMES.filter(name => !vehicles.some(v => v.name === name))
  return [...needed, ...others.map(name => ({ name, needed: false, uses: uses.get(name) ?? [] })), ...vehicles]
}

/** The groups of ICON LIBRARY: what is missing, then every icon under the place that shows it first. The icons of the side
 *  menu stand under their menu group, the vehicles under class and family, also one that has no picture yet. */
export function iconGroups(
  all: IconEntry[],
  uploaded: (name: string) => boolean,
  vehicles: Vehicles | null = null,
): Group<IconEntry>[] {
  const missing = all.filter(i => i.needed && !uploaded(i.name))
  const there = all.filter(i => !missing.includes(i) && !i.vehicle)
  const inClasses = (place: string) =>
    vehicleGroups(
      vehicles,
      all.filter(i => i.vehicle && i.uses[0].place === place),
      i => i.vehicle!,
    )
  const pathOf = ({ uses: [use] }: IconEntry) => {
    if (use.area) return [use.place, use.area]
    return [use.label === 'ALL SETTINGS' ? use.label : use.place]
  }
  return [
    {
      title: 'ICONS NEEDED',
      hint: 'These places have no picture of their own yet. New pages are added here as the app grows. Until you upload a picture, the nearest icon or a simple sign is shown.',
      items: missing,
    },
    ...[...grouped(there, pathOf), { title: 'VEHICLES' }]
      .map(g => ({ ...g, inner: [...(g.inner ?? []), ...inClasses(g.title)] }))
      .sort((a, b) => PLACES.indexOf(a.title) - PLACES.indexOf(b.title)),
  ]
}

/** The icons whose name, place or label holds every word typed; `t` gives the texts in the language on screen. */
export function findIcons(list: IconEntry[], typed: string, t: (s: string) => string): IconEntry[] {
  return list.filter(i => {
    const text = [
      i.name,
      i.vehicle?.code,
      i.vehicle?.find,
      ...i.uses.flatMap(u => [u.place, u.label ?? '', t(u.place), u.label ? t(u.label) : '']),
    ]
    return holds(text.join(' '), typed)
  })
}
