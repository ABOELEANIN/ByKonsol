// The page INDUSTRIAL DEVELOPMENT AUTHORITY as the database gives it, and its words.
import type { Opt } from '@/features/industrial/parts'
import type { Paper } from '@/shared/lib/papers'

type Signed = { prepared_by: string | null; approved_by: string | null; reason: string | null; papers: Paper[] }
export type Licence = Signed & {
  id: string
  kind: string
  licence_no: string
  version: number
  change_kind: string | null
  site_code: string | null
  authority: string | null
  activity: string | null
  conditions: string | null
  issued_on: string | null
  valid_from: string | null
  valid_to: string | null
  follow_up_on: string | null
  status: 'DRAFT' | 'ACTIVE' | 'SUSPENDED' | 'REPLACED' | 'ENDED' | 'WITHDRAWN'
}
export type Happening = {
  id: number
  licence_id: string | null
  kind: string
  happened_on: string
  reference: string | null
  result: string
  next_on: string | null
  done_on: string | null
  by: string | null
}
export type Product = {
  id: string
  licence_id: string | null
  product_no: string
  name: string
  model: string | null
  site_code: string | null
  uom: string
  ended_on: string | null
  goods: { item_code: string; units: number }[]
}
export type ProductionLine = {
  id: string
  line_no: string
  name: string
  site_code: string | null
  ended_on: string | null
}
type N = number | null
export type ProductYear = Pick<Product, 'id' | 'product_no' | 'name' | 'uom' | 'site_code'> & {
  licensed: N
  registered: N
  planned: N
  actual: N
  over: boolean | null
}
export type LineYear = Pick<ProductionLine, 'line_no' | 'name' | 'site_code'> & {
  line_id: string
  product_id: string
  product_no: string
  product: string
  uom: string
  shared: boolean
  installed: N
  designed: N
  practical: N
  planned: N
  used_pct: N
  available: N
}
export type Capacity = { products: ProductYear[]; lines: LineYear[] }

export type Stage = 'RESERVED' | 'SHIPPED' | 'DECLARED' | 'USED' | 'RELEASED'
export type Take = {
  id: string
  stage: Stage
  qty: number
  value: N
  reference: string
  declaration_line_id: string | null
  declaration_no: string | null
  moves: {
    id: number
    from_stage: Stage | null
    to_stage: Stage
    qty: number
    happened_on: string
    reference: string | null
    note: string | null
    by: string | null
  }[]
}
export type PartOf = { product: string; qty: number; figures: string }
export type NeedLine = {
  id: number
  line_no: number
  category: string
  item_code: string
  description: string | null
  uom: string
  parts: PartOf[]
  gross: N
  closing: number
  opening: number
  incoming: number
  local_qty: number
  local_counted: boolean
  net_procurement: N
  net_import: N
  qty: number
  value: N
  currency: string | null
  used?: number
  reserved?: number
  free?: number
  value_used?: number
  takes?: Take[]
}
export type NeedLayer = 'INTERNAL' | 'SUBMITTED' | 'APPROVED'
export type Need = Signed & {
  id: string
  layer: NeedLayer
  need_no: string
  version: number
  source_id: string | null
  site_code: string | null
  first_day: string
  last_day: string
  plan: { item_code: string; qty: string }[]
  status: string
  application_no: string | null
  submitted_on: string | null
  acknowledged_no: string | null
  acknowledged_on: string | null
  document_no: string | null
  document_on: string | null
  invoice_no: string | null
  binding: boolean
  conditions: string | null
  note: string | null
  lines: NeedLine[]
}
export type Plan = {
  lines: Pick<NeedLine, 'item_code' | 'description' | 'uom' | 'gross' | 'parts'>[]
  without: string[]
}

export type ContentLine = {
  line_no: number
  kind: string
  item_code: string | null
  name: string
  value: number
  supplier: string | null
  supplier_local: boolean | null
  made_in: string | null
  local_pct: number
  evidence: string | null
  in_basis: boolean
  left_out_why: string | null
  local_value: number
}
export type ContentLayer = 'CALCULATION' | 'DECLARATION' | 'ASSESSMENT' | 'CERTIFICATE'
export type Content = Signed & {
  id: string
  layer: ContentLayer
  content_no: string
  version: number
  source_id: string | null
  item_code: string
  description: string | null
  product_no: string | null
  site_code: string | null
  recipe: string | null
  norm: string | null
  measure: string
  purpose: string
  method: string
  rule: string | null
  currency: string
  product_value: N
  basis_value: N
  above: number
  below: number
  pct: N
  stated_pct: N
  document_no: string | null
  document_on: string | null
  valid_from: string | null
  valid_to: string | null
  status: string
  note: string | null
  lines: ContentLine[]
}
/** What can use an approval: a line of an import declaration, or without one the lot of a GRN */
export type Import = {
  id: string
  lot?: string
  item_code: string
  qty: N
  uom: string | null
  no: string | null
  line: number | null
  status: string
}

