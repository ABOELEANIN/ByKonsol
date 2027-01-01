// The built-in menu. Also read on the server, where the address of a page is made from it (lib/address.ts).
import { menuViews } from './menuViews'

export type Role =
  'logistics_director' | 'super_admin' | 'portal_admin' | 'logistics_manager' | 'stakeholder_admin' | 'stakeholder_user'

export type NavItem = { href: string; label: string; icon: string; roles: Role[] }

const ALL: Role[] = ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_admin', 'stakeholder_user']

const ADMINS: Role[] = ['super_admin', 'portal_admin']

/** Process builder pages: Portal Super Admin and Portal Admins only (also while acting as a Portal Customer's
 *  Logistics Manager), never Portal Customers, their users or Logistics Directors (owner rule 21 Dec 2026). */
export const PROCESS_BUILDER = ['/templates', '/assignments', '/admin/process-map']

const MANAGERS: Role[] = ['super_admin', 'portal_admin', 'logistics_manager']

const EXTERNAL: Role[] = ['stakeholder_admin', 'stakeholder_user']

export const platformItems: NavItem[] = [
  { href: '/platform/menu', label: 'MENU LAYOUT', icon: '☰', roles: ['super_admin'] },
  { href: '/platform/organizations', label: 'ORGANIZATIONS', icon: '⬢', roles: ADMINS },
  { href: '/admin/access', label: 'USERS & LOGINS', icon: '◈', roles: ADMINS },
  { href: '/admin/sessions', label: 'SESSIONS', icon: '◷', roles: ADMINS },
  { href: '/lm-ld', label: 'LD/LM MANAGEMENT', icon: '◆', roles: ADMINS },
  { href: '/admin/integrations', label: 'API & INTEGRATION SETTINGS', icon: '⇌', roles: ADMINS },
  { href: '/platform/website', label: 'WEBSITE SETTINGS', icon: '◩', roles: ['super_admin'] },
  { href: '/platform/icons', label: 'APP ICON SETTINGS', icon: '◪', roles: ['super_admin'] },
  { href: '/platform/graphics', label: 'APP GRAPHICS SETTINGS', icon: '◪', roles: ['super_admin'] },
  { href: '/admin/translations', label: 'TRANSLATION SETTINGS', icon: '文', roles: ['super_admin'] },
  { href: '/platform/learning', label: 'AI LOGISTICS MANAGER', icon: '◬', roles: ['super_admin'] },
  { href: '/platform/learning/legal', label: 'AI · LEGAL & REGULATORY', icon: '⚖', roles: ['super_admin'] },
]

