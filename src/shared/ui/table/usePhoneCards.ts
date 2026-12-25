import { useEffect } from 'react'
import { PHONE, cardLabel } from '@/shared/lib/tableLayout'
import { headerCells } from './headerEvents'

/** A table with this many columns never fits on a phone. One with fewer becomes cards only when it is too wide. */
const MANY = 4

function setLabel(cell: HTMLTableCellElement, label: string) {
  if (cell.dataset.label !== label) cell.dataset.label = label
}

function isTick(cell: HTMLTableCellElement) {
  return !cell.textContent?.trim() && !!cell.querySelector('input[type="checkbox"], input[type="radio"]')
}

/** A cell with more words than this takes the whole width of the card */
const LONG = 60

/** Writes the name of the column on each cell. A cell that goes over more columns needs none. */
function label(t: HTMLTableElement, names: string[]) {
  for (const part of [...Array.from(t.tBodies), ...(t.tFoot ? [t.tFoot] : [])])
    for (const row of Array.from(part.rows)) {
      let at = 0
      Array.from(row.cells).forEach((cell, i) => {
        setLabel(cell, cell.colSpan > 1 ? '' : (names[at] ?? ''))
        cell.classList.toggle('byk-card-tick', i === 0 && isTick(cell))
        cell.classList.toggle('byk-card-wide', (cell.textContent || '').trim().length > LONG)
        at += cell.colSpan
      })
    }
}

function tooWide(t: HTMLTableElement) {
  return t.scrollWidth > t.clientWidth + 1 && t.clientWidth > 0
}

/**
 * On a phone each row of a wide table is shown as a card (src/app/phone.css). The rows stay what React made of them: they only
 * get the names of the columns. `byk-stack-table` has a phone layout of its own, `byk-wide` stays a table that moves sideways.
 */
export function usePhoneCards(path: string) {
  useEffect(() => {
    const root = document.querySelector('.byk-main')
    if (!root) return
    const phone = window.matchMedia(PHONE)

    const scan = () => {
      if (!phone.matches) return
      root.querySelectorAll<HTMLTableElement>('table:not(.byk-stack-table, .byk-wide)').forEach(t => {
        const cells = headerCells(t)
        if (!cells || t.closest('[contenteditable="true"], .byk-paper')) return
        if (!t.classList.contains('byk-cards') && cells.length < MANY && !tooWide(t)) return
        t.classList.add('byk-cards')
        label(
          t,
          cells.map(c => cardLabel(c.textContent || '')),
        )
      })
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    const later = () => {
      clearTimeout(timer)
      timer = setTimeout(scan, 60)
    }
    scan()
    // characterData: the names of the columns change with the language
    const mo = new MutationObserver(later)
    mo.observe(root, { childList: true, subtree: true, characterData: true })
    phone.addEventListener('change', scan)
    return () => {
      mo.disconnect()
      phone.removeEventListener('change', scan)
      clearTimeout(timer)
    }
  }, [path])
}
