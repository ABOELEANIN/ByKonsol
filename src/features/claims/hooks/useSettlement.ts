import { usePapers } from '@/features/customs/papers'
import type { Values } from '@/features/customs/fields'
import { useWindow } from '@/shared/ui/useWindow'
import { applicationStep, saveApplication, saveSubcontract, settlementHome } from '../data/claims'
import { moveToSave, releaseToSave, type Application, type Draft, type SettlementHome } from '../lib/settlement'
import { useOwnList } from '@/features/customs/list'

/** The tab TEMPORARY ADMISSION: applications to customs, and goods with a subcontractor */
export function useSettlement(flash: (msg: string, ok?: boolean) => void, after: () => void) {
  const { db, change, form: draft, ...list } = useOwnList<SettlementHome, Draft>(settlementHome, flash, after)
  const step = useWindow<{ a: Application; v: Values }>()
  const move = useWindow<Values>()
  const papers = usePapers({
    ...{ db, organization: list.home?.organization ?? '', busy: list.busy, flash },
    change: (run, done = 'Saved') => change(run, done),
  })
  const act = (id: string, action: string, reason = '') =>
    change(() => applicationStep(db, { id, action, reason }), 'Saved')
  return {
    ...{ ...list, draft, step, move, papers, act },
    saveDraft: (d: Draft) => draft.save(() => change(() => saveApplication(db, d), 'Saved')),
    saveStep: ({ a, v }: { a: Application; v: Values }) =>
      step.save(() => change(() => applicationStep(db, v.action === 'APPROVE' ? releaseToSave(a, v) : v), 'Saved')),
    saveMove: (v: Values) => move.save(() => change(() => saveSubcontract(db, moveToSave(v)), 'Saved')),
    undoMove: (id: number, reason: string) =>
      change(() => saveSubcontract(db, { kind: 'UNDO', id, reason }), 'Taken back'),
  }
}
export type Settlement = ReturnType<typeof useSettlement>
