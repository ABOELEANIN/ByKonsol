'use client'

import type { EntryMode } from '@/shared/lib/entryMode'
import { mono, C } from '@/shared/ui/kit'

// Recipes (BOM) and item types (owner 16 Dec 2026). Schema item: recipe, recipe_line, recipe_line_loss, item_type.
// A recipe belongs to one made item; each line points to another item, which can have its own recipe (multi-level BOM).
// A line can carry several losses; they add up (each is a % of the input): needed = qty / (1 - total %).

/** One recipe, recipe line, loss or item hit as the recipe screens read it. Fields are typed as the screen reads them; a record of one kind leaves the others empty. */
export type RecipeRow = {
  alt_group: string
  alt_priority: number | string
  alternative: string
  approved_at: string
  approved_by: string
  base_qty: number | string
  base_uom: string
  buy: RecipeRow[]
  code: string
  component_code: string
  depth: number | string
  description: string
  effective_from: string
  effective_to: string
  has_recipe: boolean
  is_manufacturable: boolean
  is_stocked: boolean
  item_code: string
  items: RecipeRow[]
  kind: string
  lines: RecipeRow[] | number
  loss_class: string
  loss_pct: number | string
  losses: RecipeRow[]
  missing: RecipeRow[]
  missing_total: number | string
  name: string
  name_ar: string
  note: string
  prefix: string
  qty: number | string
  qty_basis: string
  recipe_id: number
  recipes: RecipeRow[]
  rows: RecipeRow[]
  status: string
  type_code: string
  uom: string
  version: number | string
  /** columns the screen reads by name, such as custom attributes */
  [key: string]: unknown
}
export type Any = RecipeRow

/** Treat a partly filled form or list record as a row (a new record starts with only some fields). */
export const asRow = (o: object): Any => o as Any

export interface Meta {
  organization_uid: string | null
  tenant_id: string | null
  organization_name: string | null
  can_write: boolean
  /** How bills of material come in: by hand, from a file, or both */
  entry_mode?: EntryMode
  kinds: string[]
  loss_classes: string[]
  types: {
    code: string
    name: string
    name_ar: string
    kind: string
    prefix: string | null
    is_stocked: boolean
    items: number
  }[]
  companies: { tenant_id: string; organization_uid: string; name: string; items: number }[] | null
}

export const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))

export const lab = { fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.04em' } as const

export const STATUS_COLOR: Record<string, string> = { DRAFT: '#94A3B8', APPROVED: '#22C55E', RETIRED: '#FB7185' }

export const KIND_COLOR: Record<string, string> = {
  FINISHED: '#22C55E',
  SEMI: '#129AF1',
  RAW: '#F472B6',
  PACKAGING: '#A3A3A3',
  CONSUMABLE: '#FBBF24',
  SPARE: '#EAB308',
  TOOL: '#2DD4BF',
  EQUIPMENT: '#38BDF8',
  SAMPLE: '#E879F9',
  SERVICE: '#A78BFA',
  TRADED: '#FB923C',
}

export const LOSS_LABEL: Record<string, string> = {
  EVAPORATE: 'Evaporate',
  NON_SALEABLE: 'Non-saleable',
  REUSABLE: 'Reusable',
  SALEABLE: 'Saleable',
}

export const fmt = (v: unknown) => {
  const n = Number(v)
  return isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 4 }) : s(v)
}
