import { useEffect } from 'react'

type Keys = {
  /** false while a window is open: the keys belong to it */
  on: boolean
  ro: boolean
  selected: boolean
  undo: () => void
  redo: () => void
  copy: () => void
  paste: () => void
  duplicate: () => void
  selectAll: () => void
  group: () => void
  remove: () => void
  escape: () => void
  zoomBy: (factor: number) => void
  fit: () => void
}

/** What a key does on the canvas, or undefined when it is not ours. */
export function flowKey(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey'>, k: Keys) {
  const key = e.key.toLowerCase()
  const edit = !k.ro
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z') return e.shiftKey ? k.redo : k.undo
    if (key === 'y') return k.redo
    if (key === 'c' && k.selected) return k.copy
    if (key === 'v' && edit) return k.paste
    if (key === 'd' && k.selected && edit) return k.duplicate
    if (key === 'a') return k.selectAll
    if (key === 'g' && k.selected && edit) return k.group
  }
  if ((key === 'delete' || key === 'backspace') && k.selected && edit) return k.remove
  if (key === 'escape') return k.escape
  if (e.ctrlKey || e.metaKey) return undefined
  if (key === '+' || key === '=') return () => k.zoomBy(1.15)
  if (key === '-') return () => k.zoomBy(0.87)
  if (key === '0') return k.fit
  return undefined
}

/** The keyboard shortcuts of the canvas; typing in a field is left alone. */
export function useFlowKeys(keys: Keys) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null
      if (t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable)) return
      const act = keys.on ? flowKey(e, keys) : undefined
      if (!act) return
      if (e.ctrlKey || e.metaKey || ['Delete', 'Backspace'].includes(e.key)) e.preventDefault()
      act()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
}
