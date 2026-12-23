import { describe, expect, it } from 'vitest'
import {
  columnName,
  toDraft,
  toSave,
  withColumn,
  withKey,
  withMoved,
  withNewColumn,
  withoutColumn,
} from '@/features/master-data/lib/tableDesign'
import type { Tbl } from '@/features/master-data/components/masterTablesShared'

const table: Tbl = {
  id: 'x',
  code: 'VSL',
  title: 'Vessels',
  grp: 'Transport',
  kind: 'Lookup',
  descr: null,
  cols: [
    { n: 'CODE', t: 'text', req: true },
    { n: 'NAME', t: 'text' },
    { n: 'FLAG', t: 'text', ref: 'CNT' },
    { n: 'SIZE', t: 'list', list: ['Small', 'Large'] },
  ],
  key_cols: ['FLAG', 'CODE'],
  scope: 'portal',
  tenant_id: 'org',
  position: 3,
  source: 'custom',
  access: { lm: 'R', int: 'R', ext: 'N' },
}

describe('the table designer', () => {
  it('stores an unchanged table as it was, with the key in the same order', () => {
    const { rec } = toSave(toDraft(table))
    expect(rec).toEqual({
      code: 'VSL',
      title: 'Vessels',
      grp: 'Transport',
      kind: 'Lookup',
      descr: null,
      cols: table.cols,
      key_cols: ['FLAG', 'CODE'],
      access: table.access,
      tenant_id: null, // one shared list belongs to nobody
      position: 3,
    })
    expect(toSave(toDraft({ ...table, access: { ...table.access, lm: 'O' } })).rec?.tenant_id).toBe('org')
  })

  it('keeps the key on its column while another name is typed over it', () => {
    let d = withNewColumn(toDraft(table))
    const id = d.cols[4].id
    for (const typed of ['COD', 'CODE', 'CODE_2']) d = withColumn(d, id, { n: typed })
    expect(toSave(d).rec?.key_cols).toEqual(['FLAG', 'CODE'])
    d = withColumn(d, d.cols[0].id, { n: 'IMO' })
    expect(toSave(d).rec?.key_cols).toEqual(['FLAG', 'IMO'])
  })

  it('keeps the choices as they are typed and stores them as a list', () => {
    const d = toDraft(table)
    expect(d.cols[3].choices).toBe('Small, Large')
    const typed = withColumn(d, 3, { choices: 'Small, , Huge,' })
    expect(typed.cols[3].choices).toBe('Small, , Huge,')
    expect(toSave(typed).rec?.cols[3]).toEqual({ n: 'SIZE', t: 'list', list: ['Small', 'Huge'] })
    expect(toSave(withColumn(d, 3, { t: 'text' })).rec?.cols[3]).toEqual({ n: 'SIZE', t: 'text' })
  })

  it('moves, ticks and removes columns', () => {
    const d = toDraft(table)
    const names = (x: typeof d) => x.cols.map(c => c.n).join()
    expect(names(withMoved(d, 1, -1))).toBe('NAME,CODE,FLAG,SIZE')
    expect(names(withMoved(d, 1, 1))).toBe('CODE,FLAG,NAME,SIZE')
    expect(withMoved(d, 0, -1)).toBe(d)
    expect(withMoved(d, 3, 1)).toBe(d)
    expect(withMoved(d, 99, 1)).toBe(d)
    expect(toSave(withKey(d, 1, true)).rec?.key_cols).toEqual(['FLAG', 'CODE', 'NAME'])
    expect(toSave(withKey(d, 2, false)).rec?.key_cols).toEqual(['CODE'])
    expect(toSave(withoutColumn(d, 2)).rec?.key_cols).toEqual(['CODE'])
    expect(withNewColumn({ ...d, cols: [] }).cols[0].id).toBe(0)
    expect(columnName('ship  name')).toBe('SHIP_NAME')
  })

  it('says what is missing', () => {
    const d = toDraft(table)
    expect(toSave({ ...d, code: 'V' }).problem).toMatch(/^Code/)
    expect(toSave({ ...d, title: ' ' }).problem).toBe('Title is required')
    expect(toSave({ ...d, cols: [] }).problem).toBe('Add at least one column')
    expect(toSave(withColumn(d, 1, { n: 'code' })).problem).toBe('Column names must be unique')
    expect(toSave({ ...d, keys: [] }).problem).toBe('Tick at least one key column')
  })
})
