import type { DragEvent } from 'react'
import type { CanvasIn } from './canvas/canvasIn'
import { useCanvasFolders } from './canvas/useCanvasFolders'
import { useCanvasPointer } from './canvas/useCanvasPointer'
import { useCanvasSelection } from './canvas/useCanvasSelection'
import { useCanvasView } from './canvas/useCanvasView'
import { H, type Kind } from './flowShared'

/** Everything that is done on the canvas of the workflow editor */
export function useCanvasActions(p: CanvasIn) {
  const { ro, setAdding, addNote } = p
  const { toWorld, ...view } = useCanvasView(p)
  const folders = useCanvasFolders(p)
  const pointer = useCanvasPointer(p, toWorld, folders.toggleGroup)
  const selection = useCanvasSelection(p, view.centreSlot)
  function dropNew(e: DragEvent) {
    const kind = e.dataTransfer.getData('text/flow-kind')
    if (!kind || ro) return
    e.preventDefault()
    const p = toWorld(e.clientX, e.clientY)
    if (kind === 'NOTE') {
      addNote(Math.round(p.x), Math.round(p.y))
      return
    }
    setAdding({
      kind: kind as Kind,
      slot: { after: null, branch: null, before: null, x: Math.round(p.x), y: Math.round(p.y - H / 2) },
    })
  }
  return { ...view, ...folders, ...pointer, ...selection, dropNew }
}
