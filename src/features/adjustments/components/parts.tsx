import type { ComponentProps } from 'react'
import { labelIn } from '@/features/industrial/parts'
import { Badge, C } from '@/shared/ui/kit'
import { RecordWindow } from '@/shared/ui/register'
import { STATUSES, type Status } from '../lib/adjustments'

/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="LANDED COST ADJUSTMENTS" {...p} />
)
const GREEN: Status[] = ['TREATED', 'POSTED', 'RECONCILED', 'CLOSED']
const RED: Status[] = ['DISPUTED', 'WITHDRAWN']
export const State = ({ of }: { of: Status }) => (
  <Badge color={GREEN.includes(of) ? C.green : RED.includes(of) ? C.red : C.amber}>{labelIn(STATUSES, of)}</Badge>
)
