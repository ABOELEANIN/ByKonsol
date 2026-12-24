'use client'

export type Role =
  'logistics_director' | 'super_admin' | 'portal_admin' | 'logistics_manager' | 'stakeholder_admin' | 'stakeholder_user'

export type NavItem = { href: string; label: string; icon: string; roles: Role[] }

const ALL: Role[] = ['super_admin', 'portal_admin', 'logistics_manager', 'stakeholder_admin', 'stakeholder_user']

const ADMINS: Role[] = ['super_admin', 'portal_admin']

/** Process builder pages: Portal Super Admin and Portal Admins only (also while acting as a Portal Customer's
 *  Logistics Manager), never Portal Customers, their users or Logistics Directors (owner rule 21 Dec 2026). */
export const PROCESS_BUILDER = ['/templates', '/assignments', '/admin/process-map']

const MANAGERS: Role[] = ['super_admin', 'portal_admin', 'logistics_manager']

/** The cards of one organization: its Logistics Manager, and the Portal Super Admin for the organization they pick. */
const ORGANIZATION_CARDS: Role[] = ['super_admin', 'logistics_manager']

export const platformItems: NavItem[] = [
  { href: '/platform/menu', label: 'MENU LAYOUT', icon: '☰', roles: ['super_admin'] },
  { href: '/platform/organizations', label: 'ORGANIZATIONS', icon: '⬢', roles: ADMINS },
  { href: '/admin/access', label: 'USERS & LOGINS', icon: '◈', roles: ADMINS },
  { href: '/admin/sessions', label: 'SESSIONS', icon: '◷', roles: ADMINS },
  { href: '/admin/settings', label: 'SUPER ADMIN SETTINGS', icon: '⚙', roles: ['super_admin'] },
  { href: '/lm-ld', label: 'LD/LM MANAGEMENT', icon: '◆', roles: ADMINS },
  { href: '/admin/integrations', label: 'API & INTEGRATION SETTINGS', icon: '⇌', roles: ADMINS },
  { href: '/platform/website', label: 'WEBSITE SETTINGS', icon: '◩', roles: ['super_admin'] },
  { href: '/platform/icons', label: 'APP ICON SETTINGS', icon: '◪', roles: ['super_admin'] },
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
  { href: '/shipments', label: 'SHIPMENTS', icon: '◧', roles: MANAGERS },
  { href: '/orders/purchase', label: 'PURCHASE ORDERS', icon: '⇲', roles: ALL },
  { href: '/orders/sales', label: 'SALES ORDERS', icon: '⇱', roles: ALL },
  { href: '/portal', label: 'MY PORTAL', icon: '◉', roles: ALL },
  { href: '/my-map', label: 'MY MAP', icon: '◎', roles: ALL },
  { href: '/templates', label: 'PROCESSES', icon: '◫', roles: ADMINS },
  { href: '/assignments', label: 'STEP ASSIGNMENT', icon: '⇄', roles: ADMINS },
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
    href: '/customs/zones',
    label: 'FREE & ECONOMIC ZONES',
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
    href: '/customs/landed-cost',
    label: 'LANDED COST',
    icon: '⚖',
    roles: ['super_admin', 'portal_admin', 'logistics_manager'],
  },
  { href: '/external-organizations', label: 'EXTERNAL ORGANIZATIONS', icon: '◍', roles: ALL },
  { href: '/contracts', label: 'CONTRACTS & TARIFFS', icon: '▤', roles: MANAGERS },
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
  { href: '/email-setup', label: 'E-MAIL SETTINGS', icon: '⚙', roles: ALL },
  { href: '/whatsapp-setup', label: 'WHATSAPP SETTINGS', icon: '⚙', roles: ALL },
  { href: '/wecom-setup', label: 'WECOM SETTINGS', icon: '⚙', roles: ['super_admin', 'portal_admin'] },
  { href: '/profile', label: 'MY PROFILE', icon: '◐', roles: ALL },
  { href: '/settings', label: 'ALL SETTINGS', icon: '⚙', roles: MANAGERS },
  { href: '/settings/account', label: 'ACCOUNT SETTINGS', icon: '⚙', roles: MANAGERS },
  { href: '/settings/appearance', label: 'APPEARANCE SETTINGS', icon: '⚙', roles: MANAGERS },
  { href: '/settings/my-map', label: 'MY MAP SETTINGS', icon: '⚙', roles: ALL },
  { href: '/settings/mail-documents', label: 'MAIL & DOCUMENTS ON / OFF', icon: '⚙', roles: ORGANIZATION_CARDS },
  { href: '/settings/order-entry', label: 'ORDER ENTRY SETTINGS', icon: '⚙', roles: ORGANIZATION_CARDS },
  { href: '/settings/compliance', label: 'COMPLIANCE SETTINGS', icon: '⚙', roles: ORGANIZATION_CARDS },
  { href: '/settings/exchange-rates', label: 'EXCHANGE RATE SETTINGS', icon: '⚙', roles: ADMINS },
  { href: '/settings/system', label: 'SYSTEM SETTINGS', icon: '⚙', roles: MANAGERS },
  { href: '/document-settings', label: 'DOCUMENT SETTINGS', icon: '▤', roles: ['logistics_manager'] },
]

