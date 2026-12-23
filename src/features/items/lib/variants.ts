// The rules of sizes and colours: lists of values, the axes of a style, packs, and quantities by size. No React.

/** One variant axis of a style: which list it draws from and the values picked. None picked = all. */
export type Axis = { axis: string; scale: string; label: string; values: string[] }

const text = (v: unknown) => (v === null || v === undefined ? '' : String(v))

/** Codes of axes and lists: capitals, digits and _ */
export const axisCode = (v: string) =>
  v
    .toUpperCase()
    .replace(/[^A-Z0-9_]/g, '')
    .slice(0, 20)

/** Codes of the values of a list: also . and / */
export const valueCode = (v: string) =>
  v
    .toUpperCase()
    .replace(/[^A-Z0-9._/]/g, '')
    .slice(0, 20)

export const axesOf = (rows: { axis: string; scale: string; label: string; values?: unknown[] }[]): Axis[] =>
  rows.map(a => ({
    axis: text(a.axis),
    scale: text(a.scale),
    label: text(a.label),
    values: (a.values || []).map(text),
  }))

/** The axes that can be saved: a line without a name is left out; the name is also the label when there is none */
export const namedAxes = (axes: Axis[]) => axes.filter(a => a.axis).map(a => ({ ...a, label: a.label || a.axis }))

export const sameAxes = (a: Axis[], b: Axis[]) => JSON.stringify(namedAxes(a)) === JSON.stringify(namedAxes(b))

/** The list with one value ticked or not */
export const withValue = (values: string[], code: string, on: boolean) =>
  on ? [...values, code] : values.filter(x => x !== code)

/** The list with line k moved one place up (-1) or down (1) */
export function moved<T>(list: T[], k: number, dir: number): T[] {
  const j = k + dir
  if (j < 0 || j >= list.length) return list
  const next = [...list]
  ;[next[k], next[j]] = [next[j], next[k]]
  return next
}

/** The code of a variant without the code of its style */
export const shortCode = (code: string, style: string) => code.replace(style + '-', '')

/** The recipe whose quantities are shown: the draft of this style, else its first one */
export function recipeOf(recipes: { item_code: string; status: string; recipe_id: number }[], style: string) {
  const own = recipes.filter(r => r.item_code === style)
  const r = own.find(x => x.status === 'DRAFT') || own[0]
  return r ? Number(r.recipe_id) : null
}

export const packUnits = (qty: Record<string, string>) =>
  Object.values(qty).reduce((sum, v) => sum + (Number(v) || 0), 0)

export const packLines = (qty: Record<string, string>) =>
  Object.entries(qty)
    .filter(([, v]) => Number(v) > 0)
    .map(([code, v]) => ({ code, qty: Number(v) }))

/** The typed quantities by size as they are saved: lines without an axis and empty boxes are left out */
export const sizeQuantities = (
  lines: { line_no: number | string; axis: string; by: Record<string, number | string> }[],
) =>
  lines
    .filter(l => l.axis)
    .map(l => ({
      line_no: l.line_no,
      axis: l.axis,
      by: Object.fromEntries(
        Object.entries(l.by)
          .filter(([, v]) => v !== '')
          .map(([k, v]) => [k, Number(v)]),
      ),
    }))
