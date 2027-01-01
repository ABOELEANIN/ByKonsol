import type { ComponentProps, ReactNode } from 'react'
import { Fields, type FieldSpec, type Values } from '@/features/customs/fields'
import { Part, qty } from '@/features/industrial/parts'
import { Badge, Btn, C, Td } from '@/shared/ui/kit'
import { grid, RecordWindow, Value, Word } from '@/shared/ui/register'

/** A window of this page */
export const FormWindow = (p: Omit<ComponentProps<typeof RecordWindow>, 'kicker'>) => (
  <RecordWindow kicker="INDUSTRIAL DEVELOPMENT AUTHORITY" {...p} />
)
const COLOR: Record<string, string> = {
  ...{ ACTIVE: C.green, APPROVED: C.green, ANSWERED: C.green, USED: C.green },
  ...{ DRAFT: C.amber, SENT: C.amber, ACKNOWLEDGED: C.amber, RESERVED: C.amber, SHIPPED: C.amber, DECLARED: C.amber },
  ...{ SUSPENDED: C.red, REFUSED: C.red },
}
export const Status = ({ of, text = of }: { of: string; text?: string }) => (
  <Badge color={COLOR[of] ?? C.faint}>{text}</Badge>
)
export const Amount = ({ n, uom }: { n?: number | null; uom: string }) => (
  <Td style={{ textAlign: 'end', whiteSpace: 'nowrap' }}>
    <Value>{n === null || n === undefined ? '—' : `${qty(n)} ${uom}`}</Value>
  </Td>
)
/** What a record says, each fact with its name above it; empty ones are left out */
export const Facts = ({ facts }: { facts: [name: string, value: string | null][] }) => (
  <div style={{ ...grid, marginTop: 10 }}>
    {facts
      .filter(([, value]) => value)
      .map(([name, value]) => (
        <div key={name}>
          <div style={{ color: C.faint, fontSize: 11 }}>
            <Word>{name}</Word>
          </div>
          <div style={{ color: C.text, fontSize: 13 }}>
            <Value>{value}</Value>
          </div>
        </div>
      ))}
  </div>
)
/** Rows of a form, each with the same fields; a row can be taken out */
export function Rows({
  title,
  add,
  rows,
  specs,
  fresh,
  set,
  below,
}: {
  title: string
  add: string
  rows: Values[]
  specs: FieldSpec[]
  fresh: () => Values
  set: (rows: Values[]) => void
  below?: (row: Values) => ReactNode
}) {
  return (
    <Part title={title}>
      {rows.map((r, i) => (
        <div key={i} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 12, marginBottom: 10 }}>
          <Fields specs={specs} values={r} set={part => set(rows.map((x, n) => (n === i ? { ...x, ...part } : x)))} />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
            <span style={{ color: C.sec, fontSize: 13 }}>{below?.(r)}</span>
            <Btn
              small
              variant="ghost"
              color={C.red}
              title="Remove this line"
              onClick={() => set(rows.filter((_, n) => n !== i))}
            >
              ✕
            </Btn>
          </div>
        </div>
      ))}
      <Btn small variant="ghost" onClick={() => set([...rows, fresh()])}>
        {add}
      </Btn>
    </Part>
  )
}
