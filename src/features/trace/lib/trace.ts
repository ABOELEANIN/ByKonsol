// The way of a material as the database gives it, with the words of its steps.
import type { ReportPart } from '@/features/documents/print'
import { labelIn, type Opt } from '@/features/industrial/parts'
import { ALL_REGIMES } from '@/features/obligations/parts'
import { add } from '@/shared/lib/exact'

export type Lot = {
  item_code: string
  lot_no: string
  name: string | null
  uom: string | null
  regime: string | null
  source: string
  qty: number
  left_qty: number | null
  received_on: string | null
  declaration_no: string | null
  site_code: string | null
}
export type Export = {
  consumption_id: number
  item_code: string
  lot_no: string | null
  name: string | null
  qty: number
  uom: string | null
  as_of: string
  declaration_no: string | null
}
export type Balance = Pick<Lot, 'item_code' | 'name' | 'uom' | 'regime' | 'qty' | 'left_qty'> & { lots: number }
export type Home = { lots: Lot[]; exports: Export[]; balances: Balance[] }

/** A quantity of one lot, and what its regime can lead to at most */
export type Material = Pick<Lot, 'item_code' | 'lot_no' | 'name' | 'uom' | 'regime' | 'declaration_no' | 'qty'> & {
  drawback: number
  discharge: number
}
export type Step = {
  place: number
  kind: string
  day: string | null
  reference: string | null
  detail: string | null
  qty: number | null
  uom: string | null
  by: string | null
}
export type LotTrace = {
  lot: Lot
  places: Record<
    'raw_qty' | 'wip_qty' | 'made_qty' | 'sold_qty' | 'exported_qty' | 'scrapped_qty' | 'other_qty',
    number | null
  > | null
  cost: { total: number | null; per_unit: number | null; currency?: string | null } | null
  steps: Step[]
  materials: Material[]
}
export type ExportTrace = Omit<Export, 'name'> & { recipe: string | null; materials: Material[] }

const STEPS: Opt[] = [
  { value: 'ORDER', label: 'Purchase order' },
  { value: 'INVOICE', label: 'Supplier invoice' },
  { value: 'PACKING', label: 'Packages' },
  { value: 'SHIPMENT', label: 'Shipment' },
  { value: 'DECLARATION', label: 'Import declaration' },
  { value: 'FILED_AT', label: 'Port of filing' },
  { value: 'CLEARED', label: 'Released by customs' },
  { value: 'RECEIPT', label: 'Received in the store' },
  { value: 'LOT_LOADING', label: 'Loaded in the warehouse' },
  { value: 'LOT_HELD', label: 'Put aside in the warehouse' },
  { value: 'LOT_USABLE', label: 'Usable again' },
  { value: 'LOT_DISCARDED', label: 'Thrown away' },
  { value: 'LOT_CORRECTION', label: 'Corrected in the warehouse' },
  { value: 'ISSUE', label: 'Material into work' },
  { value: 'RETURN', label: 'Material back to the store' },
  { value: 'SCRAP', label: 'Recoverable scrap' },
  { value: 'WASTE', label: 'Non-recoverable waste' },
  { value: 'LOSS', label: 'Loss in the process' },
  { value: 'BY_PRODUCT', label: 'By-product' },
  { value: 'REWORK', label: 'Rework (stays in work)' },
  { value: 'OPENING', label: 'In work from an earlier order' },
  { value: 'CLOSING', label: 'Stays in work after this order' },
  { value: 'ADDITION', label: 'Other material allowed in' },
  { value: 'OTHER_OUT', label: 'Other material allowed out' },
  { value: 'SCRAP_OUT', label: 'Scrap that left the store' },
  { value: 'APPROVAL', label: 'Accepted consumption (ICA)' },
  { value: 'USED_IN', label: 'Used in another lot' },
  { value: 'EXPORTED', label: 'Exported in goods' },
  { value: 'LOCAL_USE_DUTY_PAID', label: 'Local use, duty paid' },
  { value: 'DESTROYED', label: 'Destroyed' },
  { value: 'RE_EXPORTED_AS_IS', label: 'Exported again unchanged' },
  { value: 'OTHER', label: 'Left custody for another reason' },
  { value: 'REFUSED', label: 'Refused for its quality' },
  { value: 'SETTLEMENT', label: 'Settlement with customs' },
  { value: 'COST_ADJUSTMENT', label: 'Landed cost adjustment' },
  { value: 'BOOKED', label: 'Entry in the books' },
]
export const stepName = (kind: string) => labelIn(STEPS, kind)
export const regimeName = (regime: string | null) => (regime ? labelIn(ALL_REGIMES, regime) : 'No customs regime')

/** What the materials of an export can lead to, all lots of one regime together */
export function byRegime(materials: Material[]) {
  const regimes = [...new Set(materials.map(m => m.regime))]
  return regimes.map(regime => {
    const mine = materials.filter(m => m.regime === regime)
    const sum = (of: 'qty' | 'drawback' | 'discharge') =>
      add(
        mine.map(m => m[of]),
        6,
      )
    return { regime, lots: mine.length, qty: sum('qty'), drawback: sum('drawback'), discharge: sum('discharge') }
  })
}

const material = (m: Material) => [
  ...[m.item_code, m.lot_no, m.name, m.declaration_no, { say: [regimeName(m.regime)] }],
  ...[m.qty, m.uom, m.drawback, m.discharge],
]
const MATERIAL_HEADS = [
  ...['Material', 'Lot', 'Name', 'Import declaration', 'Customs regime'],
  ...['Quantity', 'Unit', 'At most for drawback', 'At most for discharge'],
]
export const REPORT_TITLE = 'Material trace'

export const lotReport = ({ lot, steps, materials }: LotTrace): ReportPart[] => [
  {
    title: 'Lot',
    heads: ['Material', 'Lot', 'Name', 'Customs regime', 'Received', 'In custody', 'Unit'],
    rows: [
      [
        ...[lot.item_code, lot.lot_no, lot.name, { say: [regimeName(lot.regime)] }],
        ...[lot.qty, lot.left_qty, lot.uom],
      ],
    ],
  },
  {
    title: 'Steps',
    heads: ['Day', 'Step', 'Reference', 'Details', 'Quantity', 'Unit', 'By'],
    rows: steps.map(s => [s.day, { say: [stepName(s.kind)] }, s.reference, s.detail, s.qty, s.uom, s.by]),
  },
  ...(materials.length ? [{ title: 'Made of', heads: MATERIAL_HEADS, rows: materials.map(material) }] : []),
]
export const exportReport = (x: ExportTrace): ReportPart[] => [
  {
    title: 'Export',
    heads: ['Export declaration', 'Product', 'Lot', 'Day', 'Quantity', 'Unit', 'Recipe'],
    rows: [[x.declaration_no, x.item_code, x.lot_no, x.as_of, x.qty, x.uom, x.recipe]],
  },
  { title: 'Made of', heads: MATERIAL_HEADS, rows: x.materials.map(material) },
]
