import { errMsg } from '@/shared/ui/kit'
import { flowDeleteNode, flowPaste } from '../../data/flow'
import { withFollowers } from '../../lib/canvas'
import { CLIP, type Pt, type Slot, type WNode } from '../flowShared'
import type { CanvasIn } from './canvasIn'

type Clip = { ids: string[]; x: number; y: number }
/** What was copied last, also in another tab */
function copied(): Clip | null {
  try {
    return JSON.parse(localStorage.getItem(CLIP) || 'null')
  } catch {
    return null
  }
}

/** Copy, paste, duplicate and delete the chosen boxes */
export function useCanvasSelection(p: CanvasIn, centreSlot: () => Slot) {
  const { templateId, supabase, flash, sel, setSel, setBusy, edges, ro, load, nodeById, checkpoint, run, onChanged } = p
  function copySel() {
    const ns = Array.from(sel)
      .map(nodeById)
      .filter(n => n && n.kind !== 'START') as WNode[]
    if (!ns.length) return null
    const clip = {
      ids: ns.map(n => n.id),
      x: Math.min(...ns.map(n => n.pos_x)),
      y: Math.min(...ns.map(n => n.pos_y)),
      from: templateId,
    }
    try {
      localStorage.setItem(CLIP, JSON.stringify(clip))
    } catch {
      /* private mode */
    }
    flash(`Copied ${ns.length} box${ns.length > 1 ? 'es' : ''}. Paste with Ctrl+V, here or in another template.`)
    return clip
  }
  async function paste(clip?: Clip | null, offset?: Pt) {
    clip = clip || copied()
    if (!clip?.ids?.length) {
      flash('Nothing copied yet: select boxes and press Ctrl+C', false)
      return
    }
    const c = centreSlot()
    const dx = offset ? offset.x : Math.round((c.x - clip.x) / 10) * 10,
      dy = offset ? offset.y : Math.round((c.y - clip.y - 100) / 10) * 10
    const ids = await run<string[]>(() =>
      flowPaste(supabase, { p_template: templateId, p_nodes: clip!.ids, p_dx: dx, p_dy: dy }),
    )
    if (Array.isArray(ids)) {
      setSel(new Set(ids))
      flash(
        ids.length
          ? `Pasted ${ids.length} box${ids.length > 1 ? 'es' : ''} with their forms and assignments`
          : 'The copied boxes no longer exist',
        !!ids.length,
      )
    }
  }
  async function duplicate() {
    const c = copySel()
    if (c) await paste(c, { x: 60, y: 60 })
  }
  async function deleteSel() {
    const ids = Array.from(sel).filter(id => nodeById(id)?.kind !== 'START')
    if (!ids.length || ro) return
    if (!window.confirm(`Remove ${ids.length} box${ids.length > 1 ? 'es' : ''}? You can undo this with Ctrl+Z.`)) return
    setBusy(true)
    await checkpoint()
    for (const id of ids) {
      const { error } = await flowDeleteNode(supabase, { p_node: id })
      if (error) {
        flash(errMsg(error), false)
        break
      }
    }
    setBusy(false)
    setSel(new Set())
    await load()
    onChanged?.()
  }
  return { copySel, paste, duplicate, deleteSel, selectBranch: () => setSel(withFollowers(edges, [...sel])) }
}
