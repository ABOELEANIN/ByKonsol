import { isRtl } from '@/shared/lib/direction'
import { useEffect, useRef, useState } from 'react'

type Place = { h: string; top: number; end: number }

const outside = (r: DOMRect, e: PointerEvent) =>
  e.clientX < r.left - 30 || e.clientX > r.right + 30 || e.clientY < r.top - 40 || e.clientY > r.bottom + 30

const near = (e: PointerEvent, what: string) => (e.target as Element | null)?.closest?.(what)
function placeOf(t: HTMLTableElement) {
  const r = t.getBoundingClientRect()
  const box = (t.parentElement || t).getBoundingClientRect()
  return {
    h: t.getAttribute('data-tk') || '',
    top: Math.max(r.top, box.top, 0),
    end: isRtl() ? Math.max(r.left, box.left, 0) : window.innerWidth - Math.min(r.right, box.right, window.innerWidth),
  }
}

/** The table under the pointer and where its COLUMNS button goes. While the chooser is open, it stays. */
export function useTableUnderPointer(path: string) {
  const [active, setActive] = useState<Place | null>(null)
  const [open, setOpen] = useState(false)
  const openRef = useRef(open)
  openRef.current = open
  const last = useRef<HTMLTableElement | null>(null)

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (openRef.current) return
      if (near(e, '[data-tk-ui]')) return
      const t = near(e, 'table[data-tk]') as HTMLTableElement | null | undefined
      if (!t) {
        if (last.current && (!last.current.isConnected || outside(last.current.getBoundingClientRect(), e))) {
          last.current = null
          setActive(null)
        }
        return
      }
      last.current = t
      const next = placeOf(t)
      setActive(a => (a && a.h === next.h && a.top === next.top && a.end === next.end ? a : next))
    }
    const onScroll = () => {
      if (!openRef.current) setActive(null)
    }
    const onDown = (e: PointerEvent) => {
      if (openRef.current && !(e.target as Element | null)?.closest?.('[data-tk-ui]')) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('pointermove', onMove)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointermove', onMove)
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [])

  useEffect(() => {
    setActive(null)
    setOpen(false)
  }, [path])

  return { active, open, setOpen }
}
