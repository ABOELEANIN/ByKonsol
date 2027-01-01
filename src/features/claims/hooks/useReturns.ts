import { returnsHome, saveDeparture, saveReturn, undoReturn } from '../data/claims'
import { returnToSave, type ReturnForm, type ReturnsHome } from '../lib/returns'
import { useOwnList } from '@/features/customs/list'

/** The tab EXPORTED AGAIN */
export function useReturns(flash: (msg: string, ok?: boolean) => void, after: () => void) {
  const { db, change, ...list } = useOwnList<ReturnsHome, ReturnForm>(returnsHome, flash, after)
  return {
    ...list,
    save: (f: ReturnForm, h: ReturnsHome) =>
      list.form.save(() => change(() => saveReturn(db, returnToSave(f, h)), 'Saved')),
    prove: (id: number, day: string, ref: string) => change(() => saveDeparture(db, id, day, ref), 'Saved'),
    undo: (id: number, note: string) => change(() => undoReturn(db, id, note), 'Taken back'),
  }
}
export type Returns = ReturnType<typeof useReturns>
