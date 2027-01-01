/**
 * What an export can do, seen before its papers (public.fn_export_chances, docs/adr/0097): the trade agreement with the country it
 * goes to, the last check of origin of each item, and the open temporary admission and drawback goods that it uses.
 */
type Origin = { scheme: string; ok: boolean; on: string }
type Goods = {
  item: string
  name: string | null
  quantity: number
  uom: string | null
  /** The app knows what it is made from */
  recipe: boolean
  origin: Origin[]
}
type Settle = {
  item: string
  name: string
  uom: string | null
  regime: 'TEMPORARY_ADMISSION' | 'DRAWBACK'
  needed: number
  have: number
  last_day: string | null
}
export type Chances = { country: string | null; agreement: string | null; goods: Goods[]; settle: Settle[] }
export const CUSTODY = { TEMPORARY_ADMISSION: 'TAD · Temporary Admission', DRAWBACK: 'DRW · Drawback' }
/** An export settles what it uses, and never more than is there */
export const settles = (s: Settle) => Math.min(s.needed, s.have)