const reportItems: NavItem[] = [
  { href: '/reports/overview', label: 'OVERVIEW', icon: '◈', roles: MANAGERS },
  { href: '/reports/shipments', label: 'SHIPMENT REGISTER', icon: '◧', roles: MANAGERS },
  { href: '/reports/steps', label: 'STEP PERFORMANCE', icon: '⏱', roles: MANAGERS },
  { href: '/reports/overdue', label: 'OVERDUE NOW', icon: '⚠', roles: MANAGERS },
  { href: '/reports/forwarders', label: 'FORWARDERS & RATES', icon: '⚓', roles: MANAGERS },
  { href: '/reports/tools', label: 'TOOL RESULTS', icon: '◎', roles: MANAGERS },
]

export const adminItems: NavItem[] = [
  { href: '/admin', label: 'ADMIN PANEL', icon: '⬡', roles: MANAGERS },
  { href: '/admin/process-map', label: 'PROCESS MAP', icon: '⬣', roles: ADMINS },
  { href: '/admin/master-data', label: 'MASTER DATA', icon: '⬤', roles: ['super_admin'] },
  { href: '/admin/locations', label: 'LOCATIONS', icon: '◫', roles: MANAGERS },
  { href: '/admin/goods&services', label: 'GOODS & SERVICES', icon: '◧', roles: MANAGERS },
  { href: '/admin/goods&services/setup', label: 'ITEM ENTRY SETTINGS', icon: '⚙', roles: MANAGERS },
  { href: '/admin/goods&services/recipes', label: 'BOM ENTRY SETTINGS', icon: '⚙', roles: MANAGERS },
  { href: '/admin/change-log', label: 'CHANGE LOG SETTINGS', icon: '◉', roles: ['super_admin'] },
  { href: '/admin/tools', label: 'TOOLS', icon: '◎', roles: ['super_admin'] },
  { href: '/admin/integrations', label: 'API & INTEGRATION SETTINGS', icon: '⇌', roles: ADMINS },
]

/** The menu, grouped. Top items stay loose; every group opens and closes with a + / − box. A group with a `parent` is
 *  inside that group. */
type Group = { key: string; label: string; color: string; items: NavItem[]; parent?: string }

const byHref = (list: NavItem[], ...hrefs: string[]) => hrefs.flatMap(h => list.filter(i => i.href === h))

export const TOP: NavItem[] = byHref(navItems, '/my-map', '/dashboard', '/portal', '/documentation')

