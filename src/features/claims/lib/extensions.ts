// Extra months for a lot, as the database gives them, and the window that adds them.
import { lotKey } from './returns'

type Lot = { item_code: string; lot_no: string }
export type Extension = Lot & {
  id: number
  kind: string
  months: number
  approved_on: string
  reference: string
  undone: boolean
  /** why it was taken back */
  why: string | null
}
/** A lot whose period can be longer: `left` = months that the law still allows */
export type LongLot = Lot & { kind: string; left: number; last_day: string }
export type ExtensionsHome = { lots: LongLot[]; extensions: Extension[] }

export const KINDS = [
  { value: 'DRAWBACK', label: 'Drawback' },
  { value: 'TEMPORARY_ADMISSION', label: 'Temporary admission' },
]

export type ExtensionForm = { lot: string; months: string; approved_on: string; reference: string }
export const newExtension: ExtensionForm = { lot: '', months: '', approved_on: '', reference: '' }

export const lotIn = (h: ExtensionsHome, key: string) => h.lots.find(l => lotKey(l) === key)

/** Which paper the months stand on: a decree for drawback, an approval of customs for temporary admission */
export const paperOf = (kind?: string) =>
  kind === 'TEMPORARY_ADMISSION' ? 'APPROVAL OF CUSTOMS' : 'DECREE OF THE MINISTER OF FINANCE'

/** What the database takes */
export function extensionToSave(f: ExtensionForm, h: ExtensionsHome) {
  const { lot, ...rest } = f
  const of = lotIn(h, lot)
  return { ...rest, item_code: of?.item_code ?? '', lot_no: of?.lot_no ?? '' }
}