export const LICENCES: Opt[] = [
  { value: 'OPERATING_LICENCE', label: 'Operating licence' },
  { value: 'INDUSTRIAL_REGISTER', label: 'Industrial register' },
  { value: 'COMMERCIAL_REGISTER', label: 'Commercial register' },
  { value: 'TAX_REGISTER', label: 'Tax register' },
  { value: 'CUSTOMS_REGISTER', label: 'Customs register' },
  { value: 'PRODUCTION_LINE', label: 'Approval of a production line' },
  { value: 'MACHINERY', label: 'Approval of machinery' },
  { value: 'INPUT_APPROVAL', label: 'Approval of production inputs' },
  { value: 'INVOICE_ENDORSEMENT', label: 'Endorsement of an invoice' },
  { value: 'OTHER', label: 'Other' },
]
export const HAPPENINGS: Opt[] = [
  { value: 'INSPECTION', label: 'Inspection' },
  { value: 'LETTER_IN', label: 'Letter from the authority' },
  { value: 'LETTER_OUT', label: 'Letter to the authority' },
  { value: 'REQUEST', label: 'Request of the authority' },
  { value: 'OTHER', label: 'Other' },
]
export const CAPACITIES: Opt[] = [
  { value: 'LICENSED', label: 'Licensed' },
  { value: 'REGISTERED', label: 'Registered' },
  { value: 'INSTALLED', label: 'Installed' },
  { value: 'DESIGNED', label: 'Designed' },
  { value: 'PRACTICAL', label: 'Practical' },
  { value: 'PLANNED', label: 'Planned' },
]
export const ofProduct = (kind: string) => ['LICENSED', 'REGISTERED'].includes(kind)
export const NEED_LAYERS: Opt[] = [
  { value: 'INTERNAL', label: 'Own requirement' },
  { value: 'SUBMITTED', label: 'Submitted to the authority' },
  { value: 'APPROVED', label: 'Approved by the authority' },
]
export const CATEGORIES: Opt[] = [
  { value: 'RAW_MATERIAL', label: 'Raw material' },
  { value: 'COMPONENT', label: 'Component' },
  { value: 'PACKAGING', label: 'Packaging material' },
  { value: 'CONSUMABLE', label: 'Consumable of production' },
  { value: 'SPARE_PART', label: 'Spare part' },
  { value: 'MACHINERY', label: 'Machinery' },
  { value: 'EQUIPMENT', label: 'Equipment' },
  { value: 'PRODUCTION_LINE', label: 'Production line' },
  { value: 'STARTUP', label: 'Material to start production' },
  { value: 'EXPANSION', label: 'Expansion' },
]
export const STAGES: Opt[] = [
  { value: 'RESERVED', label: 'Reserved for a purchase' },
  { value: 'SHIPPED', label: 'Shipped' },
  { value: 'DECLARED', label: 'On an import declaration' },
  { value: 'USED', label: 'Used' },
  { value: 'RELEASED', label: 'Released' },
]
/** Without Customs the goods come in with a GRN instead of a declaration (docs/adr/0127) */
export const onDeclaration = (customs: boolean) =>
  customs
    ? { stage: 'On an import declaration', action: 'ON A DECLARATION' }
    : { stage: 'Received with a GRN', action: 'RECEIVED WITH A GRN' }
export const importLabel = (i: Import) =>
  i.lot ? [i.no, i.lot].filter(Boolean).join(' · ') : `${i.no ?? '—'} / ${i.line}`
/** What can be done with a quantity in each stage */
export const TAKE_STEPS: Record<Stage, [action: string, label: string][]> = {
  RESERVED: [
    ['SHIP', 'SHIPPED'],
    ['DECLARE', 'ON A DECLARATION'],
  ],
  SHIPPED: [['DECLARE', 'ON A DECLARATION']],
  DECLARED: [['USE', 'USED']],
  USED: [],
  RELEASED: [],
}
export const CONTENT_LAYERS: Opt[] = [
  { value: 'CALCULATION', label: 'Own calculation' },
  { value: 'DECLARATION', label: 'Declaration of the organization' },
  { value: 'ASSESSMENT', label: 'Assessment of the authority' },
  { value: 'CERTIFICATE', label: 'Certificate' },
]
export const MEASURES: Opt[] = [
  { value: 'LOCAL_CONTENT', label: 'Local content' },
  { value: 'INDUSTRIAL_COMPONENT', label: 'Egyptian industrial component' },
  { value: 'LOCAL_MANUFACTURING', label: 'Local manufacturing' },
  { value: 'LOCAL_VALUE_ADDED', label: 'Local value added' },
]
export const PURPOSES: Opt[] = [
  { value: 'EXPORT_SUBSIDY', label: 'Export support' },
  { value: 'PROCUREMENT', label: 'Government procurement' },
  { value: 'PREFERENCE', label: 'Preference for local products' },
  { value: 'CUSTOMS_INCENTIVE', label: 'Customs incentive' },
  { value: 'ASSEMBLY', label: 'Incentive for assembly industries' },
  { value: 'ORIGIN', label: 'Origin of the product' },
]
export const CONTENT_METHODS: Opt[] = [
  { value: 'COMPONENTS', label: 'Local components ÷ all components' },
  { value: 'VALUE_LESS_FOREIGN', label: '(Product value − foreign value) ÷ product value' },
  { value: 'VALUE_ADDED', label: 'Local value added ÷ basis of the rule' },
]
export const CONTENT_KINDS: Opt[] = [
  { value: 'COMPONENT', label: 'Component' },
  { value: 'SERVICE', label: 'Service' },
  { value: 'MANUFACTURING', label: 'Own manufacturing' },
]
