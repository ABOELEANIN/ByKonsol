import { useCallback, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import { useOwnList } from '@/features/customs/list'
import { usePapers } from '@/features/customs/papers'
import { useWindow } from '@/shared/ui/useWindow'
import { bondedHome, countStep, placeGoods, saveWarehouse } from '../data/bonded'
import {
  sheetOf,
  sheetToSave,
  warehouseToSave,
  type Count,
  type CountLine,
  type Goods,
  type Home,
  type Sheet,
} from '../lib/bonded'

export type Tab = 'GOODS' | 'WAREHOUSES' | 'COUNTS'
const first = (): Tab => (new URLSearchParams(window.location.search).get('tab') === 'COUNTS' ? 'COUNTS' : 'GOODS')

/** The page CUSTOMS BONDED WAREHOUSES: what is read, and every change that can be made */
export function useBonded(flash: (msg: string, ok?: boolean) => void) {
  const nothing = useCallback(() => {}, [])
  const { db, change, form: warehouse, ...list } = useOwnList<Home, Values>(bondedHome, flash, nothing)
  const [tab, setTab] = useState<Tab>('GOODS')
  const [asked, setAsked] = useState(false)
  if (list.home && !asked) {
    setAsked(true)
    setTab(first())
  }
  const place = useWindow<{ of: Goods; v: Values }>()
  const count = useWindow<Values>()
  const sheet = useWindow<Sheet>()
  const decision = useWindow<{ of: CountLine; v: Values }>()
  const papers = usePapers({
    ...{ db, organization: list.home?.organization ?? '', busy: list.busy, flash },
    change: (run, done = 'Saved') => change(run, done),
  })
  const step = (p: Parameters<typeof countStep>[1], done = 'Saved') => change(() => countStep(db, p), done)
  return {
    ...{ ...list, tab, setTab, warehouse, place, count, sheet, decision, papers },
    saveWarehouse: (v: Values) => warehouse.save(() => change(() => saveWarehouse(db, warehouseToSave(v)), 'Saved')),
    savePlace: (v: Values) => place.save(() => change(() => placeGoods(db, v), 'Saved')),
    startCount: (v: Values) => count.save(() => step({ ...v, action: 'START' })),
    openSheet: (c: Count) => sheet.open(sheetOf(c)),
    saveSheet: (s: Sheet, action: 'SAVE' | 'CLOSE') => sheet.save(() => step(sheetToSave(s, action))),
    deleteCount: (c: Count) => step({ id: c.id, action: 'DELETE' }, 'Deleted'),
    decide: (v: Values) => decision.save(() => step({ ...v, action: 'DECIDE' })),
    undecide: (line: number, reason: string) => step({ line, reason, action: 'TAKE_BACK' }, 'Taken back'),
  }
}
export type Bonded = ReturnType<typeof useBonded>
