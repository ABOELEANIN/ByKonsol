import { useId, useState, type KeyboardEvent } from 'react'

/** The keys of a field with a list under it: the arrows choose a line, Enter takes it, Escape closes the list. */
export function useListKeys<T>(list: T[], pick: (line: T) => void, close: () => void) {
  const id = useId()
  const [on, setOn] = useState(-1)
  const act: Record<string, () => void> = {
    ArrowDown: () => setOn(Math.min(on + 1, list.length - 1)),
    ArrowUp: () => setOn(Math.max(on - 1, 0)),
    Escape: close,
    ...(list[on] && { Enter: () => pick(list[on]) }),
  }
  const onKeyDown = (e: KeyboardEvent) => {
    if (!list.length || !act[e.key]) return
    e.preventDefault()
    e.stopPropagation() // Escape closes the list, not the window around it
    act[e.key]()
  }
  const listed = list.length > 0
  const field = {
    role: 'combobox',
    'aria-autocomplete': 'list',
    'aria-expanded': listed,
    'aria-controls': listed ? id : undefined,
    'aria-activedescendant': list[on] ? `${id}-${on}` : undefined,
    onKeyDown,
  } as const
  return { id, on, setOn, field }
}
