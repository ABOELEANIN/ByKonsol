import { exportMoney, saveReceipt } from '../data/claims'
import type { ForecastHome, ReceiptForm } from '../lib/forecast'
import { useOwnList } from '@/features/customs/list'

const nothing = () => {}

/** The tab EXPORT MONEY & EXPECTED SUPPORT */
export function useForecast(flash: (msg: string, ok?: boolean) => void) {
  const { db, change, ...list } = useOwnList<ForecastHome, ReceiptForm>(exportMoney, flash, nothing)
  return {
    ...list,
    save: (f: ReceiptForm) => list.form.save(() => change(() => saveReceipt(db, f), 'Saved')),
    takeBack: (id: number, note: string) => change(() => saveReceipt(db, { reverses_id: id, note }), 'Reversed'),
  }
}
export type Forecasts = ReturnType<typeof useForecast>
