'use client'

import { mono, C } from '@/shared/ui/kit'

// Recipes (BOM) and item types (owner 16 Dec 2026). Schema item: recipe, recipe_line, recipe_line_loss, item_type.
// A recipe belongs to one made item; each line points to another item, which can have its own recipe (multi-level BOM).
// A line can carry several losses; they add up (each is a % of the input): needed = qty / (1 - total %).

export type Any = Record<string, any>

export interface Meta {
  company_uid: string | null
  tenant_id: string | null
  company_name: string | null
  can_write: boolean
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
  companies: { tenant_id: string; company_uid: string; name: string; items: number }[] | null
}

export const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))

export const lab = { fontFamily: mono, fontSize: 11, color: C.faint, letterSpacing: '0.04em' } as const

export const STATUS_COLOR: Record<string, string> = { DRAFT: '#94A3B8', APPROVED: '#22C55E', RETIRED: '#FB7185' }

export const KIND_COLOR: Record<string, string> = {
  FINISHED: '#22C55E',
  SEMI: '#38BDF8',
  RAW: '#F472B6',
  PACKAGING: '#A3A3A3',
  CONSUMABLE: '#FBBF24',
  SERVICE: '#A78BFA',
  TRADED: '#FB923C',
}

export const LOSS_LABEL: Record<string, string> = {
  EVAPORATE: 'Evaporate',
  NON_SALEABLE: 'Non-saleable',
  REUSABLE: 'Reusable',
  SALEABLE: 'Saleable',
}

export const num = (v: unknown) => {
  const n = Number(v)
  return isFinite(n) ? n : 0
}

export const fmt = (v: unknown) => {
  const n = Number(v)
  return isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: 4 }) : s(v)
}
