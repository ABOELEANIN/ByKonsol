import type { ComponentProps } from 'react'
import { Badge, C } from '@/shared/ui/kit'
import { RecordWindow } from '@/shared/ui/register'
import { tone } from '../lib/qiz'

const COLORS = { good: C.green, bad: C.red, open: C.amber }

export const State = ({ state, label }: { state: string; label: string }) => (
  <Badge color={COLORS[tone(state)]}>{label}</Badge>
)
/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="QUALIFIED ZONES" {...p} />
)
