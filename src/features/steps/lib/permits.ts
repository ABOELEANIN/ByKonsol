// Permits and approvals of authorities: who holds one, its days, and the exact goods it covers.
import type { FieldSpec, Values } from '@/features/customs/fields'
import type { Paper } from '@/shared/lib/papers'

export type Use = {
  id: number
  shipment_id: string
  shipment: string
  item: string | null
  quantity: number
  uom: string | null
  on: string
  by: string | null
  back_why: string | null
}
export type Permit = {
  id: string
  authority: string
  authority_name: string | null
  kind: string
  no: string
  issued_on: string
  valid_until: string | null
  paper: string
  covers: string | null
  item: string | null
  quantity: number | null
  uom: string | null
  brand?: string | null
  model?: string | null
  holder: string | null
  holder_name: string | null
  late: boolean | null
  ended_on: string | null
  ended_why: string | null
  papers: Paper[]
  uses: Use[]
}
export type ZonePermit = {
  file: string
  shipment: string
  authority: string
  no: string
  issued_on: string
  valid_until: string | null
  name: string
}
export type Authority = { code: string; name: string }
export type Permits = {
  organization: string
  may: boolean
  authorities: Authority[]
  permits: Permit[]
  zones: ZonePermit[]
}
export type Line = { id: string; shipment: string; item: string | null; left: number; uom: string | null }

export const KINDS = [
  { value: 'IMPORT', label: 'Import permit' },
  { value: 'EXPORT', label: 'Export permit' },
  { value: 'PRODUCT', label: 'Registration or type approval of a product' },
  { value: 'GOODS', label: 'Approval of goods in a shipment' },
  { value: 'EXEMPTION', label: 'Exemption' },
  { value: 'OTHER', label: 'Other' },
]
export const PAPER_KINDS = [
  { value: 'CERTIFICATE', label: 'Permit or certificate' },
  { value: 'APPLICATION', label: 'Application' },
  { value: 'INSPECTION', label: 'Result of the inspection' },
  { value: 'LETTER', label: 'Letter of the authority' },
  { value: 'OTHER', label: 'Other' },
]

const KEPT = [
  ...(['id', 'authority', 'authority_name', 'kind', 'no', 'issued_on', 'valid_until'] as const),
  ...(['paper', 'covers', 'item', 'quantity', 'uom', 'brand', 'model', 'holder', 'holder_name'] as const),
]
export const permitForm = (p?: Permit): Values => Object.fromEntries(KEPT.map(key => [key, String(p?.[key] ?? '')]))
export const permitFields = (authorities: Authority[]): FieldSpec[] => [
  {
    ...{ key: 'authority', label: 'AUTHORITY', kind: 'choice', required: true, none: '— select —' },
    options: authorities.map(a => ({ value: a.code, label: a.name })),
  },
  {
    ...{ key: 'authority_name', label: 'NAME OF THE AUTHORITY', required: true },
    when: v => v.authority === 'OTHER',
  },
  { key: 'kind', label: 'KIND OF PERMIT', kind: 'choice', required: true, none: '— select —', options: KINDS },
  { key: 'no', label: 'PERMIT NUMBER', required: true, max: 100 },
  { key: 'issued_on', label: 'ISSUED ON', kind: 'day', required: true },
  { key: 'valid_until', label: 'VALID UNTIL', kind: 'day' },
  { key: 'paper', label: 'PAPER OR FILE NAME', required: true },
  { key: 'covers', label: 'WHAT IT COVERS', max: 500 },
  { key: 'item', label: 'ONLY FOR THESE GOODS', kind: 'goods' },
  { key: 'brand', label: 'BRAND', max: 100, when: v => v.authority === 'NTRA' },
  { key: 'model', label: 'MODEL AS IT WAS APPROVED', max: 100, when: v => v.authority === 'NTRA' },
  { key: 'quantity', label: 'QUANTITY IT ALLOWS', kind: 'number' },
  { key: 'uom', label: 'UNIT', max: 20 },
]

export const authorityName = (p: Permit, all: Authority[]) =>
  p.authority_name ?? all.find(a => a.code === p.authority)?.name ?? p.authority
export const stateOf = (p: Pick<Permit, 'ended_on' | 'late'>) => (p.ended_on ? 'Ended' : p.late ? 'Too late' : 'Valid')
/** What is left on a permit that allows a quantity */
export const leftOn = (p: Permit) =>
  p.quantity === null ? null : p.quantity - p.uses.filter(u => !u.back_why).reduce((sum, u) => sum + u.quantity, 0)
