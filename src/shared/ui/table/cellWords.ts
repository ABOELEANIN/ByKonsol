/** What a person reads in a cell. */
const SKIP = 'button, input, select, textarea, svg'

/** The words of a cell without its buttons, one space between the parts */
export function wordsOf(cell: Element): string {
  const parts: string[] = []
  const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode())
    if (!n.parentElement?.closest(SKIP)) parts.push(n.textContent ?? '')
  return parts.join(' ').replace(/\s+/g, ' ').trim()
}

/** What a field of a form in the cell holds */
function heldIn(cell: Element): string {
  const tick = cell.querySelector<HTMLInputElement>('input[type="checkbox"], input[type="radio"]')
  if (tick) return tick.checked ? '1' : '2'
  const field = cell.querySelector<HTMLInputElement | HTMLSelectElement>('input, select, textarea')
  return field instanceof HTMLSelectElement ? (field.selectedOptions[0]?.text ?? '') : (field?.value ?? '')
}

/** The value a column is sorted by: the words, else what a field holds, else the words on a button */
export const valueOf = (cell: Element | undefined): string =>
  cell ? wordsOf(cell) || heldIn(cell).trim() || (cell.textContent ?? '').replace(/\s+/g, ' ').trim() : ''
