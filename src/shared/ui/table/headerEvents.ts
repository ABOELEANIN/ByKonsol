// Moving and resizing columns by the header cells of a table that React renders. Only listens and tags; adds no element.
import { forward, isRtl } from '@/shared/lib/direction'
import { nextSort } from '@/shared/lib/listRows'
import { DEFAULT_W, MIN_W, droppedAt, type Meta, type Pref } from '@/shared/lib/tableLayout'

export type Kit = {
  /** the table as it was found on the page last */
  metaOf: (t: HTMLTableElement) => Meta | undefined
  prefOf: (h: string) => Pref | undefined
  update: (h: string, fn: (p: Pref) => Pref) => void
}
/** How far from the line between two headers the pointer still takes it */
const EDGE = 9
const DRAG = 'text/x-byk-col'

/** The cells of a header that can be changed: one row, no joined cells. */
export function headerCells(t: HTMLTableElement): HTMLTableCellElement[] | null {
  const head = t.tHead
  if (!head || head.rows.length !== 1) return null
  const cells = Array.from(head.rows[0].cells)
  if (cells.length < 2 || cells.some(c => c.colSpan > 1)) return null
  return cells
}

/** Before a table switches to fixed widths: the width each visible column has now, so nothing jumps. */
export function snapshot(t: HTMLTableElement, labels: string[], p?: Pref): Record<string, number> {
  const w: Record<string, number> = { ...(p?.widths || {}) }
  headerCells(t)?.forEach((c, i) => {
    if (w[labels[i]]) return
    const px = Math.round(c.getBoundingClientRect().width)
    w[labels[i]] = px > 0 ? Math.max(px, MIN_W) : DEFAULT_W
  })
  return w
}

function columnOf(th: HTMLTableCellElement, kit: Kit) {
  const table = th.closest('table')
  const meta = table ? kit.metaOf(table) : undefined
  if (!table || !meta) return null
  return { table, meta, label: meta.labels[(headerCells(table) || []).indexOf(th)] }
}

/** The header whose line is under the pointer: this one, or the one before it when the pointer is just past the line. */
function takenAt(th: HTMLTableCellElement, x: number): HTMLTableCellElement | undefined {
  return Array.from(th.parentElement?.children ?? []).find((c): c is HTMLTableCellElement => {
    const r = c.getBoundingClientRect()
    return r.width > 0 && Math.abs((isRtl() ? r.left : r.right) - x) <= EDGE
  })
}

function resizable(th: HTMLTableCellElement, kit: Kit) {
  let shown: Element | undefined
  const show = (next: Element | undefined) => {
    if (shown !== next) shown?.removeAttribute('data-tk-edge')
    next?.setAttribute('data-tk-edge', '')
    shown = next
    th.style.cursor = next ? 'col-resize' : ''
  }
  th.addEventListener('pointermove', e => show(takenAt(th, e.clientX)))
  th.addEventListener('pointerleave', () => show(undefined))
  th.addEventListener('dragstart', e => {
    if (!shown) return
    e.preventDefault()
    e.stopImmediatePropagation()
  })
  th.addEventListener('pointerdown', e => {
    const taken = e.button === 0 ? takenAt(th, e.clientX) : undefined
    const col = taken && columnOf(taken, kit)
    if (!col) return
    e.preventDefault()
    e.stopPropagation()
    const { h, labels } = col.meta
    const base = snapshot(col.table, labels, kit.prefOf(h))
    const startX = e.clientX
    const startW = base[col.label] || DEFAULT_W
    kit.update(h, p => ({ ...p, widths: base }))
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
    const move = (ev: PointerEvent) => {
      const w = Math.max(MIN_W, Math.round(startW + forward() * (ev.clientX - startX)))
      kit.update(h, p => ({ ...p, widths: { ...(p.widths || {}), [col.label]: w } }))
    }
    const stopClick = (ev: MouseEvent) => {
      ev.stopPropagation()
      ev.preventDefault()
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      // the click that ends a resize must not sort the column
      window.addEventListener('click', stopClick, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', stopClick, { capture: true }), 0)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  })
}

/** What is being dragged; null when it is not a column. */
function draggedColumn(e: DragEvent): { h: string; label: string } | null {
  try {
    return JSON.parse(e.dataTransfer?.getData(DRAG) || 'null')
  } catch {
    return null
  }
}

function movable(th: HTMLTableCellElement, kit: Kit) {
  th.setAttribute('draggable', 'true')
  th.addEventListener('dragstart', e => {
    const col = columnOf(th, kit)
    if (!col || !e.dataTransfer) return
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData(DRAG, JSON.stringify({ h: col.meta.h, label: col.label }))
    th.setAttribute('data-tk-dragging', '')
  })
  th.addEventListener('dragend', () => th.removeAttribute('data-tk-dragging'))
  th.addEventListener('dragover', e => {
    if (!e.dataTransfer?.types.includes(DRAG)) return
    e.preventDefault()
    const r = th.getBoundingClientRect()
    th.setAttribute('data-tk-drop', e.clientX < r.left + r.width / 2 ? 'l' : 'r')
  })
  th.addEventListener('dragleave', () => th.removeAttribute('data-tk-drop'))
  th.addEventListener('drop', e => {
    const side = th.getAttribute('data-tk-drop') === (isRtl() ? 'l' : 'r') ? 'r' : 'l'
    th.removeAttribute('data-tk-drop')
    const from = draggedColumn(e)
    if (!from) return
    e.preventDefault()
    const col = columnOf(th, kit)
    if (!col?.label || from.h !== col.meta.h || col.label === from.label) return
    const { h, labels } = col.meta
    const widths = snapshot(col.table, labels, kit.prefOf(h))
    kit.update(h, p => ({ ...p, order: droppedAt(labels, p, from.label, col.label, side), widths }))
  })
}

/** A click on the name of a column sorts by it: up, down, and then as the page had it. */
function sorting(th: HTMLTableCellElement, kit: Kit) {
  const sort = (e: Event) => {
    const col = th.hasAttribute('data-tk-sort') ? columnOf(th, kit) : null
    if (!col || (e.target as Element).closest('button, a, input, select, label')) return
    e.preventDefault()
    kit.update(col.meta.h, p => ({ ...p, sort: nextSort(p.sort ?? null, col.label) ?? undefined }))
  }
  th.addEventListener('click', sort)
  th.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') sort(e)
  })
}

export function bindHeader(th: HTMLTableCellElement, kit: Kit) {
  sorting(th, kit)
  resizable(th, kit)
  movable(th, kit)
}
