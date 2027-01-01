import type { ReactNode } from 'react'
import { C, Td } from '@/shared/ui/kit'
import { nowrap, Value, Word } from '@/shared/ui/register'

export const moneyOf = (n: number | null, currency: string | null) =>
  n === null
    ? ''
    : `${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency ?? ''}`.trim()
/** A last day; red once it has passed */
export const Due = ({ day, today }: { day: string | null; today: string }) => (
  <Td style={{ ...nowrap, color: day && day < today ? C.red : undefined }}>
    <Value>{day}</Value>
  </Td>
)
/** A label with what was entered; nothing while it is empty */
export const Said = ({ label, children }: { label: string; children: ReactNode }) =>
  children ? (
    <div>
      <div style={{ fontSize: 11, color: C.muted, letterSpacing: 0.4 }}>
        <Word>{label}</Word>
      </div>
      <div style={{ whiteSpace: 'pre-wrap', color: C.text }}>{children}</div>
    </div>
  ) : null
