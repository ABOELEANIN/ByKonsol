// @vitest-environment jsdom
// A list of records: search, order, pages, saved views and the file, with the words that stand in the rows.
import { act, createElement as h, useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeDb } from './support/fakeDb'
import { partOf } from './support/part'

const now = vi.hoisted(() => ({ db: {} as object, file: [] as unknown[] }))
vi.mock('@/infra/supabase/client', () => ({ createClient: () => now.db }))
vi.mock('@/shared/lib/download', () => ({ downloadCsv: (...a: unknown[]) => now.file.push(a) }))
import { fileRows, listed, nextSort, viewsIn, withView } from '@/shared/lib/listRows'
import { numberIn, plainAmount } from '@/shared/lib/sortValue'
import { Table } from '@/shared/ui/register'

const row = (key: string, ...cells: string[]) => ({ key, cells })

describe('the words of a list', () => {
  it('reads amounts and leaves codes as they are', () => {
    expect(['1,234.50', '-1,000', '1,23', '1.2.3', 'A,000', '12'].map(plainAmount)).toEqual([
      ...['1234.50', '-1000', '1,23', '1.2.3', 'A,000', '12'],
    ])
    expect(['1,234.50', '-5', '0.5', '007', '12345678901234567', '', 'EGP', '2026-12-25', '.'].map(numberIn)).toEqual([
      ...[1234.5, -5, 0.5, null, null, null, null, null, null],
    ])
  })

  it('finds rows by every word, and orders amounts as numbers with the empty ones last', () => {
    const rows = [
      row('a', 'Flour', '1,000'),
      row('b', 'Sugar brown', '90'),
      row('c', 'Sugar', '—'),
      row('d', 'Oil', ''),
    ]
    const heads = ['GOODS', 'AMOUNT']
    expect(listed(rows, heads, 'SUGAR bro', null)).toEqual(['b'])
    expect(listed(rows, heads, '', { col: 'AMOUNT', down: false })).toEqual(['b', 'a', 'c', 'd'])
    expect(listed(rows, heads, '', { col: 'AMOUNT', down: true })).toEqual(['a', 'b', 'c', 'd'])
    expect(listed(rows, heads, '', { col: 'GONE', down: true })).toEqual(['a', 'b', 'c', 'd'])
    expect(fileRows([row('a', 'Flour', '1,000', 'SHOW')], [...heads, ''])).toEqual([{ GOODS: 'Flour', AMOUNT: 1000 }])
  })

  it('goes from up to down and back, and keeps one view of a name', () => {
    const up = nextSort(null, 'A')
    expect([up, nextSort(up, 'A'), nextSort({ col: 'A', down: true }, 'A'), nextSort(up, 'B')]).toEqual([
      ...[{ col: 'A', down: false }, { col: 'A', down: true }, null, { col: 'B', down: false }],
    ])
    const v = { name: 'Late', find: 'x', sort: null }
    expect(withView([{ ...v, find: 'old' }], v)).toEqual([v])
    expect(viewsIn({ views: [v, null, { name: 1 }, { ...v, sort: { col: 'A' } }] })).toEqual([v, v])
    expect([viewsIn(null), viewsIn({ views: 'x' })]).toEqual([[], []])
  })
})

describe('the list on the screen', () => {
  let page: Awaited<ReturnType<typeof partOf>>
  const line = (n: number) =>
    h(
      'tr',
      { key: `k${n}` },
      h('td', null, `Goods ${n}`),
      h('td', null, `${n * 10}`),
      h('td', null, h('button', null, 'SHOW')),
    )
  const show = async (count: number) => {
    const List = () => {
      const [from, setFrom] = useState(0)
      return h(
        'div',
        null,
        h('button', { onClick: () => setFrom(200) }, 'OTHERS'),
        h(Table, {
          list: 'test',
          heads: ['GOODS', 'AMOUNT', ''],
          children: Array.from({ length: count }, (_, i) => line(from + i + 1)),
        }),
      )
    }
    page = await partOf(List, {})
  }
  const seen = () =>
    [...page.at.querySelectorAll('tbody')]
      .filter(b => b.style.display !== 'none')
      .map(b => b.querySelector('td')?.textContent)
  beforeEach(() => {
    now.file = []
    now.db = fakeDb({}, { id: 'u1' }).db
  })
  afterEach(() => page.leave())

  it('offers only the file when there are few rows', async () => {
    await show(2)
    expect(page.at.querySelector('input')).toBeNull()
    await page.press('DOWNLOAD LIST')
    expect(now.file).toEqual([
      [
        'test',
        [
          { GOODS: 'Goods 1', AMOUNT: 10 },
          { GOODS: 'Goods 2', AMOUNT: 20 },
        ],
      ],
    ])
  })

  it('searches, orders and takes the file of what was found', async () => {
    await show(12)
    await page.type('goods 1')
    expect(seen()).toEqual(['Goods 1', 'Goods 10', 'Goods 11', 'Goods 12'])
    await page.press('AMOUNT')
    await page.press('AMOUNT ▲')
    expect(seen()).toEqual(['Goods 12', 'Goods 11', 'Goods 10', 'Goods 1'])
    expect(page.at.querySelector('th[aria-sort=descending]')?.textContent).toContain('AMOUNT')
    await page.press('DOWNLOAD LIST')
    expect((now.file[0] as [string, object[]])[1]).toHaveLength(4)
    // other rows come: the search stands
    await page.press('OTHERS')
    expect(seen()).toEqual(['Goods 212', 'Goods 211', 'Goods 210', 'Goods 201'])
    expect(page.at.querySelector('[role=status]')?.textContent).toBe('4 / 12')
  })

  it('turns its pages', async () => {
    await show(120)
    expect([seen().length, seen()[0]]).toEqual([50, 'Goods 1'])
    await page.press('NEXT')
    await page.press('NEXT')
    expect([seen().length, seen()[0]]).toEqual([20, 'Goods 101'])
    await page.press('PREVIOUS')
    expect(seen()[0]).toBe('Goods 51')
  })

  it('keeps a view in the account, uses it and deletes it', async () => {
    const kept = { views: [{ name: 'Late', find: 'goods 12', sort: null }] }
    const fake = fakeDb({ ui_table_layouts: { pref: kept } }, { id: 'u1' })
    now.db = fake.db
    await show(12)
    await page.press('VIEWS')
    await page.press('Late')
    expect(seen()).toEqual(['Goods 12'])
    await page.type('Mine', 'input[aria-label="Name of the view"]')
    await page.press('SAVE VIEW')
    const saved = () => fake.calls.filter(c => c.verb === 'upsert').map(c => c.value)
    expect(saved()[0]).toMatchObject({
      ...{ user_id: 'u1', table_key: 'view:test' },
      pref: { views: [kept.views[0], { name: 'Mine', find: 'goods 12', sort: null }] },
    })
    await page.press('DELETE')
    expect(saved()[1]).toMatchObject({ pref: { views: [{ name: 'Mine' }] } })
  })

  it('says why views cannot be read', async () => {
    now.db = fakeDb({ ui_table_layouts: { error: { message: 'no answer' } } }, { id: 'u1' }).db
    await show(12)
    await page.press('VIEWS')
    await act(async () => {})
    expect(page.at.querySelector('[role=alert]')?.textContent).toBeTruthy()
  })
})
