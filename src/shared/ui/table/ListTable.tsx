'use client'
/**
 * A list of records: search, order by a column, pages, saved views and a file. It works with the words that stand in the rows,
 * so it finds and orders what a person reads, in the language of the screen. Each record has a <tbody> of its own: the part that
 * unfolds below a record stays with it.
 */
import { Children, isValidElement, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { downloadCsv } from '@/shared/lib/download'
import { fileRows, listed, nextSort, type RowWords, type Sort } from '@/shared/lib/listRows'
import { Btn, C, Input, Th } from '../kit'
import { ListViews } from './ListViews'

/** With fewer records everything is seen at once, and only the file is offered */
const FEW = 5
const PAGE = 50
const SKIP = 'button, input, select, textarea, svg'

/** The words of a cell without its buttons, one space between the parts */
function wordsOf(cell: Element): string {
  const parts: string[] = []
  const walk = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
  for (let n = walk.nextNode(); n; n = walk.nextNode())
    if (!n.parentElement?.closest(SKIP)) parts.push(n.textContent ?? '')
  return parts.join(' ').replace(/\s+/g, ' ').trim()
}

const rowsIn = (table: HTMLTableElement | null): RowWords[] =>
  Array.from(table?.tBodies ?? []).map(b => ({
    key: b.dataset.row ?? '',
    cells: Array.from(b.rows[0]?.cells ?? []).map(wordsOf),
  }))

const bar: CSSProperties = { flexWrap: 'wrap', gap: 8, alignItems: 'center', padding: '8px 14px' }
const MARK = { ascending: '▲', descending: '▼', none: '' }
const headStyle = {
  ...{ background: 'none', border: 'none', padding: 0, color: 'inherit', font: 'inherit', letterSpacing: 'inherit' },
  cursor: 'pointer',
}
function Head({ h, sort, set }: { h: string; sort: Sort | null; set: (s: Sort | null) => void }) {
  if (!h) return <Th />
  const way = sort?.col !== h ? 'none' : sort.down ? 'descending' : 'ascending'
  return (
    <Th sort={way}>
      <button type="button" style={headStyle} onClick={() => set(nextSort(sort, h))}>
        <span>{h}</span> {MARK[way]}
      </button>
    </Th>
  )
}

function Pages({ page, of, go }: { page: number; of: number; go: (page: number) => void }) {
  if (of <= PAGE) return null
  const last = Math.ceil(of / PAGE) - 1
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'flex-end', padding: '8px 14px' }}>
      <Btn small variant="ghost" disabled={page === 0} onClick={() => go(page - 1)}>
        PREVIOUS
      </Btn>
      <span translate="no" style={{ color: C.muted, fontSize: 12 }}>
        {page * PAGE + 1}–{Math.min((page + 1) * PAGE, of)} / {of}
      </span>
      <Btn small variant="ghost" disabled={page === last} onClick={() => go(page + 1)}>
        NEXT
      </Btn>
    </div>
  )
}

/** Which records are shown, in which order; null while nothing was asked for */
function useShown(rows: { key: string }[], heads: string[], children: ReactNode) {
  const table = useRef<HTMLTableElement>(null)
  const [find, setFind] = useState('')
  const [sort, setSort] = useState<Sort | null>(null)
  const [found, setFound] = useState<string[] | null>(null)
  const [page, setPage] = useState(0)
  // new rows are drawn first: their words are only known then
  useLayoutEffect(() => {
    const next = find.trim() || sort ? listed(rowsIn(table.current), heads, find, sort) : null
    setFound(was => (was?.join('\n') === next?.join('\n') ? was : next))
  }, [find, sort, heads, children])
  const have = new Set(rows.map(r => r.key))
  const keys = found ? found.filter(k => have.has(k)) : rows.map(r => r.key)
  const at = Math.min(page, Math.max(0, Math.ceil(keys.length / PAGE) - 1))
  const use = (v: { find: string; sort: Sort | null }) => {
    setFind(v.find)
    setSort(v.sort)
    setPage(0)
  }
  return { table, find, sort, keys, page: at, setPage, use }
}

type ListProps = { heads: string[]; list: string; ownFile?: boolean; children: ReactNode }
export function ListTable({ heads, list, ownFile, children }: ListProps) {
  const rows = Children.toArray(children)
    .filter(isValidElement)
    .map(row => ({ key: String(row.key), row }))
  const m = useShown(rows, heads, children)
  // a search that is on stays in sight, also when a filter of the page leaves few records
  const many = rows.length > FEW || !!m.find || !!m.sort
  const seen = new Set(m.keys.slice(m.page * PAGE, (m.page + 1) * PAGE))
  const place = new Map(m.keys.map((k, i) => [k, i]))
  const inOrder = [...rows].sort((a, b) => (place.get(a.key) ?? rows.length) - (place.get(b.key) ?? rows.length))
  const now = { find: m.find, sort: m.sort }

  const download = () => {
    const words = new Map(rowsIn(m.table.current).map(r => [r.key, r]))
    return downloadCsv(
      list,
      fileRows(
        m.keys.flatMap(k => words.get(k) ?? []),
        heads,
      ),
    )
  }
  return (
    <>
      <div style={{ ...bar, display: many || !ownFile ? 'flex' : 'none' }}>
        {many && (
          <>
            <Input
              value={m.find}
              onChange={e => m.use({ ...now, find: e.target.value })}
              placeholder="Search this list…"
              aria-label="Search this list"
              style={{ width: 220 }}
            />
            <span translate="no" role="status" style={{ color: C.muted, fontSize: 12 }}>
              {m.keys.length} / {rows.length}
            </span>
            <ListViews list={list} now={now} use={m.use} />
          </>
        )}
        {(many || !ownFile) && (
          <Btn small variant="ghost" onClick={() => void download()} disabled={!m.keys.length}>
            DOWNLOAD LIST
          </Btn>
        )}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table ref={m.table} style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {heads.map((h, i) =>
                many ? (
                  <Head key={h || i} h={h} sort={m.sort} set={sort => m.use({ ...now, sort })} />
                ) : (
                  <Th key={h || i}>{h}</Th>
                ),
              )}
            </tr>
          </thead>
          {inOrder.map(({ key, row }) => (
            <tbody key={key} data-row={key} style={seen.has(key) ? undefined : { display: 'none' }}>
              {row}
            </tbody>
          ))}
        </table>
      </div>
      <Pages page={m.page} of={m.keys.length} go={m.setPage} />
    </>
  )
}
