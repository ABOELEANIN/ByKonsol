// The form for bills of material: one row for each component, and the bills that go to public.fn_recipes_import.
import type { Misfit, SheetCol, SheetRecord, SheetRow } from '@/shared/lib/sheetForm'
import { num, totalLoss } from './recipeRules'

const LOSS = 'loss.'
const LOSS_NAME: Record<string, string> = {
  EVAPORATE: 'Evaporate',
  NON_SALEABLE: 'Non-saleable',
  REUSABLE: 'Reusable',
  SALEABLE: 'Saleable',
}

export const recipeCols = (lossClasses: string[]): SheetCol[] => [
  {
    ...{ key: 'item_code', label: 'Made Goods Code', required: true, width: 22 },
    note: 'The goods this bill of material makes. Repeat it on the row of every component.',
  },
  { key: 'base_qty', label: 'Makes Quantity', type: 'number', note: 'Empty means 1' },
  { key: 'alternative', label: 'Alternative', type: 'number', width: 12, note: 'Empty means 1' },
  { key: 'effective_from', label: 'From', type: 'date', note: 'Empty means today' },
  { key: 'effective_to', label: 'To', type: 'date' },
  { key: 'note', label: 'Note', width: 30 },
  { key: 'component_code', label: 'Component Code', required: true, width: 22 },
  { key: 'qty', label: 'Quantity', type: 'number', required: true },
  {
    ...{ key: 'qty_basis', label: 'Quantity Is', note: 'Empty means VARIABLE: it grows with the quantity made' },
    choices: [{ code: 'VARIABLE' }, { code: 'FIXED' }],
  },
  ...lossClasses.map((c): SheetCol => ({
    key: LOSS + c,
    label: `${LOSS_NAME[c] ?? c} Loss %`,
    type: 'number',
    width: 20,
  })),
  { key: 'alt_group', label: 'Substitute Group', note: 'Components of one group take the place of each other' },
  { key: 'alt_priority', label: 'Substitute Priority', type: 'number' },
]

const HEAD = ['base_qty', 'effective_from', 'effective_to', 'note']

function lineOf(v: Record<string, string>) {
  const losses = Object.entries(v)
    .filter(([k, pct]) => k.startsWith(LOSS) && num(pct) !== 0)
    .map(([k, loss_pct]) => ({ loss_class: k.slice(LOSS.length), loss_pct }))
  return {
    ...{ component_code: (v.component_code || '').toUpperCase(), qty: v.qty, qty_basis: v.qty_basis || 'VARIABLE' },
    ...{ losses, alt_group: v.alt_group || '', alt_priority: v.alt_priority || '' },
  }
}
const wrongLine = (v: Record<string, string>, line: ReturnType<typeof lineOf>): Misfit[] => [
  ...(line.component_code ? [] : [{ label: 'Component Code', value: '' }]),
  ...(num(v.qty) > 0 ? [] : [{ label: 'Quantity', value: v.qty || '' }]),
  ...(totalLoss(line) < 100 ? [] : [{ label: 'Loss %', value: String(totalLoss(line)) }]),
]

/** The rows of one made good (and alternative) are one bill of material; one wrong row keeps the whole bill out. */
export function recipeRecords(rows: SheetRow[]): SheetRecord[] {
  const bills = new Map<string, SheetRecord & { data: { lines: ReturnType<typeof lineOf>[] } }>()
  for (const { row, values: v, wrong } of rows) {
    const code = (v.item_code || '').toUpperCase()
    const alternative = v.alternative || '1'
    const key = code ? `${code}|${alternative}` : `row ${row}`
    const bill = bills.get(key) ?? {
      ...{ row, code, wrong: code ? [] : [{ label: 'Made Goods Code', value: '' }] },
      data: { item_code: code, alternative, base_qty: '1', lines: [] },
    }
    bills.set(key, bill)
    // what belongs to the whole bill may stand on any of its rows
    HEAD.forEach(k => v[k] && Object.assign(bill.data, { [k]: v[k] }))
    const line = lineOf(v)
    bill.wrong.push(...wrong, ...wrongLine(v, line))
    bill.data.lines.push(line)
  }
  return [...bills.values()]
}
