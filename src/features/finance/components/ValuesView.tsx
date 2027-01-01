import Link from '@/shared/lib/nav'
import { VALUE_METHODS } from '@/features/customs/names'
import { Badge, C, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Table, Typed, Value as Plain, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useFinance'
import { type File, isDeduction, type Line, money, PARTS, type Value, valueForm } from '../lib/finance'
import { Goods, Money, Small } from './parts'

const Built = ({ v }: { v: Value }) =>
  v.parts.map(p => (
    <div key={p.kind} style={{ fontSize: 12 }}>
      <Word>{PARTS[p.kind]}</Word>{' '}
      <Plain>{`${isDeduction(p.kind) ? '-' : ''}${money(p.amount)}${p.paper ? ` · ${p.paper}` : ''}`}</Plain>
    </div>
  ))

const Method = ({ v }: { v: Value }) => (
  <>
    <Word>{VALUE_METHODS[v.method]}</Word>
    {v.method_why && (
      <div style={{ fontSize: 12 }}>
        <Typed>{v.method_why}</Typed>
      </div>
    )}
  </>
)

function Agrees({ v, l }: { v: Value; l: Line }) {
  const same = Math.abs(v.total - l.value) < 0.01
  return <Badge color={same ? C.green : C.red}>{same ? 'Agrees' : 'Differs'}</Badge>
}

const Buttons = ({ l, v, m }: { l: Line; v: Value | undefined; m: Loaded }) => (
  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
    <Small press={() => m.value.open(valueForm(l, v))}>{v ? 'EDIT' : 'BUILD THE VALUE'}</Small>
    {v && <ReasonButton busy={m.busy} label="REMOVE" run={note => m.removeValue(v.id, l.id, note)} />}
  </div>
)

const ValueRow = ({ l, v, m, closed }: { l: Line; v: Value | undefined; m: Loaded; closed: boolean }) => (
  <tr>
    <Td style={{ color: C.text }}>
      <Plain>{l.line}</Plain> · <Goods item={l.item} name={l.name} />
    </Td>
    <Td>{v && <Method v={v} />}</Td>
    <Td>{v && <Built v={v} />}</Td>
    <Money n={v?.total} bold />
    <Money n={l.value} />
    <Td>{v && <Agrees v={v} l={l} />}</Td>
    <Td>{m.home.may && !closed && <Buttons l={l} v={v} m={m} />}</Td>
  </tr>
)

/** How the customs value of every line is built */
export function Values({ f, m }: { f: File; m: Loaded }) {
  return (
    <Card title={`HOW THE CUSTOMS VALUE IS BUILT · ${f.value_currency}`}>
      {f.whole_value && (
        <div style={{ padding: '10px 14px', fontSize: 13 }}>
          <Word>This declaration has one valuation for all its lines.</Word>{' '}
          {f.shipment_id && (
            <Link href={`/shipments/${f.shipment_id}`} style={{ color: C.blue }}>
              <Plain>{f.shipment}</Plain>
            </Link>
          )}
        </div>
      )}
      <Table heads={['LINE', 'METHOD', 'PARTS', 'CUSTOMS VALUE', 'DECLARED', 'RESULT', '']}>
        {f.lines.map(l => (
          <ValueRow key={l.id} l={l} v={f.values.find(v => v.line === l.id)} m={m} closed={!!f.whole_value} />
        ))}
      </Table>
    </Card>
  )
}
