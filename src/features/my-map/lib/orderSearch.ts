// The search of My MAP in the purchase and sales orders of the shipments: which words to ask for, and what the answer means.
import type { Ship } from './mapLib'
import { wordsOf } from './map-helpers'

/** One row of public.fn_map_order_search: w counts the words from 1. The orders it names are not shown: they are for searching only. */
export type OrderRow = { id: string; w: number[] }
/** The words found in the orders of each shipment */
export type OrderFinds = ReadonlyMap<string, ReadonlySet<string>>

const MOST_WORDS = 20

/** The words the database is asked for: one letter alone would find almost every order */
export const orderWords = (q: string) => [...new Set(wordsOf(q))].filter(w => w.length > 1).slice(0, MOST_WORDS)

export const findsOf = (words: string[], rows: OrderRow[]): OrderFinds =>
  new Map(rows.map(r => [r.id, new Set(r.w.map(n => words[n - 1]))]))

/** The words the orders of this shipment have */
export const wordsFor = (s: Ship, finds?: OrderFinds) => finds?.get(s.shipment_id || s.id)
