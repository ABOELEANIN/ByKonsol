// The three places of a declaration: port of filing (POF), of loading (POL) and of discharge (POD).
import type { Dec, Missing, Opt } from './customs'
import { isExport } from './declaration'

export type Role = 'POF' | 'POL' | 'POD'
type PlaceKey = 'customs_office' | 'loading_place' | 'discharge_place'
export const ROLES: { role: Role; key: PlaceKey; label: string }[] = [
  { role: 'POF', key: 'customs_office', label: 'PORT OF FILING (POF)' },
  { role: 'POL', key: 'loading_place', label: 'PORT OF LOADING (POL)' },
  { role: 'POD', key: 'discharge_place', label: 'PORT OF DISCHARGE (POD)' },
]

/** Needed before the declaration goes to customs: POF always, POD for an import, POL for an export */
export const isNeeded = (d: Dec, role: Role) => role === 'POF' || role === (isExport(d) ? 'POL' : 'POD')

/** Where the goods themselves pass: the port of loading of an export, the port of discharge of an import */
export const portOfGoods = (d: Dec) => (isExport(d) ? d.loading_place : d.discharge_place) || ''

/** The declaration is filed at the port of its goods: somebody has to say that this is really so */
export const filedAtPort = (d: Dec) => !!d.customs_office && d.customs_office === portOfGoods(d)

/** The declaration is at customs already and one of its places was changed */
export const needsReason = (d: Dec) => {
  const old = d.before
  if (!old || ['DRAFT', 'CANCELLED'].includes(old.status || 'DRAFT')) return false
  return ROLES.some(({ key }) => !!old[key] && old[key] !== d[key])
}

/** What the database list of places is asked for */
export const purpose = (d: Dec, role: Role) =>
  role === 'POF' ? (isExport(d) ? 'POF_EXPORT' : 'POF_IMPORT') : (role as string)

export const MISSING: Record<Missing, string> = {
  POF: 'Port of filing is missing',
  POF_SAME: 'Nobody confirmed that it is filed at the port of the goods',
  POL: 'Port of loading is missing',
  POD: 'Port of discharge is missing',
  ORIGINAL: 'The original import is missing',
}

/** Why a place does not count for a declaration at customs */
export const REFUSED = {
  UNKNOWN: 'Not in the list of places',
  CLOSED: 'Not in use any more',
  NOT_OPEN: 'Not open on that day',
  NO: 'Cannot be used for this',
  NOT_CONFIRMED: 'Nobody has confirmed its use',
}
export const USES: Record<string, string> = {
  POF_IMPORT: 'Filing of imports is not confirmed',
  POF_EXPORT: 'Filing of exports is not confirmed',
  POL: 'Loading is not confirmed',
  POD: 'Discharge is not confirmed',
}

/** One row of public.fn_cst_places */
export type PlaceRow = {
  code: string
  name: string
  name_ar: string | null
  country: string
  country_name: string | null
  region: string | null
  modes: string | null
  office_code: string | null
  own_code: string | null
  own: boolean
  confirmed: boolean | null
}

/** What stands behind a place in the list: the code of the office, else how it is reached */
export const placeHint = (p: PlaceRow) =>
  [p.own && '★', p.own_code, p.office_code, !p.office_code && p.modes].filter(Boolean).join(' · ')

/** public.fn_cst_places_home */
export type OwnPlace = {
  place_code: string
  name: string | null
  for_filing: boolean
  for_loading: boolean
  for_discharge: boolean
  own_code: string | null
  office_code: string | null
  note: string | null
  /** The paper that proves its use, where the list of places does not confirm it */
  proof_ref: string | null
  proof_on: string | null
  proof_by: string | null
  unconfirmed: string[]
}
export type PlacesHome = {
  places: OwnPlace[]
  open: { id: string; declaration_no: string | null; decl_type: string; status: string; missing: Missing[] }[]
  refused: {
    id: string
    declaration_no: string | null
    decl_type: string
    status: string
    place: Role
    code: string
    why: keyof typeof REFUSED
  }[]
  differs: {
    id: string
    declaration_no: string | null
    decl_type: string
    shipment: string
    place: Role
    declared: string
    shipped: string
  }[]
}

export const BY: Opt[] = [
  { value: 'POF', label: 'Port of filing (POF)' },
  { value: 'POL', label: 'Port of loading (POL)' },
  { value: 'POD', label: 'Port of discharge (POD)' },
  { value: 'REGIME', label: 'Regime' },
  { value: 'MODE', label: 'How it travels' },
  { value: 'BROKER', label: 'Customs broker' },
  { value: 'CARRIER', label: 'Carrier' },
  { value: 'PARTY', label: 'Supplier or customer' },
]

/** One row of public.fn_cst_places_report */
export type PlaceNumbers = {
  key: string | null
  name: string | null
  currency: string
  imports: number
  exports: number
  import_value: number | null
  export_value: number | null
  no_rate: number
  duty: number | null
  vat: number | null
  clear_days: number | null
  dwell_days: number | null
  costs: { code: string; currency: string | null; amount: number }[]
}
