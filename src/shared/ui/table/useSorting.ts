import { useEffect } from 'react'
import { PHONE, type Meta, type Pref, type Prefs } from '@/shared/lib/tableLayout'
import { inOrder } from '@/shared/lib/sortValue'
import { valueOf } from './cellWords'
import { headerCells } from './headerEvents'

/** On a phone the names to sort by take a line of their own above the cards: not worth it for a few rows */
const FEW = 5

/** A list that sorts itself (ListTable, PeopleList) says so on its header before this page kit does */
const sortsItself = (cells: HTMLElement[]) =>
  cells.some(c => c.querySelector('button') || (c.hasAttribute('aria-sort') && !c.hasAttribute('data-tk-sort')))

const joined = (row: HTMLTableRowElement) => Array.from(row.cells).some(c => c.colSpan > 1)

/** The rows of one part of a table: a row with joined cells unfolds below the row above it, and stays with it. */
function groups(part: HTMLTableSectionElement): HTMLTableRowElement[][] {
  const all: HTMLTableRowElement[][] = []
  for (const row of Array.from(part.rows)) {
    if (!joined(row)) all.push([row])
    else if (all.length) all[all.length - 1].push(row)
  }
  return all
}

const setOrder = (row: HTMLElement, order: string) => {
  if (row.style.order !== order) row.style.order = order
}

/** Puts the rows in order by style only, so that React finds them where it left them. */
function arrange(t: HTMLTableElement, at: number, down: boolean) {
  for (const part of Array.from(t.tBodies)) {
    Array.from(part.rows).forEach(row => setOrder(row, '-1')) // words above the first row stay there
    groups(part)
      .map(rows => ({ rows, value: valueOf(rows[0].cells[at]) }))
      .sort((a, b) => inOrder(a.value, b.value, down))
      .forEach(({ rows }, i) => rows.forEach(row => setOrder(row, String(i))))
  }
}

function leaveOrder(t: HTMLTableElement) {
  for (const part of Array.from(t.tBodies)) for (const row of Array.from(part.rows)) setOrder(row, '')
}

function mark(th: HTMLTableCellElement, way: 'none' | 'ascending' | 'descending' | null) {
  if (!way) {
    if (!th.hasAttribute('data-tk-sort')) return
    for (const name of ['data-tk-sort', 'aria-sort', 'tabindex']) th.removeAttribute(name)
    return
  }
  if (th.getAttribute('aria-sort') === way && th.hasAttribute('data-tk-sort')) return
  th.setAttribute('data-tk-sort', '')
  th.setAttribute('aria-sort', way)
  th.tabIndex = 0
}

function sortable(t: HTMLTableElement, cells: HTMLTableCellElement[], phone: boolean) {
  if (sortsItself(cells) || t.closest('[contenteditable="true"], .byk-paper')) return false
  const rows = Array.from(t.tBodies).map(part => groups(part).length)
  return Math.max(0, ...rows) > (phone ? FEW : 1)
}

/** While a person types in a row, the rows stay where they are. */
const typingIn = (t: HTMLTableElement) => {
  const field = document.activeElement
  return !!field?.matches('input, select, textarea') && t.contains(field)
}

/** One table: the mark on each of its headers, and its rows in the order that was asked for */
function sortTable(t: HTMLTableElement, labels: string[], sort: Pref['sort'], phone: boolean) {
  const cells = headerCells(t)
  if (!cells) return
  const can = sortable(t, cells, phone)
  const at = sort ? labels.indexOf(sort.col) : -1
  const way = sort?.down ? 'descending' : 'ascending'
  cells.forEach((th, i) => {
    const named = !!th.textContent?.trim() && !th.querySelector('input, select')
    mark(th, !can || !named ? null : i === at ? way : 'none')
  })
  if (typingIn(t)) return
  if (can && sort && at >= 0) arrange(t, at, sort.down)
  else leaveOrder(t)
}

/** Marks the headers that sort, and puts the rows of each table in the order that was asked for. */
export function useSorting(metas: Meta[], prefs: Prefs) {
  useEffect(() => {
    const root = document.querySelector('.byk-main')
    if (!root) return
    const phone = window.matchMedia(PHONE)
    const scan = () => {
      for (const { h, labels } of metas) {
        const t = root.querySelector<HTMLTableElement>(`table[data-tk="${h}"]`)
        if (t) sortTable(t, labels, prefs[h]?.sort, phone.matches)
      }
    }
    let timer: ReturnType<typeof setTimeout> | undefined
    scan()
    const mo = new MutationObserver(() => {
      clearTimeout(timer)
      timer = setTimeout(scan, 130)
    })
    mo.observe(root, { childList: true, subtree: true, characterData: true })
    phone.addEventListener('change', scan)
    return () => {
      mo.disconnect()
      phone.removeEventListener('change', scan)
      clearTimeout(timer)
    }
  }, [metas, prefs])
}
