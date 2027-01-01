import { rejectionsHome, saveRejection, saveSettlement } from '../data/claims'
import { caseToSave, type CaseForm, type RejectionsHome, type SettlementForm } from '../lib/rejections'
import { useWindow } from '@/shared/ui/useWindow'
import { useOwnList } from '@/features/customs/list'

/** The tab REFUSED GOODS */
export function useRejections(flash: (msg: string, ok?: boolean) => void, after: () => void) {
  const { db, change, ...list } = useOwnList<RejectionsHome, CaseForm>(rejectionsHome, flash, after)
  const money = useWindow<SettlementForm>()
  return {
    ...{ ...list, money },
    save: (f: CaseForm, h: RejectionsHome) =>
      list.form.save(() => change(() => saveRejection(db, caseToSave(f, h)), 'Saved')),
    saveMoney: (f: SettlementForm) => money.save(() => change(() => saveSettlement(db, f), 'Saved')),
    undoMoney: (id: number, note: string) =>
      change(() => saveSettlement(db, { reverses_id: String(id), note }), 'Taken back'),
  }
}
export type Rejections = ReturnType<typeof useRejections>
