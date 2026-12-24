// Licences of the organization in a zone, and goods in the zone that none of them covers.
export type Licence = {
  id: string
  regime: string
  licence_no: string
  zone_name: string
  zone_kind: 'PUBLIC' | 'PRIVATE' | null
  activity: string
  customs_office: string | null
  valid_from: string
  valid_to: string | null
  document_ref: string | null
  note: string | null
  goods: string[]
}
export type Unlicensed = { regime: string; item_code: string; lot_no: string; balance: number; why: string }

export const ZONE_KINDS = [
  { value: 'PUBLIC', label: 'Public zone' },
  { value: 'PRIVATE', label: 'Private zone' },
]
export const WHY = [
  { value: 'NO_LICENCE', label: 'No licence holds today' },
  { value: 'NOT_NAMED', label: 'The licence does not name these goods' },
]

export type LicenceForm = { goods: string[] } & Record<Exclude<keyof Licence, 'goods'>, string>
const EMPTY: LicenceForm = {
  ...{ id: '', regime: 'FREE_ZONE', licence_no: '', zone_name: '', zone_kind: '', activity: '', customs_office: '' },
  ...{ valid_from: '', valid_to: '', document_ref: '', note: '', goods: [] },
}
/** A licence as its window shows it; without one, an empty one */
export const licenceForm = (l?: Licence): LicenceForm =>
  l ? { ...EMPTY, ...Object.fromEntries(Object.entries(l).map(([k, v]) => [k, v ?? ''])) } : EMPTY

/** Where a licence stands on a day: not yet, holds, ends within 60 days, or over */
export function licenceState(l: Pick<Licence, 'valid_from' | 'valid_to'>, today: string) {
  if (l.valid_from > today) return 'LATER'
  if (!l.valid_to) return 'HOLDS'
  if (l.valid_to < today) return 'OVER'
  return Date.parse(l.valid_to) - Date.parse(today) <= 60 * 86_400_000 ? 'ENDS' : 'HOLDS'
}
export const STATES = [
  { value: 'LATER', label: 'Starts later' },
  { value: 'HOLDS', label: 'Holds' },
  { value: 'ENDS', label: 'Ends soon' },
  { value: 'OVER', label: 'Over' },
]
