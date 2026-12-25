import type { ComponentProps } from 'react'
import { Badge, C, Td } from '@/shared/ui/kit'
import { num, RecordWindow, Value } from '@/shared/ui/register'
import { money } from '../lib/steps'

/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="CUSTOMS OBLIGATIONS" {...p} />
)
const COLOR: Record<string, string> = {
  ...{ DRAFT: C.amber, APPROVED: C.green, DONE: C.green },
  ...{ REFUSED: C.red, REVERSED: C.red },
}
export const Status = ({ of }: { of: string }) => <Badge color={COLOR[of] ?? C.faint}>{of}</Badge>
/** An amount of money; an unknown one is a dash, never 0 */
export const Money = ({ n, color }: { n: number | null; color?: string }) => (
  <Td style={{ ...num, color }}>
    <Value>{money(n)}</Value>
  </Td>
)
