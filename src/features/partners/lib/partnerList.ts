// The rules of the list of external organizations and of the window that adds one. No screen code, no database calls.
import { taxAnswered } from '@/shared/lib/taxId'
import { placeGiven, type Place } from '@/features/company/places'
import type { RpcArgs } from '@/infra/supabase/types'
import type { Counts, ListRow } from '../components/partnersShared'

type ListFilter = { tenant: string; role: string; country: string; orgType: string; category: string; q: string }

/** The largest page public.fn_pv2_list gives at once; used while looking for the few that wait for approval. */
export const BIG_PAGE = 500

export const listArgs = (f: ListFilter, after: string | null, limit: number): RpcArgs<'fn_pv2_list'> => ({
  p_tenant: f.tenant,
  p_role: f.role || null,
  p_country: f.country || null,
  p_q: f.q || null,
  p_after: after,
  p_limit: limit,
  p_type: f.orgType || null,
  p_category: f.category || null,
})

/** The rows on the screen: all of them, or only those that wait for approval. */
export const shownRows = (rows: ListRow[], pendingOnly: boolean): ListRow[] =>
  pendingOnly ? rows.filter(r => r.approval_status === 'pending') : rows

/** The list comes in pages, so an organization that waits for approval can stand on a page that is not here yet. */
export const morePendingToFind = (rows: ListRow[], next: string | null, waiting: number): boolean =>
  next !== null && shownRows(rows, true).length < waiting

/** Whether the next rows are asked for without a press: a sorted list is sorted as a whole */
export const goesOn = (
  list: { rows: ListRow[]; next: string | null; pendingOnly: boolean; sorted: boolean },
  waiting = 0,
): boolean =>
  list.next !== null && (list.sorted || (list.pendingOnly && morePendingToFind(list.rows, list.next, waiting)))

/** The chosen country stays chosen as long as the new numbers still hold it. */
export const countryStillThere = (country: string, counts: Counts): string =>
  country && !(counts.countries || []).some(c => c.code === country) ? '' : country

/** Role and number of organizations, the largest first. */
export const rolesByNumber = (counts: Counts | null): [string, number][] =>
  Object.entries(counts?.roles || {}).sort((a, b) => b[1] - a[1])

export type NewPartner = {
  name: string
  local: string
  country: string
  tax: string
  noTax: boolean
  code: string
  alias: string
  type: string
  roles: string[]
  /** Mainland or a zone, for a vendor, a customer or a logistics service provider in Egypt */
  place: Place
}

export type FoundOrg = { org_id: string; name: string; is_tenant: boolean }

export const EMPTY_PARTNER: NewPartner = {
  name: '',
  local: '',
  country: 'EG',
  tax: '',
  noTax: false,
  code: '',
  alias: '',
  type: '',
  roles: ['VND'],
  place: { area: '', zone: '' },
}

/** Whether the tax ID and the country are complete enough to look the organization up. */
export const canLookUp = (tax: string, country: string): boolean =>
  taxAnswered({ tax, none: false }) && country.length === 2

/** What a logistics service provider does: provider, carrier, customs broker, warehouse, trucks, port (docs/adr/0106) */
const LOGISTICS = ['LSP', 'CRR', 'BRK', 'WHS', 'TRK', 'PTO']
export const isLogistics = (f: Pick<NewPartner, 'type' | 'roles'>): boolean =>
  f.type === 'LSP' || f.roles.some(r => LOGISTICS.includes(r))

/** A vendor or customer in Egypt: its place decides between FIN or FOU and LIN or LOU. A provider also works in the zones. */
export const placeNeeded = (f: Pick<NewPartner, 'country' | 'roles' | 'type'>): boolean =>
  f.country === 'EG' && (isLogistics(f) || f.roles.some(r => r === 'VND' || r === 'CUS'))

export const canSavePartner = (f: NewPartner): boolean =>
  f.name.trim() !== '' &&
  f.country.length === 2 &&
  f.roles.length > 0 &&
  taxAnswered({ tax: f.tax, none: f.noTax }) &&
  (!placeNeeded(f) || placeGiven(f.place))

export const toggleRole = (roles: string[], code: string): string[] =>
  roles.includes(code) ? roles.filter(r => r !== code) : [...roles, code]

/** What public.fn_pv2_save_partner gets. An organization that was found keeps its own type. */
export const partnerToSave = (f: NewPartner, tenant: string, found: FoundOrg | null) => ({
  tenant_id: tenant,
  name: f.name,
  legal_name_local: f.local || null,
  country: f.country,
  tax: f.noTax ? '' : f.tax,
  partner_code: f.code || null,
  alias: f.alias || null,
  org_type: found ? null : f.type || null,
  roles: f.roles,
  ...(placeNeeded(f) && { area: f.place.area, zone: f.place.zone.trim() }),
})
