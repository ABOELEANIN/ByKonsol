import { describe, expect, it } from 'vitest'
import { plansOf } from '@/features/master-data/lib/workbookPlan'

describe('the tables of a Master Data workbook', () => {
  it('reads titles, groups, keys and order from the index sheet', () => {
    const plans = plansOf({
      REL: [['A'], ['x']],
      Notes: [['A'], ['x']],
      TRX: [['NO'], ['1']],
      POR: [
        ['CNT_CODE', 'CODE', 'DEPTH', 'OPEN'],
        ['EG', 'ALY', 12, 'Y'],
        ['EG', 'PSD', 16, 'N'],
        ['', '', '', ''],
      ],
      IDX: [
        ['Master data of an invented company'],
        ['CODE', 'TABLE', 'GROUP', 'TYPE', 'KEY'],
        ['POR', 'Ports', 'Places', 'Master', 'CNT_CODE + CODE'],
        ['CNT', 'Countries', 'Places', 'Master', 'CODE'],
        ['TRX', 'Movements', '', 'Transaction', 'MISSING'],
      ],
    })
    expect(plans.map(p => [p.code, p.title, p.grp, p.key, p.pick])).toEqual([
      ['POR', 'Ports', 'Places', ['CNT_CODE', 'CODE'], true],
      ['TRX', 'Movements', 'Custom', ['NO'], false], // the key it names is no column: the first column is the key
    ])
    expect(plans[0].cols).toEqual([
      { n: 'CNT_CODE', t: 'text', ref: 'CNT' },
      { n: 'CODE', t: 'text' },
      { n: 'DEPTH', t: 'number' },
      { n: 'OPEN', t: 'yesno' },
    ])
    expect(plans[0].rows.map(r => r.k)).toEqual(['EG|ALY', 'EG|PSD'])
  })

  it('keeps every value under its own column when a column in between has no name', () => {
    const [plan] = plansOf({
      TAG: [
        ['CODE', '', 'NAME'],
        ['A', 'a remark', 'Red'],
        ['', 'only a remark', 'Blue'],
        ['B', '', 0],
      ],
    })
    expect(plan.rows).toEqual([
      { k: 'A', d: { CODE: 'A', NAME: 'Red' } },
      { k: 'B', d: { CODE: 'B', NAME: 0 } },
    ])
    expect(plan.cols.map(c => c.n)).toEqual(['CODE', 'NAME'])
  })

  it('has nothing for sheets without column names', () => {
    expect(plansOf({ TAG: [], COL: [['', '']], IDX: [] })).toEqual([])
  })
})
