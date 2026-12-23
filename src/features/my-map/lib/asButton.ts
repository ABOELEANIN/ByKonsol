import type { KeyboardEvent } from 'react'

/** A row that works like a button, with the mouse and with Enter or Space */
export const asButton = (act: () => void) => ({
  role: 'button' as const,
  tabIndex: 0,
  onClick: act,
  onKeyDown: (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    e.preventDefault()
    act()
  },
})
