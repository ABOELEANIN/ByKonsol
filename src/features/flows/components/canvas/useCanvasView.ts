import { useEffect, type WheelEvent as RWheel } from 'react'
import { fitView } from '../../lib/canvas'
import type { Slot } from '../flowShared'
import type { CanvasIn } from './canvasIn'

/** Zoom, the whole workflow in view, and the place on the canvas under the mouse */
export function useCanvasView(p: CanvasIn) {
  const { zoom, setZoom, pan, setPan, box, boxRef, visible, gnodes, loading, started } = p
  const toWorld = (cx: number, cy: number) => {
    const r = boxRef.current!.getBoundingClientRect()
    return { x: (cx - r.left - pan.x) / zoom, y: (cy - r.top - pan.y) / zoom }
  }
  function zoomAt(wanted: number, cx = box.w / 2, cy = box.h / 2) {
    const z = Math.min(1.6, Math.max(0.2, wanted))
    setPan(p => ({ x: cx - ((cx - p.x) * z) / zoom, y: cy - ((cy - p.y) * z) / zoom }))
    setZoom(z)
  }
  function onWheel(e: RWheel) {
    if (e.ctrlKey || e.metaKey) {
      const r = boxRef.current!.getBoundingClientRect()
      zoomAt(zoom * (e.deltaY > 0 ? 0.9 : 1.1), e.clientX - r.left, e.clientY - r.top)
    } else setPan(p => ({ x: p.x - e.deltaX, y: p.y - e.deltaY }))
  }
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const stop = (ev: WheelEvent) => {
      ev.preventDefault()
    }
    el.addEventListener('wheel', stop, { passive: false })
    return () => el.removeEventListener('wheel', stop)
  }, [loading, started, boxRef])
  function fit() {
    const all = [...visible, ...Object.values(gnodes)]
    const el = boxRef.current
    if (!all.length || !el) return
    const v = fitView(all, el.clientWidth, el.clientHeight)
    setZoom(v.zoom)
    setPan(v.pan)
  }
  function centreSlot(): Slot {
    const r = boxRef.current?.getBoundingClientRect()
    const p = r ? toWorld(r.left + r.width / 2, r.top + r.height / 2) : { x: 0, y: 0 }
    return { after: null, branch: null, before: null, x: Math.round(p.x), y: Math.round(p.y) }
  }
  return { toWorld, zoomAt, onWheel, fit, centreSlot }
}
