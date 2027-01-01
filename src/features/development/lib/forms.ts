// Forms of the page INDUSTRIAL DEVELOPMENT AUTHORITY: what is asked, and a stored record as it can be changed.
import type { FieldSpec, Values } from '@/features/customs/fields'
import type { Opt } from '@/features/industrial/parts'
import {
  CAPACITIES,
  CATEGORIES,
  CONTENT_KINDS,
  CONTENT_METHODS,
  HAPPENINGS,
  LICENCES,
  MEASURES,
  ofProduct,
} from './ida'
import { PURPOSES, type Content, type ContentLayer, type Licence, type Need, type NeedLayer, type Product } from './ida'

/** A stored record as text, field by field */
export const typed = (row: object, keys: string[]): Values =>
  Object.fromEntries(
    Object.entries(row)
      .filter(([k]) => keys.includes(k))
      .map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)]),
  )
const keysOf = (specs: FieldSpec[]) => specs.map(f => f.key)

const factory = (sites: Opt[]): FieldSpec => ({
  ...{ key: 'site_code', label: 'FACTORY', kind: 'choice', none: 'All factories', options: sites },
})

// Licences and registers ----------------------------------------------------------------------------------------------
export const licenceFields = (sites: Opt[], first: boolean): FieldSpec[] => [
  ...(first
    ? [{ key: 'kind', label: 'KIND OF DOCUMENT', kind: 'choice' as const, required: true, options: LICENCES }]
    : []),
  { key: 'licence_no', label: 'NUMBER', required: true, max: 60 },
  factory(sites),
  { key: 'authority', label: 'ISSUED BY' },
  { key: 'activity', label: 'ACTIVITY', max: 1000 },
  { key: 'issued_on', label: 'ISSUED ON', kind: 'day' },
  { key: 'valid_from', label: 'VALID FROM', kind: 'day' },
  { key: 'valid_to', label: 'VALID TO', kind: 'day' },
  { key: 'follow_up_on', label: 'LOOK AGAIN ON', kind: 'day' },
  { key: 'conditions', label: 'CONDITIONS', max: 4000 },
]
export const newLicence = (): Values => ({ kind: 'INDUSTRIAL_REGISTER' })
export const editLicence = (l: Licence): Values => ({ id: l.id, ...typed(l, keysOf(licenceFields([], true))) })
/** An amendment or a renewal is a new version: the document before stays as it is */
export const nextLicence = (l: Licence, change_kind: string): Values => ({
  ...editLicence(l),
  ...{ id: '', previous_id: l.id, change_kind, issued_on: '', valid_from: '', valid_to: '', follow_up_on: '' },
})
export const eventFields = (licences: Opt[]): FieldSpec[] => [
  { key: 'kind', label: 'WHAT HAPPENED', kind: 'choice', required: true, options: HAPPENINGS },
  { key: 'licence_id', label: 'DOCUMENT', kind: 'choice', none: 'No document', options: licences },
  { key: 'happened_on', label: 'DAY', kind: 'day', required: true },
  { key: 'reference', label: 'REFERENCE' },
  { key: 'result', label: 'WHAT WAS SAID OR FOUND', required: true, max: 2000 },
  { key: 'next_on', label: 'ANSWER DUE ON', kind: 'day' },
]

