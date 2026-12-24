import { useRef, useState, type RefObject } from 'react'
import type { Json } from '@/infra/supabase/database.types'
import type { Db } from '@/infra/supabase/types'
import { errMsg } from '@/shared/ui/kit'
import { flowLoad, flowSnapshot } from '../data/flow'

type Answer = { data?: unknown; error: { message: string } | null }

/** Makes a change with a way back: whole drafts are kept in this browser tab, at most 40. */
export function useFlowUndo(p: {
  supabase: Db
  templateId: string
  ro: boolean
  flash: (msg: string, ok?: boolean) => void
  load: () => Promise<void>
  onChanged?: () => void
  onSwapped: () => void
}) {
  const { supabase, templateId, ro, flash, load, onChanged } = p
  const [busy, setBusy] = useState(false)
  const undoS = useRef<Json[]>([])
  const redoS = useRef<Json[]>([])
  const [, bump] = useState(0)
  const redraw = () => bump(x => x + 1)

  /** Keeps the draft as it is now; false when it could not be read. */
  async function checkpoint() {
    const { data, error } = await flowSnapshot(supabase, { p_template: templateId })
    if (error || !data) return false
    undoS.current.push(data)
    if (undoS.current.length > 40) undoS.current.shift()
    redoS.current = []
    redraw()
    return true
  }
  async function swap(from: RefObject<Json[]>, to: RefObject<Json[]>, word: 'Undone' | 'Redone') {
    if (ro || busy || !from.current.length) return
    setBusy(true)
    const now = (await flowSnapshot(supabase, { p_template: templateId })).data
    const snap = from.current.pop() ?? null
    const { error } = await flowLoad(supabase, {
      p_template: templateId,
      p_snap: snap,
      p_summary: word === 'Undone' ? 'undid a change' : 'redid a change',
    })
    setBusy(false)
    if (error) {
      from.current.push(snap)
      return flash(errMsg(error), false)
    }
    if (now) to.current.push(now)
    redraw()
    p.onSwapped()
    await load()
    onChanged?.()
    flash(word)
  }
  async function run<T = unknown>(fn: () => PromiseLike<Answer>, ok?: string, undoable = true): Promise<T | undefined> {
    if (ro) {
      flash('View only: someone else is editing this workflow', false)
      return undefined
    }
    setBusy(true)
    const kept = undoable && (await checkpoint())
    const { data, error } = await fn()
    setBusy(false)
    if (error) {
      if (kept) {
        undoS.current.pop()
        redraw()
      }
      flash(errMsg(error), false)
      return undefined
    }
    if (ok) flash(ok)
    await load()
    onChanged?.()
    return (data ?? true) as T
  }
  return {
    ...{ busy, setBusy, run },
    checkpoint: async () => void (await checkpoint()),
    undo: () => swap(undoS, redoS, 'Undone'),
    redo: () => swap(redoS, undoS, 'Redone'),
    undoCount: undoS.current.length,
    redoCount: redoS.current.length,
    /** Another workflow took the place of the draft: the earlier steps do not lead back any more. */
    forget() {
      undoS.current = []
      redoS.current = []
      redraw()
    },
  }
}
