'use client'
// The goods and services of one order by name, one under the other: the first ones, and how many more there are.
import { shownText } from '@/infra/i18n/shown'
import type { Line } from '../lib/ordersShared'
import { td } from './orderStyles'

const FIRST = 3

type Named = Pick<Line, 'line_no' | 'item_code'> & Partial<Pick<Line, 'description_en' | 'description_ar'>>
const nameOf = (l: Named) => shownText(l.description_en || l.description_ar || l.item_code, l.description_ar)

export function GoodsCell({ lines }: { lines: Named[] }) {
  const more = lines.length - FIRST
  return (
    <td style={{ ...td, minWidth: 180 }}>
      {lines.slice(0, FIRST).map((l, i) => (
        <div key={i}>{nameOf(l)}</div>
      ))}
      {more > 0 && <div>{`…and ${more} more`}</div>}
    </td>
  )
}
