// The list of Incoterms as every picker shows it. Apart from the names, so that a page that only shows an Incoterm stays light.
import { incotermLabel, MARITIME, MULTIMODAL, NAMES } from './incoterms'

const INCOTERMS = Object.keys(NAMES)

const groupOf = (code: string) => (code in MULTIMODAL ? 'MULTIMODAL' : code in MARITIME ? 'MARITIME' : undefined)

/** In the sequence of the list; a code that Master Data has and this list has not comes last */
export function inIncotermOrder<T extends { code: string }>(list: T[]): T[] {
  const place = (code: string) => (code in NAMES ? INCOTERMS.indexOf(code) : INCOTERMS.length)
  return [...list].sort((a, b) => place(a.code) - place(b.code))
}

/** The choices of every field where an Incoterm is chosen: all of them, or those that Master Data has */
export const incotermOptions = (list: { code: string; name?: string }[] = INCOTERMS.map(code => ({ code }))) =>
  inIncotermOrder(list).map(i => ({
    value: i.code,
    label: incotermLabel(i.code, i.name || undefined),
    group: groupOf(i.code),
  }))
