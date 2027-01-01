// Which picture stands where. The names of all pictures are in iconNames.ts.
import { pictureFile, type UnitName } from '@/shared/lib/unitPictures'
import type { VehicleName } from '@/shared/lib/vehiclePictures'
import type { ICON_NAMES } from './iconNames'

type PictureName = (typeof ICON_NAMES)[number]

/** Icons the app needs and the set does not have yet. The Portal Super Admin sees them in PLATFORM > ICON LIBRARY and
 *  uploads the picture there; it then shows everywhere without a release. New page, button or module without a picture:
 *  add a line here. `standIn` is the picture shown until then (without it: the drawn sign at that place, or nothing). */
type NeededIcon = { name: IconName; label: string; place: string; standIn?: PictureName }
export const NEEDED_ICONS: readonly NeededIcon[] = []

/** A name of the set, or a vehicle (vehiclePictures.ts), a container or a ULD (unitPictures.ts) */
export type IconName = PictureName | VehicleName | UnitName

/** Pictures drawn again. Browsers keep a picture for a year, so a new one gets a file name of its own. */
const REDRAWN: Partial<Record<IconName, string>> = {
  'customs-zones': 'customs-zones-2',
  'map-full-screen': 'map-full-screen-2',
  'map-tilt': 'map-tilt-2',
  'map-zoom-out': 'map-zoom-out-2',
}
/** The file in public/icons shown for an icon: its own, its stand-in, or null when there is none. */
export function pictureOf(name: IconName): string | null {
  const needed = NEEDED_ICONS.find(n => n.name === name)
  if (needed) return needed.standIn ?? null
  return REDRAWN[name] ?? pictureFile(name)
}

export const PAGE_ICONS: Record<string, IconName> = {
  '/platform/menu': 'menu-layout',
  '/platform/organizations': 'organizations',
  '/admin/access': 'users-and-logins',
  '/admin/sessions': 'sessions',
  '/lm-ld': 'ld-lm-management',
  '/admin/integrations': 'api-integrations',
  '/platform/website': 'website',
  '/admin/translations': 'translation-audit',
  '/platform/learning': 'ai-logistics-manager',
  '/platform/learning/legal': 'ai-legal-and-regulatory',
  '/documentation': 'documentation',
  '/inbox/personal': 'corporate-personal-inbox',
  '/inbox/shared': 'corporate-shared-inbox',
  '/whatsapp': 'whatsapp',
  '/wecom': 'wecom',
  '/connections': 'connections',
  '/contracts': 'contracts-and-tariffs',
  '/tariffs': 'tariffs',
  '/dashboard': 'dashboard',
  '/shipments': 'shipments',
  '/approvals': 'approval',
  '/orders/purchase': 'purchase-orders',
  '/orders/sales': 'sales-orders',
  '/portal': 'my-portal',
  '/provider/forwarder': 'provider-forwarder',
  '/provider/trucker': 'provider-trucker',
  '/provider/broker': 'provider-broker',
  '/claim-requests': 'claim-request',
  '/provider-invoices': 'provider-invoices',
  '/my-map': 'my-map',
  '/templates': 'processes',
  '/assignments': 'step-assignment',
  '/truck-route': 'truck-route',
  '/warehouse': 'module-wms',
  '/container-tracking': 'container-tracking',
  '/customs': 'customs',
  '/customs/custody': 'custody-and-duty-recovery',
  '/customs/claims': 'customs-claims',
  '/customs/obligations': 'customs-obligations',
  '/customs/settlements': 'customs-settlements',
  '/customs/yearly': 'yearly-reconciliation',
  '/customs/zones': 'customs-zones',
  '/customs/economic-zones': 'module-ezn',
  '/customs/warehouses': 'module-bwh',
  '/customs/transit': 'module-trn',
  '/customs/exports': 'module-exf',
  '/customs/temporary-exports': 'module-ext',
  '/customs/re-exports': 'module-rex',
  '/customs/re-imports': 'module-rim',
  '/customs/origin': 'proof-of-origin',
  '/customs/qiz': 'module-qiz',
  '/customs/ica': 'module-ica',
  '/customs/ida': 'module-ida',
  '/customs/landed-cost': 'landed-cost',
  '/customs/cost-adjustments': 'landed-cost-adjustments',
  '/customs/books': 'check-against-books',
  '/customs/jobs': 'background-work',
  '/customs/offices': 'customs-offices',
  '/customs/control-tower': 'control-tower',
  '/customs/trace': 'material-trace',
  '/customs/files': 'customs-files',
  '/customs/authorities': 'goeic-inspection',
  '/customs/finance': 'customs-finance',
  '/customs/compliance': 'compliance-register',
  '/customs/reconciliation': 'customs-reconciliation',
  '/customs/reports': 'reports',
  '/shipments?module=FIN': 'foreign-inbound',
  '/shipments?module=FOU': 'foreign-outbound',
  '/shipments?module=LIN': 'local-inbound',
  '/shipments?module=LOU': 'local-outbound',
  '/customs/files?way=IMPORT': 'customs-files',
  '/customs/files?way=EXPORT': 'customs-files',
  '/customs?way=IMPORT': 'customs',
  '/customs?way=EXPORT': 'customs',
  '/customs/claims?tab=REFUSED': 'module-fnl',
  '/customs/claims?tab=TAD': 'module-tad',
  '/customs/claims?tab=DRAWBACK': 'module-drw',
  '/customs/claims?tab=MACHINERY': 'module-tmp',
  '/customs/claims?tab=PROGRAMMES': 'module-edf',
  '/customs/claims?tab=FORECAST': 'module-edf',
  '/open-steps': 'open-steps',
  '/external-organizations': 'external-organizations',
  '/external-organization-data': 'my-data-at-customers',
  '/organisation': 'organisation',
  '/departments': 'departments',
  '/profile': 'my-profile',
  '/settings': 'settings',
  '/admin/goods&services/setup': 'item-entry-settings',
  '/admin/goods&services/recipes': 'bom-entry-settings',
  '/reports/overview': 'overview',
  '/reports/list': 'overview',
  '/reports/lines': 'shipment-register',
  '/reports/shipments': 'shipment-register',
  '/reports/steps': 'step-performance',
  '/reports/overdue': 'overdue-now',
  '/reports/forwarders': 'forwarders-and-rates',
  '/reports/tools': 'tool-results',
  '/admin': 'admin-panel',
  '/admin/process-map': 'process-map',
  '/admin/master-data': 'master-data',
  '/admin/locations': 'locations',
  '/admin/goods&services': 'goods-and-services',
  '/admin/change-log': 'change-log',
  '/admin/tools': 'tools',
  '/director': 'my-organizations',
  '/platform/icons': 'icon-library',
  '/platform/graphics': 'graphics-library',
  '/admin/data-quality': 'data-quality',
  '/admin/speed': 'speed',
  '/admin/engineering-health': 'engineering-health',
  '/admin/compliance-tests': 'compliance-settings',
}

