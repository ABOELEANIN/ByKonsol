import type { ReactNode } from 'react'
import { nextSort, type Sort } from '@/shared/lib/listRows'
import { Th } from '../kit'

const MARK = { ascending: '▲', descending: '▼', none: '' }
const button = {
  ...{ background: 'none', border: 'none', padding: 0, color: 'inherit', font: 'inherit', letterSpacing: 'inherit' },
  cursor: 'pointer',
}

export type Sorting = { sort: Sort | null; set: (s: Sort | null) => void }

/** The header of a list that sorts itself: a click sorts up, then down, then as the page had it. */
export function SortTh({ col, sort, set, children }: Sorting & { col: string; children?: ReactNode }) {
  const way = sort?.col !== col ? 'none' : sort.down ? 'descending' : 'ascending'
  return (
    <Th sort={way}>
      <button type="button" style={button} onClick={() => set(nextSort(sort, col))}>
        <span>{children ?? col}</span>
        {MARK[way] && ` ${MARK[way]}`}
      </button>
    </Th>
  )
}