export const navItems: NavItem[] = [
  {
    href: '/documentation',
    label: 'DOCUMENTATION',
    icon: '▤',
    roles: [
      'super_admin',
      'portal_admin',
      'logistics_director',
      'logistics_manager',
      'stakeholder_admin',
      'stakeholder_user',
    ],
  },
  { href: '/inbox/personal', label: 'CORPORATE PERSONAL INBOX', icon: '✉', roles: ALL },
  { href: '/inbox/shared', label: 'CORPORATE SHARED INBOX', icon: '✉', roles: ALL },
  { href: '/whatsapp', label: 'WHATSAPP', icon: '✆', roles: ALL },
  { href: '/wecom', label: 'WECOM', icon: '✆', roles: ALL },
  { href: '/dashboard', label: 'DASHBOARD', icon: '◈', roles: MANAGERS },
  // Purchasing and Sales create the shipments (owner, 27 Dec 2026); the database decides who sees which
  { href: '/shipments', label: 'SHIPMENTS', icon: '◧', roles: ALL },
  { href: '/approvals', label: 'APPROVALS', icon: '✓', roles: ALL },
  { href: '/orders/purchase', label: 'PURCHASE ORDERS', icon: '⇲', roles: ALL },
  { href: '/orders/sales', label: 'SALES ORDERS', icon: '⇱', roles: ALL },
  { href: '/portal', label: 'MY PORTAL', icon: '◉', roles: ALL },
  // only these and the Logistics Director, who has it in his own group (owner rule 25 Dec 2026; see mayUseMyMap)
  { href: '/my-map', label: 'MY MAP', icon: '◎', roles: MANAGERS },
  { href: '/templates', label: 'PROCESSES', icon: '◫', roles: ADMINS },
  { href: '/assignments', label: 'STEP ASSIGNMENT', icon: '⇄', roles: ADMINS },
  // Portal Admins only until Panvaya allows in writing that customers see its data (owner, 25 Dec 2026)
  { href: '/container-tracking', label: 'CONTAINER TRACKING', icon: '◍', roles: ADMINS },
  {
    href: '/open-steps',
    label: 'OPEN STEPS',
    icon: '☑',
    roles: ['super_admin', 'portal_admin', 'logistics_director', 'logistics_manager', 'stakeholder_user'],
  },
  {
    href: '/warehouse',
    label: 'WAREHOUSE',
    icon: '▥',
    roles: ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_user'],
  },
  {
    href: '/truck-route',
    label: 'TRUCK ROUTE',
    icon: '⛟',
    roles: ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_user'],
  },
  {
    href: '/customs',
    label: 'CUSTOMS',
    icon: '⛨',
    roles: ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_user'],
  },
  {
    href: '/customs/files',
    label: 'CUSTOMS FILES',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/authorities',
    label: 'GOEIC AND NTRA',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/finance',
    label: 'CUSTOMS FINANCE',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/reconciliation',
    label: 'CUSTOMS RECONCILIATION',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/compliance',
    label: 'COMPLIANCE & DISPUTES',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/custody',
    label: 'CUSTODY & DUTY RECOVERY',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/claims',
    label: 'GUARANTEES & CLAIMS',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/obligations',
    label: 'CUSTOMS OBLIGATIONS',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/settlements',
    label: 'CUSTOMS SETTLEMENTS',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/zones',
    label: 'FREE ZONES',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/economic-zones',
    label: 'ECONOMIC ZONES',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/warehouses',
    label: 'CUSTOMS BONDED WAREHOUSES',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/transit',
    label: 'TRANSIT',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/exports',
    label: 'PERMANENT EXPORTS',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/temporary-exports',
    label: 'TEMPORARY EXPORTS',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/re-exports',
    label: 'RE-EXPORTS',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/re-imports',
    label: 'RE-IMPORTS',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/ida',
    label: 'INDUSTRIAL DEVELOPMENT (IDA)',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/ica',
    label: 'INDUSTRIAL CONTROL (ICA)',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/yearly',
    label: 'YEARLY RECONCILIATION',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/origin',
    label: 'PROOF OF ORIGIN',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/qiz',
    label: 'QUALIFIED ZONES',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/landed-cost',
    label: 'LANDED COST',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/cost-adjustments',
    label: 'LANDED COST ADJUSTMENTS',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/offices',
    label: 'CUSTOMS OFFICES',
    icon: '⚑',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/jobs',
    label: 'BACKGROUND WORK',
    icon: '↻',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/books',
    label: 'CHECK AGAINST THE BOOKS',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/control-tower',
    label: 'CONTROL TOWER',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/reports',
    label: 'CUSTOMS REPORTS',
    icon: '☰',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  {
    href: '/customs/trace',
    label: 'MATERIAL TRACE',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  // the portals of the service providers: only for an organization that is one (lib/visibleMenu.ts)
  { href: '/provider/forwarder', label: 'FREIGHT FORWARDER', icon: '⚓', roles: EXTERNAL },
  { href: '/provider/trucker', label: 'MAINLAND TRUCKER', icon: '⛟', roles: EXTERNAL },
  { href: '/provider/broker', label: 'CUSTOMS BROKER', icon: '⛨', roles: EXTERNAL },
  { href: '/provider-invoices', label: 'INVOICES OF SERVICE PROVIDERS', icon: '▤', roles: MANAGERS },
  { href: '/claim-requests', label: 'CLAIM REQUESTS', icon: '▤', roles: MANAGERS },
  { href: '/external-organizations', label: 'EXTERNAL ORGANIZATIONS', icon: '◍', roles: ALL },
  { href: '/connections', label: 'CONNECTIONS', icon: '⇄', roles: ['logistics_manager'] },
  { href: '/contracts', label: 'CONTRACTS', icon: '▤', roles: MANAGERS },
  { href: '/tariffs', label: 'TARIFFS', icon: '▤', roles: MANAGERS },
  { href: '/external-organization-data', label: 'MY DATA AT CUSTOMERS', icon: '⌂', roles: ['stakeholder_admin'] },
  {
    href: '/organisation',
    label: 'ORGANISATION',
    icon: '⊞',
    roles: ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_admin'],
  },
  {
    href: '/departments',
    label: 'DEPARTMENTS',
    icon: '▤',
    roles: ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_admin'],
  },
  { href: '/profile', label: 'MY PROFILE', icon: '◐', roles: ALL },
  { href: '/settings', label: 'ALL SETTINGS', icon: '⚙', roles: ALL },
  { href: '/document-settings', label: 'DOCUMENT SETTINGS', icon: '▤', roles: ['logistics_manager'] },
  ...menuViews,
]

const reportItems: NavItem[] = [
  { href: '/reports/list', label: 'ALL REPORTS', icon: '☰', roles: MANAGERS },
  { href: '/reports/overview', label: 'OVERVIEW', icon: '◈', roles: MANAGERS },
  { href: '/reports/shipments', label: 'SHIPMENT REGISTER', icon: '◧', roles: MANAGERS },
  { href: '/reports/steps', label: 'STEP PERFORMANCE', icon: '⏱', roles: MANAGERS },
  { href: '/reports/lines', label: 'ORDER LINES', icon: '▤', roles: MANAGERS },
  { href: '/reports/overdue', label: 'OVERDUE NOW', icon: '⚠', roles: MANAGERS },
  { href: '/reports/forwarders', label: 'FORWARDERS & RATES', icon: '⚓', roles: MANAGERS },
  { href: '/reports/tools', label: 'TOOL RESULTS', icon: '◎', roles: MANAGERS },
]

export const adminItems: NavItem[] = [
  { href: '/admin', label: 'ADMIN PANEL', icon: '⬡', roles: MANAGERS },
  { href: '/admin/process-map', label: 'PROCESS MAP', icon: '⬣', roles: ADMINS },
  { href: '/admin/master-data', label: 'MASTER DATA', icon: '⬤', roles: ['super_admin'] },
  { href: '/admin/locations', label: 'LOCATIONS & SITES', icon: '◫', roles: MANAGERS },
  { href: '/admin/goods&services', label: 'GOODS & SERVICES', icon: '◧', roles: MANAGERS },
  { href: '/admin/change-log', label: 'CHANGE LOG SETTINGS', icon: '◉', roles: ['super_admin'] },
  { href: '/admin/tools', label: 'TOOLS', icon: '◎', roles: ['super_admin'] },
  { href: '/admin/integrations', label: 'API & INTEGRATION SETTINGS', icon: '⇌', roles: ADMINS },
]

/** The menu, grouped. Top items stay loose; every group opens and closes with a + / − box. A group with a `parent` is
 *  inside that group. */
type Group = { key: string; label: string; color: string; items: NavItem[]; parent?: string }

const byHref = (list: NavItem[], ...hrefs: string[]) => hrefs.flatMap(h => list.filter(i => i.href === h))

export const TOP: NavItem[] = byHref(
  navItems,
  '/my-map',
  '/dashboard',
  '/open-steps',
  '/approvals',
  '/portal',
  '/documentation',
)

const SETTINGS_COLOR = '#4754E8'

/** Daily work first, setup and administration last (owner, 23 Dec 2026). */
export const GROUPS: Group[] = [
  {
    key: 'mail',
    label: 'MAIL BOX',
    color: '#EF4444',
    items: byHref(navItems, '/inbox/personal', '/inbox/shared', '/whatsapp', '/wecom'),
  },
  {
    key: 'director',
    label: 'DIRECTOR',
    color: '#EAB308',
    items: [
      { href: '/director', label: 'MY ORGANIZATIONS', icon: '◆', roles: ['logistics_director'] },
      { href: '/lm-ld', label: 'LD/LM MANAGEMENT', icon: '◈', roles: ['logistics_director'] },
      { href: '/approvals', label: 'APPROVALS', icon: '✓', roles: ['logistics_director'] },
      { href: '/my-map', label: 'MY MAP', icon: '◎', roles: ['logistics_director'] },
    ],
  },
  // The five areas of the owner's AREA MENU (31 Dec 2026). A group without a module that is on does not show.
  {
    key: 'data',
    label: 'SHARED DATA',
    color: '#4754E8',
    items: [
      ...byHref(navItems, '/organisation', '/external-organizations', '/connections', '/external-organization-data'),
      ...byHref(adminItems, '/admin/goods&services', '/admin/locations', '/admin/master-data'),
    ],
  },
  {
    key: 'contracts',
    label: 'CONTRACTS & TARIFFS',
    color: '#4754E8',
    parent: 'data',
    items: byHref(navItems, '/contracts', '/tariffs'),
  },
  {
    key: 'operations',
    label: 'MYLOGISTICS',
    color: '#129AF1',
    items: byHref(
      navItems,
      '/shipments',
      '/orders/purchase',
      '/orders/sales',
      '/warehouse',
      '/truck-route',
      '/container-tracking',
    ),
  },
  {
    key: 'import-logistics',
    label: 'IMPORT LOGISTICS',
    color: '#129AF1',
    parent: 'operations',
    items: byHref(navItems, '/shipments?module=FIN'),
  },
  {
    key: 'export-logistics',
    label: 'EXPORT LOGISTICS',
    color: '#129AF1',
    parent: 'operations',
    items: byHref(navItems, '/shipments?module=FOU'),
  },
  {
    key: 'mainland-logistics',
    label: 'MAINLAND LOGISTICS',
    color: '#129AF1',
    parent: 'operations',
    items: byHref(navItems, '/shipments?module=LIN', '/shipments?module=LOU'),
  },
  {
    key: 'customs',
    label: 'MYCUSTOMS',
    color: '#14B8A6',
    items: byHref(
      navItems,
      '/customs/control-tower',
      '/customs/files',
      '/customs',
      '/customs/custody',
      '/customs/offices',
      '/customs/jobs',
    ),
  },
  {
    key: 'import-clearance',
    label: 'IMPORT CLEARANCE',
    color: '#14B8A6',
    parent: 'customs',
    items: byHref(
      navItems,
      '/customs/files?way=IMPORT',
      '/customs?way=IMPORT',
      '/customs/authorities',
      '/customs/claims?tab=REFUSED',
    ),
  },
  {
    key: 'export-clearance',
    label: 'EXPORT CLEARANCE',
    color: '#14B8A6',
    parent: 'customs',
    items: byHref(
      navItems,
      '/customs/files?way=EXPORT',
      '/customs?way=EXPORT',
      '/customs/exports',
      '/customs/re-exports',
    ),
  },
  {
    key: 'special',
    label: 'SPECIAL PROCEDURES',
    color: '#14B8A6',
    parent: 'customs',
    items: byHref(
      navItems,
      '/customs/claims?tab=TAD',
      '/customs/claims?tab=DRAWBACK',
      '/customs/claims?tab=MACHINERY',
      '/customs/warehouses',
      '/customs/transit',
      '/customs/temporary-exports',
      '/customs/re-imports',
    ),
  },
  {
    key: 'zones',
    label: 'ZONE MOVEMENTS',
    color: '#14B8A6',
    parent: 'customs',
    items: byHref(navItems, '/customs/zones', '/customs/economic-zones'),
  },
  {
    key: 'compliance',
    label: 'MYCOMPLIANCE',
    color: '#0891B2',
    items: [],
  },
  {
    key: 'trade',
    label: 'ORIGIN AND QIZ',
    color: '#0891B2',
    parent: 'compliance',
    items: byHref(navItems, '/customs/origin', '/customs/qiz'),
  },
  {
    key: 'control',
    label: 'CUSTOMS RECONCILIATION',
    color: '#0891B2',
    parent: 'compliance',
    items: byHref(
      navItems,
      '/customs/reconciliation',
      '/customs/ica',
      '/customs/settlements',
      '/customs/yearly',
      '/customs/trace',
    ),
  },
  {
    key: 'industrial',
    label: 'REGULATORY COMPLIANCE',
    color: '#0891B2',
    parent: 'compliance',
    items: byHref(navItems, '/customs/compliance', '/customs/ida'),
  },
  {
    key: 'finances',
    label: 'MYFINANCES',
    color: '#10B981',
    items: [],
  },
  {
    key: 'landed',
    label: 'LANDED COST',
    color: '#10B981',
    parent: 'finances',
    items: byHref(navItems, '/customs/landed-cost', '/customs/cost-adjustments'),
  },
  {
    key: 'refunds',
    label: 'GUARANTEES AND REFUNDS',
    color: '#10B981',
    parent: 'finances',
    items: byHref(navItems, '/customs/claims', '/customs/finance', '/customs/obligations', '/customs/books'),
  },
  {
    key: 'subsidies',
    label: 'EXPORT SUBSIDIES',
    color: '#10B981',
    parent: 'finances',
    items: byHref(navItems, '/customs/claims?tab=PROGRAMMES', '/customs/claims?tab=FORECAST'),
  },
  {
    key: 'providers',
    label: 'SERVICE PROVIDERS',
    color: '#8844F5',
    items: byHref(
      navItems,
      '/provider/forwarder',
      '/provider/trucker',
      '/provider/broker',
      '/claim-requests',
      '/provider-invoices',
    ),
  },
  {
    key: 'reports',
    label: 'REPORTS',
    color: '#22C55E',
    items: [...byHref(reportItems, '/reports/list', '/reports/lines'), ...byHref(navItems, '/customs/reports')],
  },
  {
    key: 'shipment-reports',
    label: 'SHIPMENT REPORTS',
    color: '#22C55E',
    parent: 'reports',
    items: reportItems.filter(i => !['/reports/list', '/reports/lines'].includes(i.href)),
  },
  {
    key: 'users',
    label: 'ORGANIZATIONS & USERS',
    color: '#8844F5',
    items: byHref(platformItems, '/platform/organizations', '/admin/access', '/lm-ld', '/admin/sessions'),
  },
  {
    key: 'ai',
    label: 'ARTIFICIAL INTELLIGENCE',
    color: '#F97316',
    items: byHref(platformItems, '/platform/learning', '/platform/learning/legal'),
  },
  // Every setting of the app is in SETTINGS (owner, 24 Dec 2026). A form with switches or a few fields is a card on ALL
  // SETTINGS, not a page of its own; only the big screens have a line here.
  {
    key: 'settings',
    label: 'SETTINGS',
    color: SETTINGS_COLOR,
    items: byHref(navItems, '/settings', '/document-settings'),
  },
  {
    key: 'processes',
    parent: 'settings',
    label: 'PROCESS SETTINGS',
    color: SETTINGS_COLOR,
    items: [...byHref(navItems, '/templates', '/assignments'), ...byHref(adminItems, '/admin/process-map')],
  },
  {
    key: 'platform',
    parent: 'settings',
    label: 'PLATFORM',
    color: SETTINGS_COLOR,
    items: byHref(
      platformItems,
      '/platform/website',
      '/platform/icons',
      '/platform/graphics',
      '/admin/translations',
      '/platform/menu',
      '/admin/integrations',
    ),
  },
  {
    key: 'settings-system',
    parent: 'settings',
    label: 'SYSTEM',
    color: SETTINGS_COLOR,
    items: byHref(adminItems, '/admin/change-log', '/admin/tools', '/admin'),
  },
]

export const isActive = (path: string, href: string) =>
  path === href || (href !== '/dashboard' && href !== '/admin' && path.startsWith(href + '/'))

export { ROLE_LABELS as ROLE_LABEL } from '@/shared/lib/roleLabel'

export const ROLE_COLOR: Record<Role, string> = {
  logistics_director: '#EAB308',
  super_admin: '#8844F5',
  portal_admin: '#129AF1',
  logistics_manager: '#22C55E',
  stakeholder_admin: '#F97316',
  stakeholder_user: '#FBBF24',
}

export const modules = [
  { code: 'FOU', label: 'Foreign Outbound', color: '#129AF1' },
  { code: 'FIN', label: 'Foreign Inbound', color: '#8844F5' },
  { code: 'LOU', label: 'Local Outbound', color: '#22C55E' },
  { code: 'LIN', label: 'Local Inbound', color: '#F97316' },
]

/** Every menu entry and built-in group, for the MENU LAYOUT editor. */
export const NAV_CATALOG = () => ({ top: TOP, groups: GROUPS })
