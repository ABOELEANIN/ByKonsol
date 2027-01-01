import type { ComponentProps } from 'react'
import { C } from '@/shared/ui/kit'
import { RecordWindow, Value } from '@/shared/ui/register'
import { isOver } from '../lib/bonded'

/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="CUSTOMS BONDED WAREHOUSES" {...p} />
)
/** A last day; red when it has passed */
export const LastDay = ({ day, today }: { day: string | null; today: string }) => (
  <span style={{ whiteSpace: 'nowrap', color: isOver(day, today) ? C.red : undefined }}>
    <Value>{day ?? '—'}</Value>
  </span>
)
