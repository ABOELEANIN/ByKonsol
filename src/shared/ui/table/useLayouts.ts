import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import {
  deleteLayout,
  layoutDefaults,
  layoutSetDefault,
  layoutsResetAll,
  myLayouts,
  saveLayouts,
} from '@/shared/data/layouts'
import { withUnsaved, type Pref, type Prefs } from '@/shared/lib/tableLayout'
import { errMsg } from '../kit'
import { useBriefly } from '../useBriefly'

/** What this browser keeps: whose layouts they are, and the changes that are not in the account yet. */
type Kept = { owner: string; own: Prefs; unsaved: Record<string, Pref | null> }
const STORE = 'byk.tables.v2'

function readKept(): Kept | null {
  try {
    localStorage.removeItem('byk.tables.v1') // did not say whose layouts they were
    const k = JSON.parse(localStorage.getItem(STORE) || 'null') as Kept | null
    return k?.owner && k.own && k.unsaved ? k : null
  } catch {
    return null
  }
}
function keep(k: Kept) {
  try {
    localStorage.setItem(STORE, JSON.stringify(k))
  } catch {
    /* storage unavailable: choices last for this visit */
  }
}
const toPrefs = (rows: { table_key: string; pref: unknown }[] | null): Prefs =>
  Object.fromEntries((rows || []).map(r => [r.table_key, (r.pref || {}) as Pref]))

/** The layouts of this person (in the account, with a copy in this browser) and the defaults for everyone. */
export function useLayouts() {
  const supabase = useMemo(() => createClient(), [])
  const [own, setOwn] = useState<Prefs>({})
  const [defaults, setDefaults] = useState<Prefs>({})
  const [note, flash] = useBriefly<string>(3500)
  const prefs = useMemo(() => ({ ...defaults, ...own }), [defaults, own])
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs
  const ownRef = useRef(own)
  const uid = useRef<string | null>(null)
  const unsaved = useRef<Kept['unsaved']>({})
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const show = useCallback((next: Prefs) => {
    ownRef.current = next
    setOwn(next)
    if (uid.current) keep({ owner: uid.current, own: next, unsaved: unsaved.current })
  }, [])

  /** Brings one change to the account. What is refused stays kept, and is tried again at the next visit. */
  const send = useCallback(
    async (h: string) => {
      const p = unsaved.current[h]
      if (!uid.current || p === undefined) return
      const row = { user_id: uid.current, table_key: h, pref: p, updated_at: new Date().toISOString() }
      const { error } = p === null ? await deleteLayout(supabase, h) : await saveLayouts(supabase, [row])
      if (error) return flash(errMsg(error))
      if (unsaved.current[h] === p) delete unsaved.current[h]
      show(ownRef.current)
    },
    [supabase, flash, show],
  )

  const change = useCallback(
    (h: string, p: Pref | null) => {
      unsaved.current[h] = p
      show(withUnsaved(ownRef.current, { [h]: p }))
      clearTimeout(timers.current.get(h))
      timers.current.set(
        h,
        setTimeout(() => send(h), 600),
      )
    },
    [send, show],
  )

  // This browser's copy first (instant), then the layouts in the account and the defaults.
  useEffect(() => {
    const kept = readKept()
    if (kept) {
      ownRef.current = kept.own
      setOwn(kept.own)
    }
    const keptBy = (id: string) => (kept?.owner === id ? kept : null) // another person used this browser before
    let gone = false
    ;(async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (gone || !user) return
      const mineKept = keptBy(user.id)
      const [mine, defs] = await Promise.all([myLayouts(supabase), layoutDefaults(supabase)])
      if (gone) return
      uid.current = user.id
      if (!defs.error) setDefaults(toPrefs(defs.data))
      unsaved.current = { ...mineKept?.unsaved, ...unsaved.current }
      show(withUnsaved(mine.error ? mineKept?.own || {} : toPrefs(mine.data), unsaved.current))
      Object.keys(unsaved.current).forEach(send)
    })()
    return () => {
      gone = true
    }
  }, [supabase, send, show])

  const update = useCallback(
    (h: string, fn: (p: Pref) => Pref) => change(h, fn(ownRef.current[h] || prefsRef.current[h] || {})),
    [change],
  )
  /** Back to the default layout, or the plain table when there is none */
  const resetOne = useCallback((h: string) => change(h, null), [change])

  async function setDefault(h: string, p: Pref | null) {
    const { error } = await layoutSetDefault(supabase, { p_table_key: h, p_pref: p || {} })
    if (error) return flash(errMsg(error))
    setDefaults(d => withUnsaved(d, { [h]: p && Object.keys(p).length ? p : null }))
    flash(p ? 'Default saved for every organization' : 'Default cleared')
  }

  async function resetEveryone() {
    timers.current.forEach(t => clearTimeout(t))
    const { data, error } = await layoutsResetAll(supabase)
    if (error) return flash(errMsg(error))
    unsaved.current = {}
    show({})
    flash(`Reset done: ${data ?? 0} saved layout(s) removed. Everyone now sees the defaults.`)
  }

  return { own, defaults, prefs, prefsRef, note, update, resetOne, setDefault, resetEveryone }
}
export type Layouts = ReturnType<typeof useLayouts>
