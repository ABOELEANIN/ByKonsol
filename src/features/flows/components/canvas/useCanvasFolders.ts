import { errMsg } from '@/shared/ui/kit'
import { deleteAnnotation, insertAnnotation, updateAnnotation } from '../../data/tables'
import type { Ann } from '../flowShared'
import type { CanvasIn } from './canvasIn'

/** Folders of boxes: make, open and close, rename, take apart */
export function useCanvasFolders(p: CanvasIn) {
  const { templateId, supabase, flash, sel, setSel, setNotes, ro, nodeById, run, memberOf } = p
  async function groupSel() {
    const ids = Array.from(sel).filter(id => nodeById(id)?.kind !== 'START')
    if (ids.length < 2) {
      flash('Select at least two boxes to put in a folder (Shift + click)', false)
      return
    }
    if (ids.some(id => memberOf[id])) {
      flash('One of these boxes is already in a folder. Remove it from that folder first.', false)
      return
    }
    const name = window.prompt('Folder name', 'Customs clearance steps')
    if (!name?.trim()) return
    const ok = await run(
      () =>
        insertAnnotation(supabase, {
          template_id: templateId,
          kind: 'GROUP',
          text: name.trim(),
          color: 'blue',
          node_ids: ids,
          collapsed: true,
        }),
      `Folder “${name.trim()}” made · click it to open`,
    )
    if (ok) setSel(new Set())
  }
  async function toggleGroup(g: Ann) {
    const show = (collapsed: boolean) => setNotes(as => as.map(a => (a.id === g.id ? { ...a, collapsed } : a)))
    show(!g.collapsed)
    if (ro) return
    const { error } = await updateAnnotation(supabase, g.id, { collapsed: !g.collapsed })
    if (!error) return
    flash(errMsg(error), false)
    show(g.collapsed)
  }
  async function renameGroup(g: Ann) {
    const name = window.prompt('Folder name', g.text)
    if (!name?.trim() || name.trim() === g.text) return
    await run(() => updateAnnotation(supabase, g.id, { text: name.trim() }), 'Folder renamed')
  }
  const ungroup = (g: Ann) => run(() => deleteAnnotation(supabase, g.id), 'Folder removed · its boxes stay')
  return { groupSel, toggleGroup, renameGroup, ungroup }
}
