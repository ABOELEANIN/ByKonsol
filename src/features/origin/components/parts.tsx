import { Badge, C } from '@/shared/ui/kit'
import { Word } from '@/shared/ui/register'
import type { Outcome, ProofState, RuleResult } from '../lib/origin'

const COLOR: Partial<Record<Outcome | ProofState, string>> = {
  ...{ QUALIFIED: C.green, CONDITIONAL: C.orange, PENDING_EVIDENCE: C.orange, UNDER_REVIEW: C.blue },
  ...{ NOT_QUALIFIED: C.red, EXPIRED: C.red, SUSPENDED: C.red, REVOKED: C.red },
}
export const State = ({ code, name }: { code: Outcome | ProofState; name: string }) => (
  <Badge color={COLOR[code] || C.faint}>{name}</Badge>
)

export const GROUPS: Record<string, string> = { NON_ORIGINATING: 'Foreign materials', VALUE_ADDED: 'Added value' }

const NOTES = [
  ['requirement', 'Work required:'],
  ['excludes', 'Not in the tolerance:'],
  ['condition', 'Condition:'],
] as const
/** What a rule asks for beside its share. The app cannot see it in the goods, so a person checks it. */
export const Notes = ({ r }: { r: Pick<RuleResult, 'requirement' | 'excludes' | 'condition'> }) =>
  NOTES.map(([k, name]) =>
    r[k] ? (
      <div key={k} style={{ color: C.faint, fontSize: 12 }}>
        <Word>{name}</Word> <Word>{r[k]}</Word>
      </div>
    ) : null,
  )
