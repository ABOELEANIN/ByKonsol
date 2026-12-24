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

type Press = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey'>
/** One shortcut. Some need a selection, some change the workflow and are off when it can only be looked at. */
type Shortcut = { act: (k: Keys, e: Press) => () => void; selection?: true; changes?: true }
const remove: Shortcut = { act: k => k.remove, selection: true, changes: true }
const larger: Shortcut = { act: k => () => k.zoomBy(1.15) }
const ANY: Record<string, Shortcut> = { delete: remove, backspace: remove, escape: { act: k => k.escape } }
const WITH_CTRL: Record<string, Shortcut> = {
  ...ANY,
  z: { act: (k, e) => (e.shiftKey ? k.redo : k.undo) },
  y: { act: k => k.redo },
  c: { act: k => k.copy, selection: true },
  v: { act: k => k.paste, changes: true },
  d: { act: k => k.duplicate, selection: true, changes: true },
  a: { act: k => k.selectAll },
  g: { act: k => k.group, selection: true, changes: true },
}
const ALONE: Record<string, Shortcut> = {
  ...ANY,
  '+': larger,
  '=': larger,
  '-': { act: k => () => k.zoomBy(0.87) },
  '0': { act: k => k.fit },
}

/** What a key does on the canvas, or undefined when it is not ours. */
export function flowKey(e: Press, k: Keys) {
  const keys = e.ctrlKey || e.metaKey ? WITH_CTRL : ALONE
  const key = e.key.toLowerCase()
  const s = Object.hasOwn(keys, key) ? keys[key] : undefined
  if (!s || (s.selection && !k.selected) || (s.changes && k.ro)) return undefined
  return s.act(k, e)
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
