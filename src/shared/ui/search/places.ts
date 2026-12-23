// What the portal search knows without asking the server: the pages, the actions and the kinds of things it finds.
export type Hit = { type: string; id: string; title: string; sub?: string; href: string; keys?: string }

export const PAGES: Hit[] = [
  ['Home', '/home', 'start landing'],
  ['Corporate Personal Inbox', '/inbox/personal', 'email mail messages my inbox personal'],
  ['Corporate Shared Inbox', '/inbox/shared', 'email mail messages shared mailbox function'],
  ['Dashboard', '/dashboard', 'kpi overview numbers'],
  ['Shipments', '/shipments', 'FOU FIN LOU LIN foreign local inbound outbound'],
  ['Purchase Orders', '/orders/purchase', 'PO purchasing suppliers vendors buy'],
  ['Sales Orders', '/orders/sales', 'SO sales customers clients sell'],
  ['My Portal', '/portal', 'queue tasks my work'],
  ['Processes', '/templates', 'templates workflow flow builder'],
  ['Step Assignment', '/assignments', 'assign steps owners'],
  [
    'External Organizations',
    '/external-organizations',
    'external organizations partners parties LSP forwarder broker trucker supplier vendor customer',
  ],
  ['Organisation', '/organisation', 'org chart structure sso'],
  ['Departments', '/organisation', 'teams functions members'],
  ['Email Setup', '/email-setup', 'mailbox gmail outlook microsoft google oauth imap smtp'],
  ['Settings', '/settings', 'ai key preferences'],
  ['Organizations', '/platform/organizations', 'organizations organisations companies clients tenants customers'],
  ['Users & Logins', '/admin/access', 'people accounts passwords reset'],
  ['WhatsApp', '/whatsapp', 'whatsapp messages alerts'],
  ['WeCom', '/wecom', 'wecom wechat weixin messages chat china'],
  ['WeCom Setup', '/wecom-setup', 'wecom wechat connect corp id secret callback relay account'],
  ['WhatsApp Setup', '/whatsapp-setup', 'whatsapp link phone mobile alerts number meta token connect'],
  ['Website', '/platform/website', 'public site content'],
  ['AI Logistics Manager', '/platform/learning', 'ai logistics manager learning engine knowledge training silent'],
  ['Admin Overview', '/admin', 'administration'],
  ['Process Map', '/admin/process-map', 'map flows'],
  ['Master Data', '/admin/master-data', 'countries ports airports uom codes tables'],
  ['Locations', '/admin/locations', 'warehouses sites ports'],
  ['Goods & Services', '/admin/goods&services', 'items products sku hs codes'],
  ['Contracts & Tariffs', '/contracts', 'demurrage detention storage free days prices shipping line port'],
  ['Change Log', '/admin/change-log', 'audit history'],
  ['Tools', '/admin/tools', 'utilities'],
].map(([title, href, keys]) => ({ type: 'Page', id: href, title, href, keys }))

export const ACTIONS: Hit[] = [
  ['New shipment', '/shipments/new', 'create add booking'],
  ['Download purchase order form', '/orders/purchase', 'excel template upload import po'],
  ['Download sales order form', '/orders/sales', 'excel template upload import so'],
  ['New organization', '/platform/organizations', 'organization organisation company create add client tenant'],
  ['Reset a Logistics Manager password', '/admin/access?q=logistics%20manager', 'password login forgot'],
  ['People awaiting a login', '/admin/access?status=awaiting', 'invites pending create login'],
  ['New external organization', '/external-organizations/new', 'create add lsp partner external organization'],
  ['Connect a mailbox', '/email-setup', 'email gmail outlook'],
].map(([title, href, keys]) => ({ type: 'Action', id: `a:${title}`, title, href, keys }))

export const SCOPES: { key: string; label: string; types: string[] }[] = [
  { key: 'all', label: 'Everything', types: [] },
  { key: 'pages', label: 'Pages & actions', types: ['Page', 'Action'] },
  { key: 'companies', label: 'Organizations', types: ['Organization'] },
  { key: 'people', label: 'People', types: ['Person'] },
  { key: 'shipments', label: 'Shipments', types: ['Shipment'] },
  { key: 'orders', label: 'Orders', types: ['Purchase order', 'Sales order'] },
  {
    key: 'data',
    label: 'Master data',
    types: ['External organization', 'Party', 'Location', 'Goods/service', 'Department', 'Process'],
  },
  { key: 'email', label: 'Email', types: ['Email'] },
]
const TYPE_COLOR: Record<string, string> = {
  Page: '#94A3B8',
  Action: '#22C55E',
  Organization: '#A855F7',
  Person: '#38BDF8',
  Shipment: '#F97316',
  'External organization': '#FBBF24',
  Party: '#FBBF24',
  'Purchase order': '#F97316',
  'Sales order': '#22C55E',
  Location: '#2DD4BF',
  'Goods/service': '#2DD4BF',
  Process: '#6366F1',
  Department: '#6366F1',
  Email: '#EC4899',
}
const GROUP_LABEL: Record<string, string> = {
  Page: 'PAGES',
  Action: 'ACTIONS',
  Organization: 'ORGANIZATIONS',
  Person: 'PEOPLE',
  Shipment: 'SHIPMENTS',
  'Purchase order': 'PURCHASE ORDERS',
  'Sales order': 'SALES ORDERS',
  'External organization': 'EXTERNAL ORGANIZATIONS',
  Party: 'PARTIES',
  Location: 'LOCATIONS',
  'Goods/service': 'GOODS & SERVICES',
  Process: 'PROCESSES',
  Department: 'DEPARTMENTS',
  Email: 'EMAIL',
}

export const typeColor = (type: string) => TYPE_COLOR[type]
/** The heading above the finds of one kind. */
export const typeHeading = (type: string) => GROUP_LABEL[type] || type.toUpperCase()
