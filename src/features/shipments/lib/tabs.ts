/**
 * The page of a shipment in 5 groups and 22 tabs (docs/adr/0094). Logistics and Customs work on the same page. The tab stands in the
 * address (?tab=), and only the data of the open one is read.
 */
/** What this person has here (public.fn_shipment_tabs) */
export type TabRights = Record<Needs, boolean> & { states?: Record<string, TabState> | null }
type Needs = 'customs' | 'costs' | 'landed' | 'more'
/** Done, still open, or not needed for this shipment (cst.fn_tab_states) */
export type TabState = 'DONE' | 'OPEN' | 'NONE'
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

/** How many tabs of a group are still open */
export const openOnes = (group: Group, states: TabRights['states']) =>
  group.tabs.filter(t => states?.[t.key] === 'OPEN').length

const OPEN: Record<string, string> = {
  ORDERS: 'No goods are chosen yet.',
  INVOICES: 'No invoice is linked to this shipment yet.',
  PACKING: 'The packing list does not hold all goods yet.',
  SHIPPING: 'The number of the transport document is missing.',
  CONTAINERS: 'No container is entered for this shipment yet.',
  CST_READINESS: 'The customs file is not ready yet.',
  CST_NUMBERS: 'The number is not entered yet.',
  HS: 'Customs has not confirmed every HS code yet.',
  DECLARATIONS: 'Some goods have no declaration yet.',
  APPROVALS: 'An answer, a valid approval or a registration is missing.',
  ASSESSMENT: 'Customs has not assessed everything yet.',
  RELEASE: 'Customs has not released everything yet.',
  OBLIGATIONS: 'Something is still owed, under customs control, stopped or disputed.',
}
const NONE: Record<string, string> = {
  CONTAINERS: 'This shipment does not fill a container of its own.',
  CST_NUMBERS: 'This shipment needs no ACID.',
  APPROVALS: 'No authority is asked for this shipment.',
  OBLIGATIONS: 'Nothing is declared yet.',
}
/** The state of a tab in words: done, open and what is missing, or not needed and why */
export function stateOf(tab: string, states: TabRights['states']) {
  const state = states?.[tab]
  if (!state) return null
  if (state === 'DONE') return { state, word: 'Done', why: null }
  return { state, word: state === 'OPEN' ? 'Open' : 'Not needed', why: (state === 'OPEN' ? OPEN : NONE)[tab] ?? null }
}
