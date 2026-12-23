import type { KeyboardEvent } from 'react'

/** Enter or Space on the thing itself does what a click does; a key pressed in a button inside it stays with that button. */
const onKeys = (act: () => void) => (e: KeyboardEvent) => {
  if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return
  e.preventDefault()
  act()
}

/** For something that looks like a text or a card and works like a button: it can be reached and pressed with the keyboard. */
export const press = (act: () => void) =>
  ({ role: 'button', tabIndex: 0, onClick: act, onKeyDown: onKeys(act) }) as const

/** For a table row that opens something. Without an action the row is only text. It stays a row for a screen reader. */
export const pressRow = (act: (() => void) | false | undefined) =>
  act ? { tabIndex: 0, onClick: act, onKeyDown: onKeys(act) } : {}
