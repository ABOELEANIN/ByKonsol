import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { mapFrame, middle } from '../lib/flowGraph'
import type { WNode } from './flowShared'

/** Which part of the canvas is in view: the place, the zoom and the size of the window on it. */
export function useFlowView(nodes: WNode[], loading: boolean) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 40 })
  const [box, setBox] = useState({ w: 900, h: 520 })
  const boxRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = boxRef.current
    if (!el) return
    const ob = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }))
    ob.observe(el)
    return () => ob.disconnect()
  }, [loading])

  const centred = useRef(false)
  useEffect(() => {
    // the canvas is there one drawing after the boxes: without `loading` it would jump at the first move of a box
    if (loading || centred.current || !nodes.length || !boxRef.current) return
    centred.current = true
    setPan(middle(nodes, boxRef.current.clientWidth))
  }, [nodes, loading])

  return {
    ...{ zoom, setZoom, pan, setPan, box, boxRef },
    /** the next boxes are brought to the middle, as on the first opening */
    recentre() {
      centred.current = false
    },
    /** the point of the canvas in the middle of the window */
    centre: () => ({ x: Math.round((box.w / 2 - pan.x) / zoom), y: Math.round((box.h / 2 - pan.y) / zoom) }),
    /** a click on the small map brings that place to the middle */
    jump(e: PointerEvent<SVGSVGElement>, mm: ReturnType<typeof mapFrame>) {
      if (!mm) return
      const r = e.currentTarget.getBoundingClientRect()
      const x = mm.x0 + (e.clientX - r.left) / mm.s
      const y = mm.y0 + (e.clientY - r.top) / mm.s
      setPan({ x: box.w / 2 - x * zoom, y: box.h / 2 - y * zoom })
    },
  }
}