const SETTINGS_COLOR = '#6366F1'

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
      { href: '/my-map', label: 'MY MAP', icon: '◎', roles: ['logistics_director'] },
    ],
  },
  {
    key: 'operations',
    label: 'OPERATIONS',
    color: '#38BDF8',
    items: byHref(navItems, '/shipments', '/orders/purchase', '/orders/sales', '/truck-route'),
  },
  {
    key: 'customs',
    label: 'CUSTOMS & COMPLIANCE',
    color: '#14B8A6',
    items: byHref(
      navItems,
      '/customs',
      '/customs/custody',
      '/customs/claims',
      '/customs/zones',
      '/customs/origin',
      '/customs/landed-cost',
    ),
  },
  { key: 'reports', label: 'REPORTS', color: '#22C55E', items: reportItems },
  {
    key: 'data',
    label: 'MY ORGANIZATION DATA',
    color: '#6366F1',
    items: [
      ...byHref(navItems, '/organisation', '/external-organizations', '/contracts', '/external-organization-data'),
      ...byHref(adminItems, '/admin/goods&services', '/admin/locations', '/admin/master-data'),
    ],
  },
  {
    key: 'users',
    label: 'ORGANIZATIONS & USERS',
    color: '#A855F7',
    items: byHref(platformItems, '/platform/organizations', '/admin/access', '/lm-ld', '/admin/sessions'),
  },
  {
    key: 'ai',
    label: 'ARTIFICIAL INTELLIGENCE',
    color: '#F97316',
    items: byHref(platformItems, '/platform/learning', '/platform/learning/legal'),
  },
  // Every setting of the app is in SETTINGS, in groups of its own (owner, 24 Dec 2026).
  { key: 'settings', label: 'SETTINGS', color: SETTINGS_COLOR, items: byHref(navItems, '/settings') },
  {
    key: 'settings-account',
    parent: 'settings',
    label: 'MY ACCOUNT',
    color: SETTINGS_COLOR,
    items: byHref(navItems, '/settings/account', '/settings/appearance', '/settings/my-map'),
  },
  {
    key: 'settings-messages',
    parent: 'settings',
    label: 'MESSAGES',
    color: SETTINGS_COLOR,
    items: byHref(navItems, '/email-setup', '/whatsapp-setup', '/wecom-setup', '/settings/mail-documents'),
  },
  {
    key: 'settings-entry',
    parent: 'settings',
    label: 'DATA ENTRY',
    color: SETTINGS_COLOR,
    items: [
      ...byHref(navItems, '/settings/order-entry'),
      ...byHref(adminItems, '/admin/goods&services/setup', '/admin/goods&services/recipes'),
      ...byHref(navItems, '/document-settings', '/settings/compliance', '/settings/exchange-rates'),
    ],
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
    items: [
      ...byHref(navItems, '/settings/system'),
      ...byHref(platformItems, '/admin/settings'),
      ...byHref(adminItems, '/admin/change-log', '/admin/tools', '/admin'),
    ],
  },
]

export const isActive = (path: string, href: string) =>
  path === href || (href !== '/dashboard' && href !== '/admin' && path.startsWith(href + '/'))

export { ROLE_LABELS as ROLE_LABEL } from '@/shared/lib/roleLabel'

export const ROLE_COLOR: Record<Role, string> = {
  logistics_director: '#EAB308',
  super_admin: '#A855F7',
  portal_admin: '#38BDF8',
  logistics_manager: '#22C55E',
  stakeholder_admin: '#F97316',
  stakeholder_user: '#FBBF24',
}

export const modules = [
  { code: 'FOU', label: 'Foreign Outbound', color: '#38BDF8' },
  { code: 'FIN', label: 'Foreign Inbound', color: '#A855F7' },
  { code: 'LOU', label: 'Local Outbound', color: '#22C55E' },
  { code: 'LIN', label: 'Local Inbound', color: '#F97316' },
]

/** Every menu entry and built-in group, for the MENU LAYOUT editor. */
export const NAV_CATALOG = () => ({ top: TOP, groups: GROUPS })
