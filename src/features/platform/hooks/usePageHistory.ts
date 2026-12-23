'use client'
import { useCallback, useEffect, useState } from 'react'
import type { LandingContent } from '@/components/landing/content'
import { changed, redone, startWith, undone, type History } from '../lib/pageHistory'

/** The page being edited, with undo and redo (also Ctrl+Z and Ctrl+Shift+Z outside a text field). */
export function usePageHistory(first: LandingContent) {
  const [h, setH] = useState<History>(() => startWith(first))
  const set = useCallback((fn: (x: LandingContent) => LandingContent) => setH(p => changed(p, fn(p.now))), [])
  const start = useCallback((page: LandingContent) => setH(startWith(page)), [])
  const undo = useCallback(() => setH(undone), [])
  const redo = useCallback(() => setH(redone), [])
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return
      e.preventDefault()
      if (e.shiftKey) redo()
      else undo()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [undo, redo])
  return { c: h.now, set, start, undo, redo, canUndo: h.past.length > 0, canRedo: h.future.length > 0 }
}
