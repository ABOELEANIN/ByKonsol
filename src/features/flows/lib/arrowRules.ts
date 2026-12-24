// When an arrow of a workflow is followed (public.workflow_edges.config), as chosen in its window.
import type { EdgeConfig, Rule } from '../components/flowShared'

export type Follow = 'ALWAYS' | 'RULE' | 'ELSE' | 'FALLBACK' | 'CATEGORY'

const PLAIN: Record<'ALWAYS' | 'ELSE' | 'FALLBACK', EdgeConfig> = {
  ALWAYS: {},
  ELSE: { is_else: true },
  FALLBACK: { fallback: true },
}

/** What is saved on an arrow; nothing while its rule or its category is not filled in, as such an arrow would always be followed. */
export function arrowToSave(mode: Follow, category: string, match: string, typed: Rule[]): EdgeConfig | null {
  if (mode === 'CATEGORY') return category ? { category } : null
  if (mode !== 'RULE') return PLAIN[mode]
  const rules = typed.filter(r => r.step_id && r.field_key)
  return rules.length ? { match, rules } : null
}

/** How an arrow is followed now; a new one of an AI choice waits for its category. */
export function followOf(config: EdgeConfig | null | undefined, isRouter: boolean): Follow {
  const saved = config ?? {}
  if (saved.fallback) return 'FALLBACK'
  if (saved.category) return 'CATEGORY'
  if (saved.is_else) return 'ELSE'
  if (saved.rules?.length) return 'RULE'
  return isRouter ? 'CATEGORY' : 'ALWAYS'
}
