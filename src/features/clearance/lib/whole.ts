// The whole customs file of a shipment (docs/adr/0090): one number above the parts, all its declarations, the goods that no
// declaration holds yet, and the containers.
import type { FieldSpec, Values } from '@/features/customs/fields'
import { REGIMES } from '@/features/customs/names'
import type { State } from './files'

export type Declared = {
  id: string
  no: string | null
  type: string | null
  regime: string
  status: string
  /** The part of the file it belongs to; empty while a person has to say it */
  part: string | null
  filed_by: 'NAFEZA' | 'MANUAL' | null
  reason: string | null
  paper: string | null
  currency: string | null
  value: number
  containers: string[]
}
export type GoodsLeft = {
  id: string
  item: string | null
  name: string | null
  quantity: number
  uom: string
  /** The customs regime that the app proposes, and where it comes from */
  regime: string
  basis: 'CLASS' | 'ROUTE' | 'ASKED' | 'PLAIN'
}
export type Box = {
  no: string
  size: string | null
  arrived: string | null
  left: string | null
  waits_at: string | null
  waits_name: string | null
  waits_until: string | null
  /** Why it may not leave customs; empty when it may */
  why: 'NOT_DECLARED' | 'NOT_RELEASED' | null
  declared: boolean
  early: { reason: string; paper: string } | null
}
export type Whole = {
  no: string | null
  n: number
  released: number
  goods_left: boolean
  done: boolean
  /** The regime that Logistics asked for on the page of the shipment; Customs confirms or changes it */
  asked: { regime: string; why: string | null; on: string; by: string | null } | null
  rest: { reason: string; paper: string; on: string; by: string | null } | null
  parts: { id: string; no: number; covers: string | null; route: string | null; state: State }[]
  declarations: Declared[]
  goods: GoodsLeft[]
  containers: Box[]
}

/** How far customs is with the whole shipment, in one sentence */
export function standOf(w: Pick<Whole, 'n' | 'released' | 'goods_left' | 'done'>): string {
  if (!w.n) return 'No declaration yet'
  if (w.done) return 'All declarations are released'
  if (!w.released) return 'Not released yet'
  return w.goods_left && w.released === w.n
    ? 'Partly released: goods are left without a declaration'
    : `Partly released: ${w.released} of ${w.n}`
}

/** Every declaration is released and no goods are left */
export const isDeclared = (f: { declared: number; released: number; goods_left: boolean }) =>
  f.declared > 0 && f.released === f.declared && !f.goods_left

export const regimeName = (code: string) => REGIMES.find(r => r.value === code)?.label ?? code
export const BASIS: Record<GoodsLeft['basis'], string> = {
  CLASS: 'The class of the order line',
  ROUTE: 'The route of this file',
  ASKED: 'Logistics asked for it',
  PLAIN: 'The usual one',
}
export const FILED: Record<string, string> = { NAFEZA: 'Through Nafeza', MANUAL: 'By hand' }

/** The goods that are left, one group for each declaration the app proposes */
export const proposals = (goods: GoodsLeft[]) =>
  [...new Set(goods.map(g => g.regime))].map(regime => ({ regime, goods: goods.filter(g => g.regime === regime) }))

/** Where a container stands for customs */
export function boxState(b: Box): string {
  if (b.left) return 'Left customs'
  if (b.waits_at && !b.arrived) return 'Waits in another port'
  if (b.early) return 'May leave with the paper of customs'
  if (b.why === 'NOT_DECLARED') return 'Waits for its declaration'
  return b.why ? 'Waits for the release' : 'May leave'
}

type BoxStep = 'WAITS' | 'WAITS_BACK' | 'EARLY' | 'EARLY_BACK'
/** What a person can write down about a container now */
export function boxSteps(b: Box): { action: BoxStep; label: string }[] {
  if (b.left) return []
  const waits = b.waits_at
    ? { action: 'WAITS_BACK' as const, label: 'NOT WAITING ANY MORE' }
    : { action: 'WAITS' as const, label: 'LEFT IN ANOTHER PORT' }
  const early = b.early
    ? [{ action: 'EARLY_BACK' as const, label: 'TAKE THE PAPER BACK' }]
    : b.why
      ? [{ action: 'EARLY' as const, label: 'LET IT LEAVE EARLIER' }]
      : []
  return [...(b.arrived ? [] : [waits]), ...early]
}

/** A reason and the paper that proves it */
export const reasonFields = (reason: string): FieldSpec[] => [
  { key: 'reason', label: reason, required: true, max: 1000 },
  { key: 'paper', label: 'PAPER OR FILE NAME', required: true },
]
export const reasonReady = (v: Values) => !!(v.reason?.trim() && v.paper?.trim())
