// EDIT DETAILS of an organization: what can be changed, in which fields, and how a row is shown in its list.

export type Value = string | boolean | null | undefined
export type Row = { id?: string } & Record<string, Value>
export type Part = 'identifiers' | 'sites' | 'contacts'
export type Option = { value: string; label: string }
export interface OrgLists {
  countries: Option[]
  site_types: Option[]
}
export interface OrgDetail extends Record<Part, Row[]> {
  card: Row & { id: string; uid: string; name: string }
}

export interface FieldSpec {
  key: string
  label: string
  kind?: 'text' | 'check' | 'choice' | 'place'
  required?: boolean
  wide?: boolean
}
interface PartSpec {
  title: string
  add: string
  ask: string
  fields: FieldSpec[]
  /** What a new row starts with */
  blank: (card: Row) => Row
}

const SCHEMES: Option[] = [
  { value: 'TAX', label: 'Tax ID' },
  { value: 'VAT', label: 'VAT number' },
  { value: 'COMM_REG', label: 'Commercial register' },
  { value: 'EORI', label: 'EORI number' },
  { value: 'CUSTOMS', label: 'Customs number' },
  { value: 'DUNS', label: 'D-U-N-S number' },
  { value: 'LEI', label: 'Legal entity identifier (LEI)' },
  { value: 'SWIFT', label: 'SWIFT code' },
  { value: 'SCAC', label: 'Carrier code (SCAC)' },
  { value: 'IATA', label: 'IATA code' },
  { value: 'IMO', label: 'IMO number' },
  { value: 'LEGACY', label: 'Earlier number' },
]
export const KINDS: Option[] = [
  { value: 'COMPANY', label: 'Organization' },
  { value: 'GROUP', label: 'Group' },
  { value: 'INDIVIDUAL', label: 'Individual' },
  { value: 'AUTHORITY', label: 'Authority' },
]

export const PARTS: Record<Part, PartSpec> = {
  identifiers: {
    title: 'IDENTIFIERS',
    add: '+ ADD NUMBER',
    ask: 'Delete this number?',
    fields: [
      { key: 'scheme', label: 'KIND OF NUMBER', kind: 'choice', required: true },
      { key: 'value', label: 'NUMBER', required: true },
      { key: 'country', label: 'COUNTRY', kind: 'choice', required: true },
    ],
    blank: card => ({ scheme: 'TAX', country: card.country }),
  },
  sites: {
    title: 'ADDRESSES',
    add: '+ ADD ADDRESS',
    ask: 'Delete this address? Its contacts stay.',
    fields: [
      { key: 'name', label: 'NAME', required: true },
      { key: 'site_type', label: 'SITE TYPE', kind: 'choice' },
      { key: 'country', label: 'COUNTRY', kind: 'choice' },
      { key: 'city', label: 'CITY' },
      { key: 'place', label: 'PLACE', kind: 'place', required: true, wide: true },
      { key: 'address', label: 'ADDRESS', wide: true },
      { key: 'phone', label: 'PHONE' },
      { key: 'email', label: 'EMAIL' },
      { key: 'is_hq', label: 'Head office', kind: 'check' },
      { key: 'is_active', label: 'Active', kind: 'check' },
    ],
    blank: card => ({ country: card.country, is_active: true }),
  },
  contacts: {
    title: 'CONTACTS',
    add: '+ ADD CONTACT',
    ask: 'Delete this contact?',
    fields: [
      { key: 'name', label: 'FULL NAME', required: true },
      { key: 'job_title', label: 'JOB TITLE' },
      { key: 'department', label: 'DEPARTMENT' },
      { key: 'site_id', label: 'SITE', kind: 'choice' },
      { key: 'phone', label: 'PHONE' },
      { key: 'mobile', label: 'MOBILE' },
      { key: 'email', label: 'EMAIL' },
      { key: 'is_main', label: 'Main contact', kind: 'check' },
      { key: 'is_active', label: 'Active', kind: 'check' },
    ],
    blank: () => ({ is_active: true }),
  },
}

const text = (v: Value) => (typeof v === 'string' ? v : '')
const labelOf = (options: Option[], value: Value) => options.find(o => o.value === value)?.label || text(value)

/** The choices of a field */
export function optionsOf(key: string, d: OrgDetail, lists: OrgLists): Option[] {
  if (key === 'scheme') return SCHEMES
  if (key === 'country') return lists.countries
  if (key === 'site_type') return lists.site_types
  if (key === 'site_id') return d.sites.map(s => ({ value: s.id || '', label: text(s.name) }))
  return []
}

/** A row that lacks a needed field cannot be saved */
export const complete = (fields: FieldSpec[], row: Row) => fields.every(f => !f.required || !!text(row[f.key]).trim())

/** The parts of the second line of a row, each translated by itself */
export function rowDetails(part: Part, row: Row, d: OrgDetail, lists: OrgLists): string[] {
  const country = labelOf(lists.countries, row.country)
  const shown =
    part === 'identifiers'
      ? [labelOf(SCHEMES, row.scheme), country]
      : part === 'sites'
        ? [
            labelOf(lists.site_types, row.site_type),
            row.place_name || 'NO PLACE YET',
            row.address,
            row.city,
            country,
            row.phone,
            row.email,
          ]
        : [
            row.job_title,
            row.department,
            row.site_id && labelOf(optionsOf('site_id', d, lists), row.site_id),
            row.phone,
            row.mobile,
            row.email,
          ]
  return shown.map(text).filter(Boolean)
}
