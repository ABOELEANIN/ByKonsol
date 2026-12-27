import type { Db } from '@/infra/supabase/types'
import { useWindow } from '@/shared/ui/useWindow'
import * as data from '../data/claims'
import type { TrademarkForm, TrademarkRatesForm } from '../lib/trademarks'

type Change = (run: () => PromiseLike<{ error: unknown }>) => Promise<boolean>

/** The windows for a trademark of the organization and for what a trademark adds */
export function useTrademarks(db: Db, change: Change) {
  const trademark = useWindow<TrademarkForm>()
  const trademarkRates = useWindow<TrademarkRatesForm>()
  return {
    ...{ trademark, trademarkRates },
    saveTrademark: (p: TrademarkForm) => trademark.save(() => change(() => data.saveTrademark(db, p))),
    saveTrademarkRates: (p: TrademarkRatesForm) =>
      trademarkRates.save(() => change(() => data.saveTrademarkRates(db, p))),
  }
}