// Products, lines, capacity -------------------------------------------------------------------------------------------
export const productFields = (sites: Opt[], licences: Opt[]): FieldSpec[] => [
  { key: 'product_no', label: 'NUMBER IN THE REGISTER', required: true, max: 60 },
  { key: 'name', label: 'NAME IN THE REGISTER', required: true },
  { key: 'model', label: 'MODEL' },
  { key: 'uom', label: 'UNIT', required: true, max: 20 },
  factory(sites),
  { key: 'licence_id', label: 'REGISTER OR LICENCE', kind: 'choice', none: 'None yet', options: licences },
  { key: 'ended_on', label: 'ENDED ON', kind: 'day' },
]
export const editProduct = (p: Product): Values => ({ id: p.id, ...typed(p, keysOf(productFields([], []))) })
export const lineFields = (sites: Opt[]): FieldSpec[] => [
  { key: 'line_no', label: 'NUMBER', required: true, max: 60 },
  { key: 'name', label: 'NAME', required: true },
  factory(sites),
  { key: 'ended_on', label: 'ENDED ON', kind: 'day' },
]
export const capacityFields = (products: Opt[], lines: Opt[]): FieldSpec[] => [
  { key: 'kind', label: 'KIND OF CAPACITY', kind: 'choice', required: true, options: CAPACITIES },
  {
    ...{ key: 'product_id', label: 'REGISTERED PRODUCT', kind: 'choice', required: true },
    ...{ none: 'Choose the product', options: products },
  },
  {
    ...{ key: 'line_id', label: 'PRODUCTION LINE', kind: 'choice', required: true, none: 'Choose the line' },
    ...{ options: lines, when: v => !ofProduct(v.kind) },
  },
  { key: 'qty', label: 'QUANTITY FOR A YEAR', kind: 'number', required: true },
  { key: 'year', label: 'FROM THE YEAR', kind: 'number', required: true },
  { key: 'evidence', label: 'DOCUMENT THAT STATES IT', max: 500 },
]

