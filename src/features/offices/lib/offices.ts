// The page CUSTOMS OFFICES: published lists of customs offices and ports, and what nobody has said yet about a place.
import type { FieldSpec, Values } from '@/features/customs/fields'
import type { SheetCol } from '@/shared/lib/sheetForm'

type S = string | null
type B = boolean | null
const RIGHTS = ['import_filing', 'export_filing', 'loading', 'discharge'] as const
type Right = (typeof RIGHTS)[number]
export type State = 'UNKNOWN_PLACE' | 'OTHER_COUNTRY' | 'TWICE' | 'SAYS_NOTHING' | 'SAME' | 'NEW' | 'CHANGED'
export type OfficeList = {
  id: string
  country: string
  version: number
  authority: string
  title: string
  url: S
  paper_ref: S
  published_on: string
  file_name: S
  note: S
  status: 'PROPOSED' | 'APPROVED' | 'REFUSED' | 'REPLACED' | 'TAKEN_BACK'
  decided_why: S
  mine: boolean
  by: S
  decider: S
  states: Partial<Record<State, number>>
}
export type OfficeRow = Record<Right, B> & {
  nr: number
  place_code: string
  name: S
  known_as: S
  office_code: S
  office_type: S
  state: State
}
export type Gap = Record<Right, B> & { code: string; name: string; used: number; not_in_list: boolean }
export type Home = {
  country: string
  decides: boolean
  countries: { code: string; name: string }[]
  lists: OfficeList[]
  rows: OfficeRow[]
  gaps: Record<Right, number> & { places: number; rows: Gap[] }
}

export const RIGHT_NAMES: Record<Right, string> = {
  import_filing: 'IMPORTS FILED',
  export_filing: 'EXPORTS FILED',
  loading: 'LOADING',
  discharge: 'DISCHARGE',
}
export const rights = RIGHTS
export const LIST_STATES: Record<OfficeList['status'], string> = {
  PROPOSED: 'Waits for approval',
  APPROVED: 'Approved',
  REFUSED: 'Refused',
  REPLACED: 'Replaced by a newer list',
  TAKEN_BACK: 'Taken back',
}
export const ROW_STATES: Record<State, string> = {
  NEW: 'New',
  CHANGED: 'Changes what is known',
  SAME: 'Known already',
  SAYS_NOTHING: 'Says nothing about the place',
  TWICE: 'The place is in the list twice',
  OTHER_COUNTRY: 'The place is in another country',
  UNKNOWN_PLACE: 'The place is not known',
}
/** Yes, no, or that nobody has said it */
export const said = (b: B) => (b === null ? 'Nobody has said' : b ? 'Yes' : 'No')

export const SOURCE: FieldSpec[] = [
  { key: 'authority', label: 'PUBLISHED BY', required: true },
  { key: 'title', label: 'TITLE OF THE LIST', max: 300, required: true },
  { key: 'published_on', label: 'PUBLISHED ON', kind: 'day', required: true },
  { key: 'url', label: 'LINK', max: 500, hint: 'https://' },
  { key: 'paper_ref', label: 'NUMBER OF THE LETTER', max: 300 },
  { key: 'note', label: 'NOTE', max: 1000 },
]
/** What still has to be entered before a file can be sent; empty when nothing is missing */
export function missing(v: Values): string {
  if (!v.authority?.trim() || !v.title?.trim()) return 'Enter who published the list, and its title'
  if (!v.published_on) return 'Enter the day the list was published'
  if (!v.url?.trim() && !v.paper_ref?.trim())
    return 'Enter where the list can be read: its address or the number of the letter'
  return ''
}

export const COLS: SheetCol[] = [
  { key: 'place_code', label: 'UN/LOCODE', required: true, note: 'For example EGDAM' },
  { key: 'name', label: 'NAME', width: 30 },
  { key: 'office_code', label: 'CODE OF THE CUSTOMS OFFICE' },
  { key: 'office_type', label: 'KIND OF OFFICE' },
  ...RIGHTS.map(key => ({ key, label: RIGHT_NAMES[key], type: 'yesno' as const })),
]
/** One record for the whole file: a list is brought in as one piece, or not at all */
export const asRow = (v: Record<string, string>) => ({
  ...v,
  ...Object.fromEntries(RIGHTS.filter(r => v[r]).map(r => [r, v[r] === 'Y'])),
})
