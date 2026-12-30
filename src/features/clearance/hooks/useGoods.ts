import { useCallback, useEffect, useState } from 'react'
import type { Values } from '@/features/customs/fields'
import type { Db } from '@/infra/supabase/types'
import { recordOf, rowsOf } from '@/shared/lib/answers'
import { errMsg } from '@/shared/ui/kit'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/files'
import type { CustomsFile } from '../lib/files'
import { sentMove, type Goods, type Lot } from '../lib/goods'

type Work = {
  db: Db
  file: CustomsFile | null
  /** Read the goods only while their tab is open */
  shown: boolean
  flash: (msg: string, ok?: boolean) => void
  run: (call: () => PromiseLike<{ error: unknown }>) => Promise<boolean>
}

/** The goods of the open customs file, and everything that is still under customs control */
export function useGoods({ db, file, shown, flash, run }: Work) {
  const [goods, setGoods] = useState<{ of: string; is: Goods } | null>(null)
  const [stock, setStock] = useState<Lot[] | null>(null)
  const lot = useWindow<Values>()
  const move = useWindow<{ lot: Lot; v: Values }>()
  const id = file?.file.id

  useEffect(() => {
    if (!file || !shown) return
    let left = false
    void data.goodsOf(db, file.file.id).then(({ data: got, error }) => {
      const is = recordOf<Goods>(got)
      if (left) return
      if (error || !is) flash(errMsg(error), false)
      else setGoods({ of: file.file.id, is })
    })
    return () => {
      left = true
    }
  }, [db, file, shown, flash])
  const showStock = useCallback(async () => {
    const { data: got, error } = await data.openGoods(db)
    if (error) return flash(errMsg(error), false)
    setStock(rowsOf<Lot>(got))
  }, [db, flash])

  return {
    ...{ stock, showStock, lot, move },
    // the goods of a file that was open before are never shown
    goods: goods && goods.of === id ? goods.is : null,
    saveLot: (v: Values) => lot.save(() => run(() => data.saveLot(db, { ...v, file: id }))),
    removeLot: (of: Lot) => run(() => data.saveLot(db, { file: id, id: of.id, remove: true })),
    saveMove: (v: Values) => move.save(() => run(() => data.saveMove(db, { ...sentMove(v), file: id }))),
    takeBack: (of: number, note: string) => run(() => data.saveMove(db, { kind: 'TAKEN_BACK', move: of, note })),
  }
}
