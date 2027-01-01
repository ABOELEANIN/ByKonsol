import { drawbackRights, saveDrawbackRight } from '../data/claims'
import type { RightsHome } from '../lib/drawback'
import { useOwnList } from '@/features/customs/list'

/** The tab DRAWBACK ENTITLEMENTS */
export function useDrawback(flash: (msg: string, ok?: boolean) => void, after: () => void) {
  const { db, change, ...list } = useOwnList<RightsHome, never>(drawbackRights, flash, after)
  const step = (line_id: string, action: 'OPEN' | 'CLOSE', note = '') =>
    change(() => saveDrawbackRight(db, { line_id, action, note }), 'Saved')
  return { ...list, step }
}
export type DrawbackList = ReturnType<typeof useDrawback>