// Importation requirements --------------------------------------------------------------------------------------------
export const needFields = (sites: Opt[], layer: NeedLayer, first: boolean): FieldSpec[] => [
  ...(first ? [{ key: 'need_no', label: 'NUMBER', max: 60, hint: 'Empty = the next number' }] : []),
  { key: 'first_day', label: 'FIRST DAY', kind: 'day', required: true },
  { key: 'last_day', label: 'LAST DAY', kind: 'day', required: true },
  factory(sites),
  ...{ INTERNAL: [], SUBMITTED: SUBMISSION, APPROVED: APPROVAL }[layer],
  { key: 'note', label: 'NOTE', max: 2000 },
]
const SUBMISSION: FieldSpec[] = [
  { key: 'application_no', label: 'APPLICATION NUMBER' },
  { key: 'submitted_on', label: 'SUBMITTED ON', kind: 'day' },
]
const DOCUMENT: FieldSpec[] = [
  { key: 'document_no', label: 'DOCUMENT NUMBER' },
  { key: 'document_on', label: 'DOCUMENT DATE', kind: 'day' },
]
const APPROVAL: FieldSpec[] = [
  ...DOCUMENT,
  { key: 'invoice_no', label: 'ONLY FOR INVOICE' },
  { key: 'conditions', label: 'CONDITIONS', max: 4000 },
  { key: 'binding', label: 'The quantities are a limit', kind: 'tick' },
]
export const needLineFields = (layer: NeedLayer): FieldSpec[] => [
  { key: 'item_code', label: 'MATERIAL', kind: 'goods', required: true },
  { key: 'category', label: 'WHAT IT IS FOR', kind: 'choice', required: true, options: CATEGORIES },
  ...(layer === 'APPROVED' ? [] : STOCK),
  ...(layer === 'INTERNAL'
    ? []
    : [{ key: 'qty', label: 'QUANTITY ON THE PAPER', kind: 'number' as const, required: layer === 'APPROVED' }]),
  { key: 'value', label: 'VALUE', kind: 'number' },
  { key: 'currency', label: 'CURRENCY', max: 3 },
]
const STOCK: FieldSpec[] = [
  { key: 'gross', label: 'GROSS NEED', kind: 'number', required: true },
  { key: 'closing', label: 'STOCK NEEDED AT THE END', kind: 'number' },
  { key: 'opening', label: 'USABLE STOCK AT THE START', kind: 'number' },
  { key: 'incoming', label: 'CONFIRMED SUPPLY ON ITS WAY', kind: 'number' },
  { key: 'local_qty', label: 'LOCAL SUPPLY', kind: 'number' },
  { key: 'local_counted', label: 'Local supply is already in the supply on its way', kind: 'tick' },
]
export type NeedForm = {
  head: Values
  layer: NeedLayer
  plan: { item_code: string; qty: string }[]
  lines: Values[]
  parts: Record<string, Need['lines'][number]['parts']>
}
export const newNeed = (layer: NeedLayer, year: string): NeedForm => ({
  head: { first_day: `${year}-01-01`, last_day: `${year}-12-31`, binding: 'true' },
  ...{ layer, plan: [], lines: [], parts: {} },
})
const LINE_KEYS = [...keysOf(needLineFields('SUBMITTED')), 'qty']
export const editNeed = (n: Need): NeedForm => ({
  head: { id: n.id, source_id: n.source_id ?? '', need_no: n.need_no, ...typed(n, HEAD_KEYS) },
  ...{ layer: n.layer, plan: n.plan, lines: n.lines.map(l => typed(l, LINE_KEYS)) },
  parts: Object.fromEntries(n.lines.map(l => [l.item_code, l.parts])),
})
const HEAD_KEYS = (['INTERNAL', 'SUBMITTED', 'APPROVED'] as const).flatMap(l => keysOf(needFields([], l, false)))
export const nextNeed = (n: Need): NeedForm => {
  const f = editNeed(n)
  return { ...f, head: { ...f.head, id: '', previous_id: n.id, document_no: '', document_on: '' } }
}
/** Whether the authority still has to answer, and whether the next record can be made from this one */
export const needState = (n: Pick<Need, 'layer' | 'status'>) => {
  const waits = n.status === 'SENT' || n.status === 'ACKNOWLEDGED'
  return { waits, follows: waits || (n.layer === 'INTERNAL' && n.status === 'APPROVED') }
}
/** The submission made from a requirement, or the answer to a submission: a copy to begin with */
export const followNeed = (n: Need): NeedForm => {
  const f = editNeed(n)
  return {
    ...f,
    layer: n.layer === 'INTERNAL' ? 'SUBMITTED' : 'APPROVED',
    head: { ...f.head, id: '', need_no: '', source_id: n.id, note: '', binding: 'true' },
  }
}
export const takeFields = (invoice: string | null): FieldSpec[] => [
  { key: 'qty', label: 'QUANTITY', kind: 'number', required: true },
  { key: 'value', label: 'VALUE', kind: 'number' },
  { key: 'reference', label: 'PURCHASE ORDER OR REFERENCE', required: true },
  ...(invoice ? [{ key: 'invoice_no', label: 'INVOICE', required: true }] : []),
  { key: 'day', label: 'DAY', kind: 'day', required: true },
  { key: 'note', label: 'NOTE' },
]

