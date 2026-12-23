import type { ComponentProps } from 'react'
import { RecordWindow } from '@/shared/ui/register'

/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="FREE & ECONOMIC ZONES" {...p} />
)
