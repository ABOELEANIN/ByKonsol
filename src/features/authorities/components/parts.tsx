import type { ComponentProps } from 'react'
import { Badge, Btn, Td } from '@/shared/ui/kit'
import { num, RecordWindow, Typed, Value } from '@/shared/ui/register'
import { lookOf } from '../lib/authorities'

export const StatusBadge = (s: { status: string; name: string | null; color: string | null; own?: string | null }) => {
  const { label, color } = lookOf(s)
  return <Badge color={color}>{s.own ?? label}</Badge>
}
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
export const Quantity = ({ n, uom }: { n: number; uom: string | null }) => (
  <Td style={num}>
    <Value>{[n.toLocaleString('en-US'), uom].filter(Boolean).join(' ')}</Value>
  </Td>
)
export const Small = ({ press, off, children }: { press: () => void; off?: boolean; children: string }) => (
  <Btn small variant="ghost" onClick={press} disabled={off}>
    {children}
  </Btn>
)
/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="GOEIC AND NTRA" {...p} />
)
