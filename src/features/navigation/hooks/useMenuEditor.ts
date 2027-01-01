'use client'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '@/infra/i18n/client'
import { createClient } from '@/infra/supabase/client'
import { rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { storeNavLayout } from '../components/NavLayout'
import type { LayoutRow } from '../lib/menuTree'
import { NAV_CATALOG } from '../components/sidebarNav'
import { navMenuGet, navMenuReset, navMenuSave } from '../data/menuEditor'
import { builtInDraft, catalogOf, hasNamelessGroup, savedDraft, toStore, type MenuNode } from '../lib/menuDraft'

/** The menu that is being arranged, the one that is stored, and saving or resetting it for every user. */
export function useMenuEditor(flash: (m: string, ok?: boolean) => void) {
  const t = useT()
  const supabase = useMemo(() => createClient(), [])
  const cat = useMemo(() => catalogOf(NAV_CATALOG()), [])
  const [draft, setDraft] = useState<MenuNode[] | null>(null)
  const [saved, setSaved] = useState<MenuNode[] | null>(null)
  const [custom, setCustom] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const now = useRef(draft)
  now.current = draft

  const load = useCallback(async () => {
    const { data, error } = await navMenuGet(supabase)
    setFailed(error ? errMsg(error) : '')
    if (error) return
    const rows = rowsOf<LayoutRow>(data)
    const d = rows.length ? savedDraft(rows, cat) : builtInDraft(cat)
    setCustom(rows.length > 0)
    setDraft(d)
    setSaved(d)
  }, [supabase, cat])
  useEffect(() => {
    load()
  }, [load])

  const save = async () => {
    if (!draft) return
    if (hasNamelessGroup(draft)) {
      flash(t('Every group needs a name'), false)
      return
    }
    setBusy(true)
    const { error } = await navMenuSave(supabase, { p_nodes: toStore(draft) })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(t('Menu saved. Every user sees it on their next page load.'))
    storeNavLayout(null)
    setSaved(draft)
    setCustom(true)
    // what was changed meanwhile stays, and waits to be saved
    if (now.current === draft) await load()
  }
  const reset = async () => {
    if (!window.confirm(t('Remove your menu layout and show the built-in menu to every user?'))) return
    setBusy(true)
    const { error } = await navMenuReset(supabase)
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash(t('Built-in menu restored for every user.'))
    storeNavLayout(null)
    await load()
  }
  const change = useCallback((f: (d: MenuNode[]) => MenuNode[]) => setDraft(d => d && f(d)), [])
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  return { cat, draft, dirty, custom, busy, failed, load, change, undo: () => setDraft(saved), save, reset }
}

export type MenuEditor = ReturnType<typeof useMenuEditor>
