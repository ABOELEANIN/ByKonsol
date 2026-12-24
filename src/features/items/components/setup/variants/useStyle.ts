'use client'
import { useCallback, useEffect, useRef, useState, type SetStateAction } from 'react'
import { unread } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { changeVariants, itemxGet, itemxPacks, recipeList } from '../../../data/items'
import { axesOf, namedAxes, recipeOf, sameAxes, type Axis } from '../../../lib/variants'
import type { Any, P } from '../shared'

type Style = { d: Any; packs: { variants: Any[]; packs: Any[] }; recipeId: number | null; version: number }

const packsOf = (data: Any | null) => ({ variants: data?.variants || [], packs: data?.packs || [] })

/** The chosen style with its axes, variants, packs and recipe. Only the newest answer is shown. */
export function useStyle({ supabase, tenant, flash }: Pick<P, 'supabase' | 'tenant' | 'flash'>) {
  const [style, setStyle] = useState('')
  const [now, setNow] = useState<Style | null>(null)
  const [axes, setAxes] = useState<Axis[]>([])
  const [busy, setBusy] = useState(false)
  const flashRef = useRef(flash)
  flashRef.current = flash
  const round = useRef(0)
  // changes typed on the screen, and how many of them are saved: an answer never takes away one that is not saved yet
  const typed = useRef(0)
  const kept = useRef(0)

  const load = useCallback(
    async (c: string) => {
      const mine = ++round.current
      if (!c) return
      const [g, pk, rl] = await Promise.all([
        itemxGet(supabase, { p_tenant: tenant, p_item: c }),
        itemxPacks(supabase, { p_tenant: tenant, p_parent: c }),
        recipeList(supabase, { p_tenant: tenant, p_q: c }),
      ])
      if (mine !== round.current) return
      // without its recipes the style would look as if it had none
      const why = unread(g, pk, rl)
      if (why) return flashRef.current(why, false)
      const d = g.data as Any
      setNow({
        d,
        packs: packsOf(pk.data as Any | null),
        recipeId: recipeOf((rl.data as Any | null)?.recipes || [], c),
        version: mine,
      })
      if (typed.current === kept.current) setAxes(axesOf(d.axes || []))
    },
    [supabase, tenant],
  )
  // another style: what belongs to the one before must not stay, or it could be saved into this one
  useEffect(() => {
    kept.current = typed.current
    setNow(null)
    setAxes([])
  }, [style])
  const [saved, setSaved] = useState(0)
  useEffect(() => {
    load(style)
  }, [style, saved, load])
  const reload = () => setSaved(n => n + 1)

  async function change(fn: string, args: Record<string, unknown>) {
    const { data, error } = await changeVariants(supabase, fn, tenant, { p_item: style, ...args })
    if (error) flash(errMsg(error), false)
    return error ? null : (data as Any)
  }
  const saveAxes = () => change('fn_itemx_axes_save', { p_axes: namedAxes(axes) })
  async function run(work: () => Promise<string | null>) {
    const before = typed.current
    setBusy(true)
    const done = await work()
    setBusy(false)
    if (!done) return
    kept.current = before
    flash(done)
    reload()
  }

  return {
    ...{ style, setStyle, now, axes, busy, reload },
    setAxes: (next: SetStateAction<Axis[]>) => {
      typed.current++
      setAxes(next)
    },
    makeStyle: () =>
      run(async () => ((await change('fn_itemx_template_set', { p_on: true })) ? 'This is now a style' : null)),
    save: () => run(async () => ((await saveAxes()) ? 'Sizes and colours saved' : null)),
    /** Creates the variants of the axes as they stand on the screen, so what was changed is saved first */
    createVariants: () =>
      run(async () => {
        if (!sameAxes(axes, axesOf(now?.d.axes || [])) && !(await saveAxes())) return null
        const r = await change('fn_itemx_generate_variants', {})
        return r ? `${r.created} variants created` : null
      }),
  }
}
export type StyleState = ReturnType<typeof useStyle>
