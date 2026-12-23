// The goods/service of an order line: its code, what it fills in, and which codes are not in the list. No React.
export type Hit = {
  item_code: string
  description: string
  description_ar: string | null
  base_uom: string
  hs_code: string | null
  type_code: string
  status: string
  exact: boolean
}
export type LinePatch = {
  item_code?: string
  description_ar?: string
  description_en?: string
  uom?: string
  hs_code?: string
}

export const norm = (s: string) => (s || '').replace(/\*/g, 'X').trim().replace(/ /g, '-').toUpperCase()
const AR = /[؀-ۿ]/
// item master unit -> order unit (fn_master_uoms codes)
const TO_ORDER: Record<string, string> = {
  KG: 'KGM',
  G: 'GRM',
  L: 'LTR',
  M: 'MTR',
  M2: 'MTK',
  M3: 'CBM',
  CM: 'CMT',
  H: 'HUR',
}

// codes the editor saw as missing from the item master (read by the order editor before saving)
const missing = new Set<string>()
export const isMissingItem = (code: string) => missing.has(norm(code))
export const markMissing = (code: string, is: boolean) => {
  if (is) missing.add(norm(code))
  else missing.delete(norm(code))
}

export function fromItem(h: Hit, uoms: { code: string }[]): LinePatch {
  const u = TO_ORDER[h.base_uom] || h.base_uom
  const p: LinePatch = { item_code: h.item_code }
  if (AR.test(h.description || '')) p.description_ar = h.description
  else {
    p.description_en = h.description
    if (h.description_ar) p.description_ar = h.description_ar
  }
  if (uoms.some(x => x.code === u)) p.uom = u
  if (h.hs_code) p.hs_code = h.hs_code
  return p
}

/** A goods/service that is about to be made from an order line */
export type NewItem = {
  item_code: string
  description: string
  description_ar: string
  type_code: string
  uom: string
  hs_code: string
}
export type ItemLine = {
  item_code: string
  description_ar: string
  description_en: string
  uom: string
  hs_code: string
}
export const newItemOf = (kind: 'PO' | 'SO', line: ItemLine): NewItem => ({
  item_code: norm(line.item_code),
  description: line.description_en || line.description_ar || '',
  description_ar: line.description_ar || '',
  type_code: kind === 'SO' ? 'FINISHED' : 'UNSORTED',
  uom: line.uom || 'PCS',
  hs_code: line.hs_code || '',
})
