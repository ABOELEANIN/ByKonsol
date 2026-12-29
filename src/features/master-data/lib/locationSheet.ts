// The form for locations & sites: the columns of the list, and the records that go to public.fn_locations_import.
import { LOOKUP_NOTE, type SheetCol, type SheetRecord, type SheetRow } from '@/shared/lib/sheetForm'
import type { Col } from '../components/masterTablesShared'

const NEEDED = ['LOC_CODE', 'LOC_NAME']

export const locationCols = (cols: Col[]): SheetCol[] =>
  cols
    .filter(c => c.t !== 'image')
    .map(c => ({
      ...{ key: c.n, label: c.label || c.n, required: NEEDED.includes(c.n), width: c.n.length > 14 ? 26 : 20 },
      ...(c.t !== 'list' && c.t !== 'image' && { type: c.t }),
      ...(c.t === 'list' && c.list?.length && { choices: c.list.map(code => ({ code })) }),
      ...(c.n === 'CNT_CODE' && { note: 'Two letters, for example EG, CN, TR' }),
      ...(c.look && { note: LOOKUP_NOTE }),
    }))

export const locationRecords = (rows: SheetRow[], cols: SheetCol[]): SheetRecord[] =>
  rows.map(({ row, values, wrong }) => {
    const code = (values.LOC_CODE || '').toUpperCase()
    const data = Object.entries(values).map(([k, v]) => [
      k,
      cols.some(c => c.key === k && c.type === 'number') ? Number(v) : k === 'CNT_CODE' ? v.toUpperCase() : v,
    ])
    return {
      ...{ row, code, wrong: [...wrong, ...(code ? [] : [{ label: 'LOC_CODE', value: '' }])] },
      data: { ...Object.fromEntries(data), LOC_CODE: code },
    }
  })
