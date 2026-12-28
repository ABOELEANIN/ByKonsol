// @vitest-environment jsdom
// Every table of a page sorts by a click on its header: what is compared, which rows move together, and what stays as it is.
import { act, createElement as h, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { dateIn, inOrder } from '@/shared/lib/sortValue'
import { layoutCss, type Pref } from '@/shared/lib/tableLayout'
import { valueOf, wordsOf } from '@/shared/ui/table/cellWords'
import { useSorting } from '@/shared/ui/table/useSorting'

const sorted = (words: string[], down = false) => [...words].sort((a, b) => inOrder(a, b, down))

describe('the order of two cells', () => {
  it('reads dates as dates, with and without a time', () => {
    const day = Date.UTC(2026, 11, 28)
    expect(['2026-12-28', '28 Dec 2026', 'December 28, 2026', 'Dec 28, 2026, 2:05 pm'].map(dateIn)).toEqual([
      ...[day, day, day, day + (14 * 60 + 5) * 60_000],
    ])
    expect(['28 Foo 2026', '2026-12-28 later', '2026-13-01', 'MNL-0012', '45/99/2026'].map(dateIn)).toEqual([
      ...[null, null, null, null, null],
    ])
    expect(sorted(['1 Feb 2027', '28 Dec 2026', '3 Jan 2027'])).toEqual(['28 Dec 2026', '3 Jan 2027', '1 Feb 2027'])
  })
  it('compares amounts with their currency or unit, and numbers inside a code', () => {
    expect(sorted(['12,000.00 USD', '75.00 USD', '900.00 USD'])).toEqual([
      ...['75.00 USD', '900.00 USD', '12,000.00 USD'],
    ])
    expect(sorted(['100 %', '9 %', '20.5 %'], true)).toEqual(['100 %', '20.5 %', '9 %'])
    expect(sorted(['PO-10', 'PO-9', 'PO-100'])).toEqual(['PO-9', 'PO-10', 'PO-100'])
    expect(sorted(['DE100', 'AB200', '-'])).toEqual(['AB200', 'DE100', '-'])
    expect(sorted(['€20', 'USD -5', '€3'])).toEqual(['USD -5', '€3', '€20'])
  })
  it('puts empty cells last in both directions', () => {
    expect([sorted(['—', 'b', '', 'a']), sorted(['—', 'b', '', 'a'], true)].map(x => x.slice(0, 2))).toEqual([
      ['a', 'b'],
      ['b', 'a'],
    ])
  })
  it('takes what a person reads in the cell, else what its field holds, else its button', () => {
    const cell = (html: string) => {
      const td = document.createElement('td')
      td.innerHTML = html
      return td
    }
    expect(wordsOf(cell('<b>PO-1</b> <button>OPEN</button><small>late</small>'))).toBe('PO-1 late')
    expect(
      [
        '<input value="12">',
        '<select><option>A</option><option selected>B</option></select>',
        '<input type="checkbox" checked>',
        '<input type="checkbox">',
        '<button>EDIT</button>',
      ].map(html => valueOf(cell(html))),
    ).toEqual(['12', 'B', '1', '2', 'EDIT'])
    expect(valueOf(undefined)).toBe('')
  })
})

describe('the rows of a table', () => {
  const meta = { h: 't1', labels: ['NAME', 'QTY', 'COLUMN 3'] }
  let root: Root
  let phone = false
  const Kit = ({ pref }: { pref?: Pref }) => {
    useSorting([meta], pref ? { t1: pref } : {})
    return null
  }
  const line = (name: string, qty: string) =>
    h('tr', { key: name }, h('td', null, name), h('td', null, qty), h('td', null, h('button', null, 'EDIT')))
  const show = (rows: ReactElement[], pref?: Pref, head: ReactElement = h('th', null, 'NAME')) =>
    act(() =>
      root.render(
        h(
          'div',
          { className: 'byk-main' },
          h(
            'table',
            { 'data-tk': 't1' },
            h('thead', null, h('tr', null, head, h('th', null, 'QTY'), h('th'))),
            h('tbody', null, rows),
          ),
          h(Kit, { pref }),
        ),
      ),
    )
  const heads = () => Array.from(document.querySelectorAll('th')).map(th => th.getAttribute('aria-sort'))
  const orders = () => Array.from(document.querySelectorAll<HTMLElement>('tbody tr')).map(r => r.style.order)
  const rows = [
    line('b', '900'),
    h('tr', { key: 'open' }, h('td', { colSpan: 3 }, 'what is in b')),
    line('a', '12,000'),
    line('c', '75'),
  ]

  beforeEach(() => {
    phone = false
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    vi.stubGlobal('matchMedia', () => ({ matches: phone, addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    document.body.innerHTML = '<div id="page"></div>'
    root = createRoot(document.getElementById('page')!)
  })
  afterEach(() => {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  })

  it('offers every named column, and leaves the order of the page until one is chosen', () => {
    show(rows)
    expect([heads(), orders()]).toEqual([
      ['none', 'none', null],
      ['', '', '', ''],
    ])
  })
  it('sorts up and down by amount, and an opened row stays below its own', () => {
    show(rows, { sort: { col: 'QTY', down: false } })
    expect([heads(), orders()]).toEqual([
      ['none', 'ascending', null],
      ['1', '1', '2', '0'],
    ])
    show(rows, { sort: { col: 'QTY', down: true } })
    expect([heads()[1], orders()]).toEqual(['descending', ['1', '1', '0', '2']])
    show(rows)
    expect(orders()).toEqual(['', '', '', ''])
  })
  it('leaves a list that sorts itself alone, and a table of one row', () => {
    show(rows, { sort: { col: 'QTY', down: false } }, h('th', null, h('button', null, 'NAME')))
    expect([heads(), orders()]).toEqual([
      [null, null, null],
      ['', '', '', ''],
    ])
    show([line('b', '900')])
    expect(heads()).toEqual([null, null, null])
  })
  it('on a phone offers the names to sort by above more than five cards only', () => {
    phone = true
    show(rows)
    expect(heads()).toEqual([null, null, null])
    show(['a', 'b', 'c', 'd', 'e', 'f'].map(n => line(n, '1')))
    expect(heads()).toEqual(['none', 'none', null])
  })
  it('writes the letters of a table in the size that was chosen, within its limits', () => {
    const css = (size: number) => layoutCss([meta], { t1: { size } })
    expect(css(16)).toContain('font-size:16px')
    expect(css(400)).toContain('font-size:22px')
    expect(css('9}</style>' as unknown as number)).not.toContain('</style>')
  })
})
