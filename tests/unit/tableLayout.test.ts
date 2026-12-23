import { describe, expect, it } from 'vitest'
import {
  droppedAt,
  effectiveOrder,
  hash,
  labelsOf,
  layoutCss,
  pageKey,
  stepped,
  toggled,
  withUnsaved,
} from '@/shared/lib/tableLayout'

const cols = ['A', 'B', 'C']

describe('table layout', () => {
  it('names columns without sort arrows and counts, and tells double names apart', () => {
    expect(labelsOf(['NAME ▲', 'LINES (1,204)', '', 'NAME', '  CODE 🔑 '])).toEqual([
      ...['NAME', 'LINES', 'COLUMN 3', 'NAME (2)', 'CODE'],
    ])
  })
  it('one key for every record of a page', () => {
    const id = '0f8fad5b-d9cb-469f-a165-70867728950e'
    expect(pageKey(`/shipments/${id}/lines/42`)).toBe('/shipments/:id/lines/:n')
    expect(hash('a')).not.toBe(hash('b'))
  })
  it('keeps the saved order, new columns come last, old ones are left out', () => {
    expect(effectiveOrder(cols, { order: ['C', 'GONE', 'A'] })).toEqual(['C', 'A', 'B'])
  })
  it('drops a column before or after another', () => {
    expect(droppedAt(cols, {}, 'A', 'C', 'l')).toEqual(['B', 'A', 'C'])
    expect(droppedAt(cols, {}, 'A', 'C', 'r')).toEqual(['B', 'C', 'A'])
  })
  it('moves a column one place, not past the ends', () => {
    expect(stepped(cols, {}, 'B', -1)).toEqual(['B', 'A', 'C'])
    expect(stepped(cols, {}, 'B', 1)).toEqual(['A', 'C', 'B'])
    expect([stepped(cols, {}, 'A', -1), stepped(cols, {}, 'C', 1), stepped(cols, {}, 'X', 1)]).toEqual([
      null,
      null,
      null,
    ])
  })
  it('the last column cannot be hidden', () => {
    expect(toggled(cols, { hidden: ['A'] }, 'B')).toEqual(['A', 'B'])
    expect(toggled(cols, { hidden: ['A', 'B'] }, 'C')).toEqual(['A', 'B'])
    expect(toggled(cols, { hidden: ['A', 'B'] }, 'A')).toEqual(['B'])
  })
  it('writes rules for changed tables only, and takes nothing but numbers as a width', () => {
    const base = layoutCss([], {})
    const t = { h: 't1', labels: cols }
    expect(layoutCss([t], {})).toBe(base)
    expect(layoutCss([t], { t1: { hidden: ['B'] } }).slice(base.length)).toBe(
      'table[data-tk="t1"] > * > tr > :nth-child(2){display:none!important}\n',
    )
    const bad = { A: '9}</style>' as unknown as number, B: 200 }
    const css = layoutCss([t], { t1: { widths: bad, order: ['C'] } })
    expect(css).not.toContain('</style>')
    expect(css).toContain(':nth-child(1){width:140px;order:1}')
    expect(css).toContain(':nth-child(2){width:200px;order:2}')
    expect(css).toContain('width:480px!important')
  })
  it('puts unsaved changes over the account, and takes away what was reset', () => {
    expect(withUnsaved({ a: { hidden: ['A'] }, b: {} }, { a: { hidden: [] }, b: null, c: {} })).toEqual({
      a: { hidden: [] },
      c: {},
    })
  })
})
