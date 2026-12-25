// What a bill of material must look like before it is saved, and what is sent.

/** A number, or 0 for an empty or unreadable text. */
export const num = (v: unknown) => {
  const n = Number(v)
  return isFinite(n) ? n : 0
}

/** What can be done with a saved bill of material: a draft is approved or deleted, an approved one gets a new version or is retired. */
export function recipeActions(r: { mayWrite: boolean; byHand: boolean; saved: boolean; status: string }) {
  const draft = r.mayWrite && r.saved && r.status === 'DRAFT'
  return {
    remove: draft,
    // by hand it is approved together with saving
    approve: draft && !r.byHand,
    retire: r.mayWrite && r.status === 'APPROVED',
    renew: r.byHand && r.saved && r.status !== 'DRAFT',
  }
}

export type Line = {
  component_code: string
  description: string
  type_code: string
  kind: string
  uom: string
  qty: string
  qty_basis: string
  losses: { loss_class: string; loss_pct: string }[]
  alt_group: string
  alt_priority: string
  has_recipe?: boolean
}

export const blankLine = (): Line => ({
  component_code: '',
  description: '',
  type_code: '',
  kind: '',
  uom: '',
  qty: '',
  qty_basis: 'VARIABLE',
  losses: [],
  alt_group: '',
  alt_priority: '',
})

type Header = {
  item_code: string
  base_qty: number | string
  alternative: string
  effective_from: string
  effective_to: string
  note: string
}

/** The losses of a line add up; each is a % of the input. */
export const totalLoss = (l: Pick<Line, 'losses'>) => l.losses.reduce((a, x) => a + num(x.loss_pct), 0)

const filled = (lines: Line[]) => lines.filter(l => l.component_code.trim())

/** The first thing that is wrong, in words for the person; null when it can be saved. */
export function recipeProblem(h: Pick<Header, 'item_code'>, lines: Line[]): string | null {
  if (!h.item_code.trim()) return 'Pick the goods this bill of material makes'
  const ls = filled(lines)
  if (!ls.length) return 'Add at least one line'
  if (lines.some(l => !l.component_code.trim() && num(l.qty))) return 'Pick the goods of every line that has a quantity'
  for (const l of ls) {
    if (num(l.qty) <= 0) return `${l.component_code}: qty must be above 0`
    if (totalLoss(l) >= 100) return `${l.component_code}: the losses must add up to less than 100 %`
    if (l.losses.some(x => num(x.loss_pct) !== 0 && !x.loss_class))
      return `${l.component_code}: every loss needs a class`
    if (new Set(l.losses.map(x => x.loss_class)).size < l.losses.length)
      return `${l.component_code}: each loss class only once per line`
  }
  return null
}

/** What is sent to the database: lines without a component and losses of 0 % are left out. */
export function recipePayload(id: number | null, h: Header, lines: Line[]) {
  return {
    recipe_id: id,
    item_code: h.item_code,
    base_qty: h.base_qty,
    alternative: h.alternative,
    effective_from: h.effective_from,
    effective_to: h.effective_to || null,
    note: h.note,
    lines: filled(lines).map(l => ({
      component_code: l.component_code,
      qty: l.qty,
      qty_basis: l.qty_basis,
      losses: l.losses
        .filter(x => num(x.loss_pct) !== 0)
        .map(x => ({ loss_class: x.loss_class, loss_pct: x.loss_pct })),
      alt_group: l.alt_group,
      alt_priority: l.alt_priority,
    })),
  }
}
