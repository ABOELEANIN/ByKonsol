// Advice on weight and volume where equipment is chosen (docs/adr/0134). It never refuses: the Logistics team decides.
import { isVehicle, vehicleOf, type Variant, type Vehicles } from '@/shared/lib/vehicles'
import { sumOf, type RequestFacts } from './load'

/** From this inner height in cm a body is closed; below it the figure is the height of the sides, not of the goods */
const CLOSED = 150
/** The volume a variant takes: the one of Master Data, or that of a closed body; nothing for an open bed */
export function spaceOf(v: Variant): number | null {
  if (v.m3 != null) return v.m3
  const [l, w, h] = v.size ?? []
  return l && w && h && h >= CLOSED ? (l * w * h) / 1_000_000 : null
}
const rounded = (n: number) => Math.round(n * 1000) / 1000
/** What all of it carries together; nothing when one of them has no figure */
function together(parts: { each: number | null | undefined; qty: number }[]) {
  if (parts.some(p => !p.each)) return null
  return rounded(parts.reduce((sum, p) => sum + (p.each ?? 0) * p.qty, 0))
}
/** How many of one kind the goods need, by one measure */
const needed = (goods: number | null, each: number | null | undefined) =>
  goods && each ? Math.ceil(rounded(goods / each)) : null

export type Measure = { goods: number | null; carries: number | null; needs: number | null; over: boolean }
export type Fit = { kg: Measure; m3: Measure; only: string | null }
type Used = { code: string; qty: string | number }

/** The goods beside what the chosen equipment carries; nothing without vehicles, containers or unit load devices */
export function fitOf(all: Vehicles | null, requests: RequestFacts[], used: Used[]): Fit | null {
  const known = used.flatMap(u => {
    const own = isVehicle(u.code) ? vehicleOf(all, u.code) : null
    return own ? [{ ...own, qty: Number(u.qty) }] : []
  })
  if (!requests.length || !known.length || known.length < used.length) return null
  const measure = (goods: number | null, each: (v: Variant) => number | null | undefined): Measure => {
    const carries = together(known.map(k => ({ each: each(k.variant), qty: k.qty })))
    return {
      ...{ goods, carries, needs: known.length === 1 ? needed(goods, each(known[0].variant)) : null },
      over: goods !== null && carries !== null && goods > carries,
    }
  }
  return {
    kg: measure(Number(sumOf(requests, 'KGM')) || null, v => v.kg),
    m3: measure(Number(sumOf(requests, 'CBM')) || null, spaceOf),
    only: known.length === 1 ? used[0].code : null,
  }
}