// Local content -------------------------------------------------------------------------------------------------------
const byAuthority = (layer: ContentLayer) => layer === 'ASSESSMENT' || layer === 'CERTIFICATE'
export const contentFields = (sites: Opt[], layer: ContentLayer, first: boolean): FieldSpec[] => [
  ...(first ? [{ key: 'content_no', label: 'NUMBER', max: 60, hint: 'Empty = the next number' }] : []),
  { key: 'item_code', label: 'PRODUCT', kind: 'goods', required: true },
  factory(sites),
  { key: 'measure', label: 'WHICH PERCENTAGE', kind: 'choice', required: true, options: MEASURES },
  { key: 'purpose', label: 'PURPOSE', kind: 'choice', required: true, options: PURPOSES },
  { key: 'method', label: 'HOW IT IS WORKED OUT', kind: 'choice', required: true, options: CONTENT_METHODS },
  { key: 'rule', label: 'RULE IT FOLLOWS', max: 500 },
  { key: 'currency', label: 'CURRENCY', required: true, max: 3 },
  { key: 'product_value', label: 'VALUE OF THE PRODUCT', kind: 'number', when: v => v.method === 'VALUE_LESS_FOREIGN' },
  { key: 'basis_value', label: 'BASIS OF THE RULE', kind: 'number', when: v => v.method === 'VALUE_ADDED' },
  ...(byAuthority(layer) ? ANSWER : []),
  { key: 'valid_from', label: 'VALID FROM', kind: 'day' },
  { key: 'valid_to', label: 'VALID TO', kind: 'day' },
  { key: 'note', label: 'NOTE', max: 2000 },
]
const ANSWER: FieldSpec[] = [
  { key: 'stated_pct', label: 'PERCENTAGE ON THE PAPER', kind: 'number', required: true },
  ...DOCUMENT,
]
export const contentLineFields: FieldSpec[] = [
  { key: 'kind', label: 'KIND', kind: 'choice', required: true, options: CONTENT_KINDS },
  { key: 'item_code', label: 'GOODS OR SERVICE', kind: 'goods', when: v => v.kind !== 'MANUFACTURING' },
  { key: 'name', label: 'NAME', max: 300 },
  { key: 'value', label: 'VALUE', kind: 'number', required: true },
  { key: 'made_in', label: 'MADE IN (COUNTRY CODE)', max: 2 },
  { key: 'local_pct', label: 'EGYPTIAN SHARE IN PERCENT', kind: 'number' },
  { key: 'supplier', label: 'SUPPLIER' },
  { key: 'supplier_local', label: 'The supplier is in Egypt', kind: 'tick' },
  { key: 'evidence', label: 'PAPER THAT PROVES IT', max: 500 },
  { key: 'in_basis', label: 'Counts in the calculation', kind: 'tick' },
  { key: 'left_out_why', label: 'WHY IT DOES NOT COUNT', max: 500, when: v => v.in_basis === 'false' },
]
export type ContentForm = { head: Values; layer: ContentLayer; lines: Values[] }
export const newContentLine = (): Values => ({ kind: 'COMPONENT', in_basis: 'true' })
/** The lines that public.fn_ida_content_propose found in the lots; a person checks them before saving */
export const proposed = (f: ContentForm, found: { currency: string | null; lines: object[] }): ContentForm => ({
  ...f,
  head: { ...f.head, currency: found.currency ?? f.head.currency },
  lines: found.lines.map(l => ({ ...newContentLine(), ...typed(l, keysOf(contentLineFields)), ...newContentLine() })),
})
export const newContent = (layer: ContentLayer): ContentForm => ({
  head: { currency: 'EGP', measure: 'LOCAL_CONTENT', purpose: 'PROCUREMENT', method: 'COMPONENTS' },
  ...{ layer, lines: [newContentLine()] },
})
export const editContent = (c: Content): ContentForm => ({
  head: {
    ...{ id: c.id, source_id: c.source_id ?? '', content_no: c.content_no },
    ...typed(c, keysOf(contentFields([], 'CERTIFICATE', false))),
  },
  ...{ layer: c.layer, lines: c.lines.map(l => typed(l, keysOf(contentLineFields))) },
})
export const nextContent = (c: Content): ContentForm => {
  const f = editContent(c)
  return { ...f, head: { ...f.head, id: '', previous_id: c.id, document_no: '', document_on: '' } }
}
/** What may follow approved figures: a declaration, then what the authority says about it */
export const FOLLOWERS: Record<ContentLayer, ContentLayer[]> = {
  CALCULATION: ['DECLARATION'],
  DECLARATION: ['ASSESSMENT', 'CERTIFICATE'],
  ASSESSMENT: ['CERTIFICATE'],
  CERTIFICATE: [],
}
export const followContent = (c: Content, layer: ContentLayer): ContentForm => {
  const f = editContent(c)
  return { ...f, layer, head: { ...f.head, id: '', content_no: '', source_id: c.id, note: '' } }
}
