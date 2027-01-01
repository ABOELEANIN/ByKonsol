'use client'
import { useEffect, useRef, useState, type ReactNode } from 'react'

/** A box that scrolls sideways when its table is wider. Only then the Tab key stops at it, so that the arrow keys can scroll it. */
export function ScrollBox({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(false)
  useEffect(() => {
    const at = box.current
    if (!at || typeof ResizeObserver === 'undefined') return
    const sizes = new ResizeObserver(() => setWide(at.scrollWidth > at.clientWidth))
    for (const el of [at, ...at.children]) sizes.observe(el)
    return () => sizes.disconnect()
  }, [])
  return (
    <div ref={box} style={{ overflowX: 'auto' }} tabIndex={wide ? 0 : undefined}>
      {children}
    </div>
  )
}
