import type { Values } from '@/features/customs/fields'
import { refundRules, saveRefundRule } from '../data/claims'
import { useOwnList } from '@/features/customs/list'

export type RefundRulesHome = {
  can_edit: boolean
  rules: {
    id: number
    country_code: string
    refund_pct: number
    return_months: number
    effective_from: string
    effective_to: string | null
    basis: string
    confirmed: boolean
  }[]
  sources: { id: string; name: string; confirmed: boolean }[]
}

/** The rules for goods that were refused and sent back. They have nothing to do with drawback. */
export function useRefundRules(flash: (msg: string, ok?: boolean) => void) {
  const { db, change, ...list } = useOwnList<RefundRulesHome, Values>(refundRules, flash, () => undefined)
  return { ...list, save: (p: Values) => list.form.save(() => change(() => saveRefundRule(db, p), 'Saved')) }
}
