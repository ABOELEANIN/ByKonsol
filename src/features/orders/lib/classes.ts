// Machinery, tools and samples on purchase orders of material (docs/adr/0029): the rules that open them, and the lines that need one.

type Opt = { value: string; label: string }

export const CLASSES: Opt[] = [
  { value: 'EQUIPMENT', label: 'Machinery and equipment' },
  { value: 'TOOL', label: 'Tools and moulds' },
  { value: 'SAMPLE', label: 'Samples' },
]
export const USES: Opt[] = [
  { value: 'OWN_USE', label: 'Own production' },
  { value: 'CONTRACT', label: 'For a contract, then exported again' },
  { value: 'REPAIR', label: 'Repair' },
  { value: 'TRIAL', label: 'Trial' },
]
export const REGIMES: Opt[] = [
  { value: 'HOME_USE', label: 'Home use' },
  { value: 'TEMP_ADMISSION', label: 'Temporary admission' },
  { value: 'TEMP_IMPORT', label: 'Temporary import' },
  { value: 'FREE_ZONE', label: 'Free zone' },
  { value: 'ECONOMIC_ZONE', label: 'Economic zone' },
]
export const STATUS: Record<string, string> = {
  DRAFT: 'Waits for approval',
  APPROVED: 'Approved',
  REFUSED: 'Refused',
  WITHDRAWN: 'Withdrawn',
}
export const nameIn = (list: Opt[], value: string | null) => list.find(o => o.value === value)?.label ?? '—'

export type ClassRule = {
  id: string
  kind: string
  purpose: string
  regimes: string[]
  valid_from: string
  valid_to: string | null
  evidence: string
  status: string
  /** Approved, and today is one of its days */
  counts: boolean
  created_by: string | null
  by: string | null
  decided_by_name: string | null
  decided_why: string | null
}
export type ClassLine = {
  id: string
  order_no: string
  line_no: number
  item_code: string
  description: string | null
  qty: number
  uom: string | null
  kind: string
  purpose: string | null
  why: string | null
}
export type Classes = {
  may: boolean
  may_decide: boolean
  me: string | null
  rules: ClassRule[]
  lines: ClassLine[]
}
export type ClassForm = Pick<ClassRule, 'kind' | 'purpose' | 'regimes' | 'evidence' | 'valid_from'> & {
  id: string
  valid_to: string
}
const NEW_FORM = { id: '', kind: 'EQUIPMENT', purpose: 'OWN_USE', regimes: [] as string[], valid_to: '', evidence: '' }
export const classForm = (today: string, r?: ClassRule): ClassForm => {
  if (!r) return { ...NEW_FORM, valid_from: today }
  const { id, kind, purpose, regimes, valid_from, valid_to, evidence } = r
  return { id, kind, purpose, regimes, valid_from, valid_to: valid_to ?? '', evidence }
}
export const withRegime = (f: ClassForm, regime: string, on: boolean): ClassForm => ({
  ...f,
  regimes: on ? [...f.regimes, regime] : f.regimes.filter(r => r !== regime),
})
