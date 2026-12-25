import type { ComponentProps } from 'react'
import { labelIn, type Opt } from '@/features/industrial/parts'
import { Badge, C } from '@/shared/ui/kit'
import { RecordWindow } from '@/shared/ui/register'
import { CUSTOMS, INTERNAL, PAID, type Settlement } from '../lib/settlements'

/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="CUSTOMS SETTLEMENTS" {...p} />
)
const COLOR: Record<string, string> = {
  ...{ DRAFT: C.amber, REVIEWED: C.amber, APPROVED: C.green, WITHDRAWN: C.red },
  ...{ SUBMITTED: C.amber, ASSESSED: C.amber, ACCEPTED: C.green, DISPUTED: C.red, CLOSED: C.green },
  ...{ NOT_PAID: C.red, PARTLY_PAID: C.amber, PAID: C.green },
}
const State = ({ of, from }: { of: string; from: Opt[] }) => (
  <Badge color={COLOR[of] ?? C.faint}>{labelIn(from, of)}</Badge>
)
/** What the organization, customs and the bank did: three answers, never one */
export const States = ({ s }: { s: Settlement }) => (
  <span style={{ display: 'inline-flex', gap: 6, flexWrap: 'wrap' }}>
    <State of={s.internal} from={INTERNAL} />
    <State of={s.customs} from={CUSTOMS} />
    <State of={s.paid} from={PAID} />
    {s.finance_at && <Badge color={C.green}>Confirmed by Finance</Badge>}
  </span>
)
