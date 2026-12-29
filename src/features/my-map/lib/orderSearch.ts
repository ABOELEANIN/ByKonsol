// The search of My MAP in the purchase and sales orders of the shipments: which words to ask for, and what the answer means.
import type { Ship } from './mapLib'
import { wordsOf } from './map-helpers'

/** An order, or one of its lines, that has a word searched for */
export type OrderFind = { kind: 'PO' | 'SO'; no: string; line?: number; code?: string; name?: string }
/** One row of public.fn_map_order_search: w counts the words from 1 */
export type OrderRow = { id: string; w: number[]; found: OrderFind[] }
export type OrderFinds = ReadonlyMap<string, { words: ReadonlySet<string>; found: OrderFind[] }>

const MOST_WORDS = 20

/** The words the database is asked for: one letter alone would find almost every order */
export const orderWords = (q: string) => [...new Set(wordsOf(q))].filter(w => w.length > 1).slice(0, MOST_WORDS)

export const findsOf = (words: string[], rows: OrderRow[]): OrderFinds =>
  new Map(rows.map(r => [r.id, { words: new Set(r.w.map(n => words[n - 1])), found: r.found }]))

export const foundFor = (s: Ship, finds?: OrderFinds) => finds?.get(s.shipment_id || s.id)

/** The words the orders of this shipment have */
export const wordsFor = (s: Ship, finds?: OrderFinds) => foundFor(s, finds)?.words

/** The order as people write it, with the line when the word is in the line */
export const findText = (f: OrderFind) =>
  [`${f.kind} ${f.no}`, [f.code, f.name].filter(Boolean).join(' ')].filter(Boolean).join(' · ')
