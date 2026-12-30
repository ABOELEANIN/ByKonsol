// What an external organization keeps at a customer: branches (PRB), departments (PDP) and people (PUS).
export const CODES = ['PRB', 'PDP', 'PUS'] as const
export type Code = (typeof CODES)[number]
export interface Col {
  n: string
  t: string
}
export interface Tbl {
  code: Code
  title: string
  cols: Col[]
  key_cols: string[]
}
export interface Customer {
  tenant_id: string
  customer: string
  prt_code: string
  prt_name: string
  cnt_code: string
}
export interface Row {
  row_key: string
  data: Record<string, string | undefined>
}
export type Values = Record<string, string | undefined>
export type Rows = Record<Code, Row[]>

/** The first thing that is still missing in a row; empty when it can be saved. */
export function missingIn(code: Code, data: Values): string {
  if (code === 'PRB') {
    if (!data.BRN_NAME) return 'Type the branch name'
    return data.UNL_CODE || data.LOC_CODE ? '' : 'Choose a UN/LOCODE or a location for this site'
  }
  if (!data.BRN_CODE) return 'Choose the branch'
  if (code === 'PDP') return data.PDP_NAME ? '' : 'Type the department name'
  return data.FULL_NAME ? '' : 'Type the full name'
}

/** The place of a branch in one word (docs/adr/0071); empty when it has none yet */
export const placeOf = ({ LOC_CODE, UNL_CODE }: Values): string =>
  LOC_CODE ? ['LOC', LOC_CODE].join(':') : UNL_CODE ? ['UNL', UNL_CODE].join(':') : ''

/** The values as they are saved: no spaces around them, nothing empty, and the name of the chosen branch. */
export function toSave(code: Code, data: Values, branches: Row[]): Values {
  const branch = code === 'PRB' ? undefined : branches.find(r => r.row_key === data.BRN_CODE)?.data.BRN_NAME
  const all = Object.entries({ ...data, ...(branch && { BRN_NAME: branch }) })
  return Object.fromEntries(all.map(([k, v]) => [k, v?.trim()]).filter(([, v]) => v))
}
