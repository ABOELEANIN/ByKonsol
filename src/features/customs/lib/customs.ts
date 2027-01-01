export type Opt = { value: string; label: string }

export { REGIMES } from '@/shared/lib/regimes'

export const TYPES: Opt[] = [
  { value: 'ICD', label: 'ICD · IMPORT CUSTOMS DECLARATION' },
  { value: 'ECD', label: 'ECD · EXPORT CUSTOMS DECLARATION' },
]

export const INV_DIRS: Opt[] = [
  { value: 'PURCHASE', label: 'PURCHASE INVOICE' },
  { value: 'SALE', label: 'SALES INVOICE' },
]

export const D_STATUS: Opt[] = ['DRAFT', 'LODGED', 'INSPECTION', 'ASSESSED', 'PAID', 'RELEASED', 'CANCELLED'].map(
  v => ({
    value: v,
    label: v,
  }),
)

export const FILED_BY: Opt[] = [
  { value: 'NAFEZA', label: 'THROUGH NAFEZA' },
  { value: 'MANUAL', label: 'BY HAND' },
]

export const CHANNELS: Opt[] = [
  { value: 'GREEN', label: 'GREEN' },
  { value: 'YELLOW', label: 'YELLOW' },
  { value: 'RED', label: 'RED' },
]

export type Agreement = { code: string; short: string; name: string }
/** The agreements an import line can name. The word of an older line stays in the list while the line keeps it. */
export const preferences = (agreements: Agreement[], now = 'NONE'): Opt[] => {
  const list = [{ value: 'NONE', label: 'NONE' }, ...agreements.map(a => ({ value: a.code, label: a.short }))]
  return list.some(o => o.value === now) ? list : [...list, { value: now, label: now.replace('_', '-') }]
}

export const CH_COLOR: Record<string, string> = { GREEN: '#22C55E', YELLOW: '#FBBF24', RED: '#EF4444' }

// Numbers come from the DB as numbers and from the form fields as text.
export type Num = number | string | null

export const money = (n?: Num) =>
  (Number(n) || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const qty = (n?: Num) => (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 3 })

export const dt = (s?: string | null) => (s ? String(s).slice(0, 10) : '')

export type Link = {
  invoice_line_id: string
  quantity?: Num
  value?: Num
  invoice_no?: string
  line_no?: number
  description?: string
}

export type Line = {
  item_code?: string
  description?: string
  hs_code: string
  hs_desc?: string
  origin_country?: string
  quantity?: Num
  uom?: string
  customs_value?: Num
  preference?: string
  preference_ref?: string
  /** What the goods are, and what happens to the duty: confirmed by a person (./clearance) */
  import_purpose?: string | null
  treatment?: string | null
  treatment_proof?: string | null
  treatment_share?: Num
  treatment_condition?: string | null
  treatment_until?: string | null
  guaranteed?: boolean
  treatment_at?: string | null
  treatment_who?: string | null
  proposal?: { purpose: string | null; treatment: string | null; guaranteed: boolean } | null
  taxes?: Tax[]
  invoice_links?: Link[]
  /** Where the goods come from; not said yet: the database takes the only line of the shipment, if there is one */
  sources?: Source[]
  id?: string
}

// cst.declaration_source: one of the three ids, and the quantity in the unit of the declaration line
export type Source = {
  shipment_line_id?: string
  rejection_id?: string
  import_line_id?: string
  /** The version of the order that the person saw */
  revision_id?: number | null
  qty: Num
  /** What customs has of it already, in the unit of the source */
  filed?: Num
}

// cst.declaration_correction
export type Correction = {
  id: string
  kind: 'CANCEL' | 'CHANGE'
  ref: string
  on: string
  reason: string
  asked_by: string | null
  mine: boolean
  accepted: boolean | null
  note: string | null
  answered_by: string | null
  used_at: string | null
}

export type ILine = {
  id?: string
  item_code?: string
  description?: string
  hs_code?: string
  origin_country?: string
  quantity?: Num
  uom?: string
  unit_price?: Num
  line_value?: Num
  net_kg?: Num
  gross_kg?: Num
}

// cst.declaration_tax
export type Tax = {
  tax_type: string
  base?: Num
  rate_pct?: Num
  /** In the currency of the declaration */
  amount?: Num
  /** In the currency of customs; empty while the exchange rate is not known */
  due?: Num
  is_estimate?: boolean
}

