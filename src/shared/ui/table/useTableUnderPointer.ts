import { useEffect, useRef, useState } from 'react'

type Place = { h: string; top: number; right: number }

const outside = (r: DOMRect, e: PointerEvent) =>
  e.clientX < r.left - 30 || e.clientX > r.right + 30 || e.clientY < r.top - 40 || e.clientY > r.bottom + 30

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
      const el = e.target as Element | null
      if (el?.closest?.('[data-tk-ui]')) return
      const t = el?.closest?.<HTMLTableElement>('table[data-tk]')
      if (!t) {
        if (last.current && (!last.current.isConnected || outside(last.current.getBoundingClientRect(), e))) {
          last.current = null
          setActive(null)
        }
        return
      }
      last.current = t
      const r = t.getBoundingClientRect()
      const box = (t.parentElement || t).getBoundingClientRect()
      const next = {
        h: t.getAttribute('data-tk') || '',
        top: Math.max(r.top, box.top, 0),
        right: Math.min(r.right, box.right, window.innerWidth),
      }
      setActive(a => (a && a.h === next.h && a.top === next.top && a.right === next.right ? a : next))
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
