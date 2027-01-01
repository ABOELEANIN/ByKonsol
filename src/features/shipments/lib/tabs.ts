/**
 * The page of a shipment in 5 groups and 22 tabs (docs/adr/0094). Logistics and Customs work on the same page. The tab stands in the
 * address (?tab=), and only the data of the open one is read.
 */
/** What this person has here (public.fn_shipment_tabs) */
export type TabRights = { customs: boolean; costs: boolean; landed: boolean; more: boolean }
type Needs = keyof TabRights
type Tab = { key: string; label: string; needs?: Needs; request?: true }
type Group = { key: string; label: string; tabs: Tab[] }

const customs = (key: string, label: string): Tab => ({ key, label, needs: 'customs' })
const GROUPS: Group[] = [
  {
    ...{ key: 'OVERVIEW', label: 'OVERVIEW' },
    tabs: [
      { key: 'OVERVIEW', label: 'OVERVIEW', request: true },
      { key: 'HISTORY', label: 'ACTIVITY HISTORY', needs: 'more' },
    ],
  },
  {
    ...{ key: 'PAPERS', label: 'GOODS AND PAPERS' },
    tabs: [
      { key: 'ORDERS', label: 'PURCHASE / SALES ORDERS', request: true },
      { key: 'INVOICES', label: 'INVOICES' },
      { key: 'PACKING', label: 'PACKING LISTS' },
      { key: 'SHIPPING', label: 'SHIPPING DOCUMENTS' },
      { key: 'DOCUMENTS', label: 'DOCUMENTS', request: true },
    ],
  },
  {
    ...{ key: 'TRANSPORT', label: 'TRANSPORT' },
    tabs: [
      { key: 'DETAILS', label: 'SHIPMENT DETAILS', request: true },
      { key: 'BOOKING', label: 'BOOKING', request: true },
      { key: 'CONTAINERS', label: 'CONTAINERS', needs: 'more' },
      { key: 'TRACKING', label: 'TRACKING' },
      { key: 'DELIVERY', label: 'DELIVERY' },
    ],
  },
  {
    ...{ key: 'CUSTOMS', label: 'CUSTOMS' },
    tabs: [
      customs('CST_READINESS', 'CUSTOMS READINESS'),
      customs('CST_NUMBERS', 'ACID / UCR'),
      customs('HS', 'HS CLASSIFICATION'),
      customs('DECLARATIONS', 'CUSTOMS DECLARATIONS'),
      customs('APPROVALS', 'REGULATORY APPROVALS'),
      customs('ASSESSMENT', 'CUSTOMS ASSESSMENT'),
      customs('RELEASE', 'CUSTOMS RELEASE'),
      customs('OBLIGATIONS', 'CUSTOMS OBLIGATIONS'),
    ],
  },
  {
    ...{ key: 'COSTS', label: 'COSTS' },
    tabs: [
      { key: 'EXPENSES', label: 'EXPENSES', needs: 'costs' },
      { key: 'LANDED', label: 'LANDED COST', needs: 'landed' },
    ],
  },
]

/** The groups and tabs this person has. A shipping request has no customs, no costs and no journey yet. */
export const groupsFor = (rights: TabRights | null, request: boolean): Group[] =>
  GROUPS.map(g => ({
    ...g,
    tabs: g.tabs.filter(t => (request ? t.request : !t.needs || !!rights?.[t.needs])),
  })).filter(g => g.tabs.length > 0)

/** The tab of the address when this person has it, else the overview */
export const openTab = (groups: Group[], asked: string | undefined) =>
  groups.flatMap(g => g.tabs).find(t => t.key === asked)?.key ?? 'OVERVIEW'
export const groupOf = (groups: Group[], tab: string) => groups.find(g => g.tabs.some(t => t.key === tab)) ?? groups[0]
export const tabHref = (id: string, tab: string) =>
  tab === 'OVERVIEW' ? `/shipments/${id}` : `/shipments/${id}?tab=${tab}`
