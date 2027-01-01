import type { ComponentProps } from 'react'
import { Btn, C, Td } from '@/shared/ui/kit'
import { num, RecordWindow, Typed, Value } from '@/shared/ui/register'
import { money } from '../lib/finance'

export const Money = ({ n, bold }: { n: number | null | undefined; bold?: boolean }) => (
  <Td style={bold ? { ...num, color: C.text, fontWeight: 600 } : num}>
    <Value>{money(n)}</Value>
  </Td>
)
/** More than estimated is red, less is green */
export const Variance = ({ n }: { n: number | null }) => (
  <Td style={{ ...num, color: !n ? undefined : n > 0 ? C.red : C.green }}>
    <Value>{n !== null && n > 0 ? `+${money(n)}` : money(n)}</Value>
  </Td>
)
/** The code and the name of goods */
export const Goods = ({ item, name }: { item: string | null; name: string | null }) => (
  <>
    {item && <Value>{item}</Value>}
    {name && name !== item && (
      <>
        {item && ' · '}
        <Typed>{name}</Typed>
      </>
    )}
  </>
)
export const Small = ({ press, off, children }: { press: () => void; off?: boolean; children: string }) => (
  <Btn small variant="ghost" onClick={press} disabled={off}>
    {children}
  </Btn>
)
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="CUSTOMS FINANCE" {...p} />
)
