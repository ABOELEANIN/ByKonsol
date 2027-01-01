import { useCallback } from 'react'
import type { Values } from '@/features/customs/fields'
import { useOwnList } from '@/features/customs/list'
import { useWindow } from '@/shared/ui/useWindow'
import { savePlan, saveStep, transitHome } from '../data/transit'
import type { Home } from '../lib/transit'

/** The page TRANSIT: what is read, and every change that can be made */
export function useTransit(flash: (msg: string, ok?: boolean) => void) {
  const nothing = useCallback(() => {}, [])
  const { db, change, form: plan, ...list } = useOwnList<Home, Values>(transitHome, flash, nothing)
  const step = useWindow<Values>()
  return {
    ...{ ...list, plan, step },
    savePlan: (v: Values) => plan.save(() => change(() => savePlan(db, v), 'Saved')),
    saveStep: (v: Values) => step.save(() => change(() => saveStep(db, v), 'Saved')),
    undoStep: (undo: number, reason: string) => change(() => saveStep(db, { undo, reason }), 'Taken back'),
  }
}
export type TransitWork = ReturnType<typeof useTransit>
