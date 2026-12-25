// Moving and resizing columns by the header cells of a table that React renders. Only listens and tags; adds no element.
import { forward, isRtl } from '@/shared/lib/direction'
import { DEFAULT_W, MIN_W, droppedAt, type Meta, type Pref } from '@/shared/lib/tableLayout'

export type Kit = {
  /** the table as it was found on the page last */
  metaOf: (t: HTMLTableElement) => Meta | undefined
  prefOf: (h: string) => Pref | undefined
  update: (h: string, fn: (p: Pref) => Pref) => void
}
const EDGE = 7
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

function resizable(th: HTMLTableCellElement, kit: Kit) {
  const nearEdge = (x: number) => {
    const r = th.getBoundingClientRect()
    const past = isRtl() ? x - r.left : r.right - x
    return past <= EDGE && past >= -2
  }
  th.addEventListener('pointermove', e => {
    if (nearEdge(e.clientX)) th.setAttribute('data-tk-edge', '')
    else th.removeAttribute('data-tk-edge')
  })
  th.addEventListener('pointerleave', () => th.removeAttribute('data-tk-edge'))
  th.addEventListener('pointerdown', e => {
    if (!nearEdge(e.clientX)) return
    const col = columnOf(th, kit)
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
    if (th.hasAttribute('data-tk-edge')) {
      e.preventDefault()
      return
    }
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

export function bindHeader(th: HTMLTableCellElement, kit: Kit) {
  resizable(th, kit)
  movable(th, kit)
}
