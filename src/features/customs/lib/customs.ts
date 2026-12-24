export type Opt = { value: string; label: string }

export const REGIMES: Opt[] = [
  { value: 'HOME_USE', label: 'HOME USE' },
  { value: 'EXPORT', label: 'EXPORT' },
  { value: 'TEMP_ADMISSION', label: 'TEMPORARY ADMISSION' },
  { value: 'FREE_ZONE', label: 'FREE ZONE' },
  { value: 'ECONOMIC_ZONE', label: 'ECONOMIC ZONE' },
  { value: 'DRAWBACK', label: 'DRAWBACK' },
  { value: 'TRANSIT', label: 'TRANSIT' },
  { value: 'RE_EXPORT', label: 'RE-EXPORT' },
  { value: 'QIZ', label: 'QIZ' },
]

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

export const CHANNELS: Opt[] = [
  { value: 'GREEN', label: 'GREEN' },
  { value: 'YELLOW', label: 'YELLOW' },
  { value: 'RED', label: 'RED' },
]

export const PREFS: Opt[] = ['NONE', 'EUR1', 'EUR_MED', 'AGADIR', 'COMESA', 'GAFTA', 'QIZ', 'MERCOSUR', 'OTHER'].map(
  v => ({
    value: v,
    label: v.replace('_', '-'),
  }),
)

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
  taxes?: Tax[]
  invoice_links?: Link[]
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
export type Tax = { tax_type: string; base?: Num; rate_pct?: Num; amount?: Num; is_estimate?: boolean }

// cst.declaration + its lines (public.fn_cst_declaration_get)
export type Dec = {
  id?: string
  shipment_id?: string | null
  acid_id?: string | null
  acid_no?: string | null
  country_code?: string
  direction?: string
  regime?: string
  decl_type?: string | null
  declaration_no?: string | null
  ucr_no?: string | null
  customs_office?: string | null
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
  lines: Line[]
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
    decl_type: string | null
    declaration_no: string | null
    acid_no: string | null
    acid_status: string | null
    customs_office: string | null
    currency: string
    channel: string | null
    status: string
    lodged_at: string | null
    released_at: string | null
    lines: number
    customs_value: Num
    duty: Num
    taxes_total: Num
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
  shipments: { id: string; reference: string }[]
}