/** Menu groups, by the key in sidebarNav.tsx. */
export const GROUP_ICONS: Record<string, IconName> = {
  mail: 'mail-box',
  director: 'director',
  operations: 'operations',
  'import-logistics': 'foreign-inbound',
  'export-logistics': 'foreign-outbound',
  'mainland-logistics': 'local-inbound',
  providers: 'service-providers',
  customs: 'customs',
  'import-clearance': 'module-fnl',
  'export-clearance': 'module-exf',
  compliance: 'my-compliance',
  finances: 'my-finances',
  refunds: 'customs-claims',
  subsidies: 'module-edf',
  special: 'special-procedures',
  zones: 'customs-zones',
  control: 'customs-reconciliation',
  industrial: 'module-ica',
  trade: 'proof-of-origin',
  landed: 'landed-cost',
  reports: 'reports',
  'shipment-reports': 'reports',
  data: 'my-organization-data',
  contracts: 'contracts-and-tariffs',
  processes: 'process-setup',
  users: 'organizations-and-users',
  ai: 'artificial-intelligence',
  platform: 'platform',
  settings: 'settings',
  'settings-system': 'admin-panel',
}

export const MODULE_ICONS: Record<string, IconName> = {
  FOU: 'foreign-outbound',
  FIN: 'foreign-inbound',
  LOU: 'local-outbound',
  LIN: 'local-inbound',
}

/** The badges beside the titles of the four groups (moduleGroups.ts); LOG is a container on a crane hook. */
export const GROUP_BADGES: Record<string, IconName> = {
  LOG: 'module-log',
  CST: 'module-cst',
  CMP: 'my-compliance',
  FNC: 'my-finances',
}

export const COMPLIANCE_ICONS: Record<string, IconName> = {
  CST: 'module-cst',
  LCM: 'module-lcm',
  EDF: 'module-edf',
  FNL: 'module-fnl',
  QIZ: 'module-qiz',
  COO: 'module-coo',
  DRW: 'module-drw',
  TAD: 'module-tad',
  FZN: 'module-fzn',
  EZN: 'module-ezn',
  BWH: 'module-bwh',
  TRN: 'module-trn',
  EXF: 'module-exf',
  EXT: 'module-ext',
  REX: 'module-rex',
  RIM: 'module-rim',
  TMP: 'module-tmp',
  ICA: 'module-ica',
  IDA: 'module-ida',
}
