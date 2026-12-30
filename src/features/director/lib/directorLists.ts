// The lists of the Logistics Director's desk: what each one shows, and where its WORK ON IT button leads. No database calls.
import { recordOf } from '@/shared/lib/answers'
import { isoDay } from '@/shared/lib/when'
import type { Tab } from '../components/directorShared'

/** A row of one of the lists (flat values only). */
type Cell = string | number | boolean | null | undefined
export type DirRow = { tenant_id: string; id?: string; [key: string]: Cell }
export type ListTab = Exclude<Tab, 'OVERVIEW'>

type Column = { head: string; code?: boolean; show: (r: DirRow) => Cell }
type List = { columns: Column[]; key: (r: DirRow, i: number) => string; page: (r: DirRow) => string }

const field = (head: string, name: string, code = false): Column => ({ head, code, show: r => r[name] })
/** Location fields stand in the data column of the row. */
const place = (head: string, name: string): Column => ({
  head,
  show: r => recordOf<Record<string, Cell>>((r as Record<string, unknown>).data)?.[name],
})
const perOrganization = (name: string) => (r: DirRow, i: number) => `${r.tenant_id || ''}${r[name] || i}`
const byId = (r: DirRow, i: number) => r.id || String(i)

const orders = (page: string): List => ({
  columns: [
    field('ORDER NO', 'order_no', true),
    field('DATE', 'order_date'),
    field('INCOTERM', 'incoterm'),
    field('CURRENCY', 'currency'),
    field('STATUS', 'status'),
  ],
  key: byId,
  page: () => page,
})

export const LISTS: Record<ListTab, List> = {
  'EXTERNAL ORGANIZATIONS': {
    columns: [
      field('CODE', 'key', true),
      field('EXTERNAL ORGANIZATION', 'name'),
      field('TYPE', 'type'),
      field('COUNTRY', 'country'),
      { head: 'STATUS', show: r => (r.active ? 'ACTIVE' : 'INACTIVE') },
    ],
    key: perOrganization('key'),
    page: () => '/external-organizations',
  },
  'GOODS & SERVICES': {
    columns: [
      field('GOODS/SERVICE CODE', 'item_code', true),
      field('DESCRIPTION', 'description'),
      { head: 'TYPE', show: r => r.type_name || r.type_code },
      field('UOM', 'base_uom'),
      field('HS CODE', 'hs_code', true),
      field('STATUS', 'status'),
    ],
    key: perOrganization('item_code'),
    page: () => '/admin/goods&services',
  },
  'LOCATIONS & SITES': {
    columns: [
      field('CODE', 'code', true),
      place('NAME', 'LOC_NAME'),
      place('COUNTRY', 'CNT_CODE'),
      place('CITY', 'CITY'),
      place('ADDRESS', 'ADDRESS'),
    ],
    key: perOrganization('code'),
    page: () => '/admin/locations',
  },
  'PURCHASE ORDERS': orders('/orders/purchase'),
  'SALES ORDERS': orders('/orders/sales'),
  SHIPMENTS: {
    columns: [
      field('REFERENCE', 'reference', true),
      field('DESCRIPTION', 'description'),
      field('FROM', 'port_of_loading'),
      field('TO', 'port_of_discharge'),
      field('STATUS', 'status'),
      { head: 'DUE', show: r => isoDay(r.due_at as string | null) },
    ],
    key: byId,
    page: r => `/shipments/${r.id}`,
  },
}

/** The external organizations whose name or code holds the text. */
export function matchingPartners(rows: DirRow[], q: string): DirRow[] {
  const s = q.trim().toLowerCase()
  return s
    ? rows.filter(r =>
        [r.name, r.key].some(v =>
          String(v || '')
            .toLowerCase()
            .includes(s),
        ),
      )
    : rows
}

/** A search text for a filter of the data API, where these signs have a meaning of their own. */
export const filterText = (q: string): string => q.trim().replace(/[%,()]/g, ' ')
