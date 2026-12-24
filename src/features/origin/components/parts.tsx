import { Badge, C } from '@/shared/ui/kit'
import type { Outcome, ProofState } from '../lib/origin'

const COLOR: Partial<Record<Outcome | ProofState, string>> = {
  ...{ QUALIFIED: C.green, CONDITIONAL: C.orange, PENDING_EVIDENCE: C.orange, UNDER_REVIEW: C.blue },
  ...{ NOT_QUALIFIED: C.red, EXPIRED: C.red, SUSPENDED: C.red, REVOKED: C.red },
}
export const State = ({ code, name }: { code: Outcome | ProofState; name: string }) => (
  <Badge color={COLOR[code] || C.faint}>{name}</Badge>
)
