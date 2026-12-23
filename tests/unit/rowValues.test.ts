import { describe, expect, it } from 'vitest'
import type { EditRow, Tbl } from '@/features/master-data/components/masterTablesShared'
import { rowValues } from '@/features/master-data/lib/rowValues'

const list = {
  cols: [
    { n: 'CODE', t: 'text' },
    { n: 'RATE', t: 'number' },
    { n: 'NAME', t: 'text', req: true },
  ],
  key_cols: ['CODE'],
} as Tbl
const edit = (data: EditRow['data'], more: Partial<EditRow> = {}): EditRow => ({
  row: null,
  data,
  tenant: 'org',
  ...more,
})

describe('the values of a Master Data row', () => {
  it('spaces go, numbers become numbers, empty fields are left out', () => {
    expect(rowValues(list, edit({ CODE: ' A ', RATE: '0.05', NAME: 'x' }))).toEqual({
      data: { CODE: 'A', RATE: 0.05, NAME: 'x' },
      key: 'A',
    })
    expect(rowValues(list, edit({ CODE: 'A', RATE: '', NAME: 'x' }))).toEqual({
      data: { CODE: 'A', NAME: 'x' },
      key: 'A',
    })
  })
  it('says what is wrong', () => {
    expect(rowValues(list, edit({ CODE: 'A', RATE: 'two', NAME: 'x' }))).toEqual({ wrong: 'RATE must be a number' })
    expect(rowValues(list, edit({ CODE: 'A', NAME: ' ' }))).toEqual({ wrong: 'NAME is required' })
    expect(rowValues(list, edit({ NAME: 'x' }))).toEqual({ wrong: 'CODE is required' })
    expect(rowValues(list, edit({ CODE: 'A', NAME: 'x' }, { tenant: '' }))).toEqual({
      wrong: 'Choose the organization this row belongs to',
    })
  })
  it('keeps a value of an organization column that is not shown', () => {
    const row = { data: { X_BAY: '7', OLD: 'gone' } } as unknown as EditRow['row']
    expect(rowValues(list, edit({ CODE: 'A', NAME: 'x' }, { row }))).toEqual({
      data: { X_BAY: '7', CODE: 'A', NAME: 'x' },
      key: 'A',
    })
  })
})
