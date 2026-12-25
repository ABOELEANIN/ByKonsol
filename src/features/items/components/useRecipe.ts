'use client'

import { useState, useEffect } from 'react'
import { recipeGet, recipeSave, recipeStatus, recipeNewVersion, bomExplode } from '../data/items'
import { errMsg } from '@/shared/ui/kit'
import { todayIso } from '@/shared/lib/format'
import { blankLine, num, recipePayload, recipeProblem, type Line } from '../lib/recipeRules'
import { s } from './recipesShared'
import type { Any, Meta } from './recipesShared'
import type { Db } from '@/infra/supabase/types'

export type RecipeProps = {
  id: number | null
  startItem?: Any
  meta: Meta
  supabase: Db
  flash: (m: string, ok?: boolean) => void
  tenant: string | null
  onChanged: (id?: number | null) => void
}

const DONE = { DELETE: 'Draft deleted', RETIRE: 'Bill of material retired', APPROVE: 'Bill of material approved' }

/** The recipe as the fields of the screen hold it: numbers as text */
const headOf = (r: Any) =>
  ({
    item_code: r.item_code,
    description: r.description,
    uom: r.uom,
    base_qty: s(r.base_qty),
    alternative: s(r.alternative),
    effective_from: s(r.effective_from),
    effective_to: s(r.effective_to),
    note: s(r.note),
    status: r.status,
    version: s(r.version),
    approved_by: s(r.approved_by),
    approved_at: s(r.approved_at),
  }) as Any
const linesOf = (r: Any): Line[] =>
  (r.lines as Any[]).map(l => ({
    component_code: l.component_code,
    description: s(l.description),
    type_code: s(l.type_code),
    kind: s(l.kind),
    uom: s(l.uom),
    qty: s(l.qty),
    qty_basis: l.qty_basis,
    losses: ((l.losses || []) as Any[]).map(x => ({ loss_class: x.loss_class, loss_pct: s(x.loss_pct) })),
    alt_group: s(l.alt_group),
    alt_priority: s(l.alt_priority),
    has_recipe: !!l.has_recipe,
  }))

/** One bill of material: reading, changing, saving, approving, and all its levels. */
export function useRecipe({ id, startItem, meta, supabase, flash, tenant, onChanged }: RecipeProps) {
  const [h, setH] = useState<Any>(
    () =>
      ({
        item_code: s(startItem?.item_code),
        description: s(startItem?.description),
        uom: '',
        base_qty: '1',
        alternative: '1',
        effective_from: todayIso(),
        effective_to: '',
        note: '',
        status: 'DRAFT',
        version: '',
      }) as Any,
  )
  const [lines, setLines] = useState<Line[]>(() => [blankLine()])
  const [busy, setBusy] = useState(false)
  const [loaded, setLoaded] = useState(id === null)
  const [ex, setEx] = useState<Any | null>(null)
  const [exQty, setExQty] = useState('1')
  const [exDate, setExDate] = useState(todayIso())
  const [why, setWhy] = useState('') // it could not be read
  const [turn, setTurn] = useState(0) // read again when it is approved or retired: its number stays the same

  useEffect(() => {
    if (id === null) return
    let on = true
    recipeGet(supabase, { p_tenant: tenant, p_recipe_id: id }).then(({ data, error }) => {
      if (!on) return
      setWhy(error ? errMsg(error) : '')
      if (error) return
      const r = data as Any
      setH(headOf(r))
      setLines(linesOf(r))
      setLoaded(true)
    })
    return () => {
      on = false
    }
  }, [id, supabase, tenant, turn])

  const byHand = meta.can_write && meta.entry_mode !== 'SOURCE'
  const edit = byHand && h.status === 'DRAFT'
  const up = (p: Partial<Any>) => setH(x => ({ ...x, ...p }))
  const setLine = (i: number, p: Partial<Line>) => setLines(ls => ls.map((l, k) => (k === i ? { ...l, ...p } : l)))

  async function save(then?: 'APPROVE') {
    const bad = recipeProblem(h, lines)
    if (bad) return flash(bad, false)
    setBusy(true)
    const { data, error } = await recipeSave(supabase, { p_tenant: tenant, p_recipe: recipePayload(id, h, lines) })
    if (error) {
      setBusy(false)
      return flash(errMsg(error), false)
    }
    const rid = Number((data as Any)?.recipe_id)
    if (then === 'APPROVE') {
      const r2 = await recipeStatus(supabase, { p_tenant: tenant, p_recipe_id: rid, p_action: 'APPROVE' })
      setBusy(false)
      if (r2.error) {
        flash(errMsg(r2.error), false)
        onChanged(rid)
        return
      }
      flash('Bill of material approved')
      setTurn(n => n + 1)
    } else {
      setBusy(false)
      flash('Bill of material saved as draft')
    }
    onChanged(rid)
  }
  async function act(action: 'RETIRE' | 'DELETE' | 'APPROVE') {
    setBusy(true)
    const { error } = await recipeStatus(supabase, { p_tenant: tenant, p_recipe_id: id, p_action: action })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash(DONE[action])
    if (action !== 'DELETE') setTurn(n => n + 1)
    onChanged(action === 'DELETE' ? null : id)
  }
  async function newVersion() {
    setBusy(true)
    const { data, error } = await recipeNewVersion(supabase, { p_tenant: tenant, p_recipe_id: id })
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    flash('New draft version made')
    onChanged(Number((data as Any)?.recipe_id))
  }
  /** Another quantity or day: what was worked out before no longer fits */
  const anew = (put: () => void) => {
    put()
    setEx(null)
  }
  async function explode() {
    const { data, error } = await bomExplode(supabase, {
      p_tenant: tenant,
      p_item: h.item_code,
      p_qty: num(exQty) || 1,
      p_as_of: exDate || null,
      p_drafts: true,
    })
    if (error) return flash(errMsg(error), false)
    setEx(data as Any)
  }

  return {
    id,
    meta,
    supabase,
    tenant,
    h,
    up,
    lines,
    setLines,
    setLine,
    busy,
    loaded,
    why,
    again: () => setTurn(n => n + 1),
    byHand,
    edit,
    save,
    act,
    newVersion,
    ex,
    exQty,
    setExQty: (q: string) => anew(() => setExQty(q)),
    exDate,
    setExDate: (d: string) => anew(() => setExDate(d)),
    explode,
  }
}

export type RecipeModel = ReturnType<typeof useRecipe>