/** What a declaration still needs before it goes to customs (cst.fn_places_missing) */
export type Missing = 'POF' | 'POF_SAME' | 'POL' | 'POD' | 'ORIGINAL'
type Original = { id: string; declaration_no: string | null; filing: string | null; discharge: string | null }
export type PlaceChange = {
  place: 'POF' | 'POL' | 'POD'
  old: string | null
  new: string | null
  reason: string | null
  at: string
  by: string | null
}

// cst.declaration + its lines (public.fn_cst_declaration_get)
export type Dec = {
  id?: string
  shipment_id?: string | null
  acid_id?: string | null
  acid_no?: string | null
  country_code?: string
  direction?: string
  regime?: string
  /** The way of the goods into their regime (cst.customs_procedure); it follows from the route */
  procedure?: string | null
  /** Why the goods of an export leave; empty for a normal sale */
  scenario?: string | null
  /** What an export does for the duty of its materials */
  settles?: string[] | null
  decl_type?: string | null
  declaration_no?: string | null
  ucr_no?: string | null
  /** POF, the port of filing */
  customs_office?: string | null
  /** POL, the port of loading */
  loading_place?: string | null
  /** POD, the port of discharge */
  discharge_place?: string | null
  filing_confirmed_at?: string | null
  /** What the form says about a filing office that is also the port of the goods */
  filing_confirmed?: boolean
  place_reason?: string
  missing?: Missing[]
  originals?: Original[]
  original_ids?: string[]
  place_changes?: PlaceChange[]
  corrections?: Correction[]
  /** The places when the form was opened */
  before?: Pick<Dec, 'customs_office' | 'loading_place' | 'discharge_place' | 'status'>
  broker_org_uid?: string | null
  currency?: string
  fx_rate?: Num
  channel?: string | null
  status?: string
  lodged_at?: string | null
  assessed_at?: string | null
  paid_at?: string | null
  released_at?: string | null
  remark?: string | null
  /** Through Nafeza, or by hand with its reason and paper; empty for the older ones */
  filed_by?: string | null
  manual_reason?: string | null
  manual_paper?: string | null
  /** The containers it clears */
  containers?: string[]
  lines: Line[]
  /** The currency customs asks duty and VAT in */
  tax_currency?: string
}

// ops.commercial_invoice + its lines (public.fn_invoice_get)
export type Inv = {
  id?: string
  direction?: string
  invoice_no?: string
  invoice_date?: string | null
  seller_org_uid?: string | null
  buyer_org_uid?: string | null
  /** The name of the seller (purchase) or the buyer (sale) */
  other_name?: string | null
  currency?: string
  incoterm?: string | null
  shipment_id?: string | null
  remark?: string | null
  lines: ILine[]
}

// ops.v_invoice_line_pick
export type PickLine = ILine & {
  id: string
  direction: string
  invoice_id: string
  invoice_no: string
  invoice_date: string | null
  currency: string
  line_no: number
  declared_qty: Num
}

// public.fn_cst_home
export type Home = {
  on: boolean
  acid: {
    id: string
    acid_no: string
    shipment_id: string | null
    shipment_ref: string | null
    status: string
    origin_country: string | null
    valid_until: string | null
  }[]
  declarations: {
    id: string
    shipment_ref: string | null
    direction: string
    regime: string
    procedure?: string | null
    scenario?: string | null
    purposes?: string[]
    treatments?: string[]
    decl_type: string | null
    declaration_no: string | null
    acid_no: string | null
    acid_status: string | null
    customs_office: string | null
    loading_place: string | null
    discharge_place: string | null
    filing_name: string | null
    loading_name: string | null
    discharge_name: string | null
    missing?: Missing[]
    currency: string
    channel: string | null
    status: string
    lodged_at: string | null
    released_at: string | null
    lines: number
    customs_value: Num
    duty: Num
    taxes_total: Num
    /** The currency of duty and taxes */
    tax_currency: string
    ucr_no: string | null
  }[]
  invoices: {
    id: string
    direction: string
    invoice_no: string
    invoice_date: string | null
    other_name?: string | null
    currency: string
    shipment_id: string | null
    lines: number
    value: Num
  }[]
  invoice_lines: PickLine[]
  /** The trade agreements, as on the page PROOF OF ORIGIN */
  agreements: Agreement[]
  shipments: { id: string; reference: string }[]
}
