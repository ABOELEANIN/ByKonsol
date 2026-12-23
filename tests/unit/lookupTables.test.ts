import { describe, expect, it, vi } from 'vitest'
import { findRows } from '@/features/work/data/lookupRows'
import { cfgFor, startCfg } from '@/features/work/lib/lookupCfg'
import { LSP_ROLES, PARTIES, partyName } from '@/features/flows/lib/stepParties'

const db = () => ({ rpc: vi.fn() })

describe('source table of a lookup field', () => {
  it('starts with the key and the name of a Master Data list', () => {
    const t = {
      code: 'CUS',
      title: '',
      grp: '',
      cols: [{ n: 'CUS_CODE' }, { n: 'PHONE' }, { n: 'CUS_NAME' }],
      key_cols: ['CUS_CODE'],
    }
    expect(startCfg(t)).toEqual({ table: 'CUS', value: 'CUS_CODE', show: ['CUS_NAME'], filter: null, fill: [] })
    expect(cfgFor([t], 'CUS').value).toBe('CUS_CODE')
    expect(cfgFor([t], '')).toEqual({ table: '', value: '', show: [], filter: null, fill: [] })
  })

  it('starts with the columns another table proposes', () => {
    const t = {
      code: 'public.purchase_orders',
      title: '',
      grp: '',
      cols: [{ n: 'id' }, { n: 'order_no' }],
      key_cols: ['order_no'],
      show_cols: [],
    }
    expect(startCfg(t)).toMatchObject({ value: 'order_no', show: [] })
  })

  it('reads a list by its code and another table by its columns', () => {
    const cfg = { table: 'CUS', value: 'CUS_CODE', show: ['CUS_NAME'], filter: { col: 'CNT_CODE', field: 'country' } }
    const a = db()
    findRows(a as never, cfg, { q: 'nile', filterVal: 'EG' })
    expect(a.rpc).toHaveBeenCalledWith('mdx_lookup', {
      ...{ p_code: 'CUS', p_key: null, p_q: 'nile', p_filter_col: 'CNT_CODE', p_filter_val: 'EG', p_limit: 30 },
    })
    const b = db()
    findRows(b as never, { table: 'public.shipments', value: 'reference', show: ['status'] }, { key: 'S-1' })
    expect(b.rpc).toHaveBeenCalledWith('fn_app_table_rows', {
      ...{ p_code: 'public.shipments', p_key: 'S-1', p_q: null, p_filter_col: null, p_filter_val: null, p_limit: 1 },
      ...{ p_value: 'reference', p_show: ['status'] },
    })
  })
})

describe('parties of a step', () => {
  it('are shown by name', () => {
    expect(partyName('LOG')).toBe('Logistics')
    expect(partyName('NEW')).toBe('NEW')
    expect(Object.keys(PARTIES)).toHaveLength(11)
    expect(Object.keys(LSP_ROLES)).toEqual(['FORWARDER', 'TRUCKER', 'BROKER'])
  })
})
