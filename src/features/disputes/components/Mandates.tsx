import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Typed, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useRegister'
import { type Mandate, mandateForm, mandateState, withoutMandate } from '../lib/disputes'

const STATES = {
  VALID: { color: C.green, label: 'Valid' },
  LATER: { color: C.blue, label: 'Starts later' },
  OVER: { color: C.red, label: 'Expired' },
}
function Row({ x, m }: { x: Mandate; m: Loaded }) {
  const { color, label } = STATES[mandateState(x, m.home.today)]
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>{x.name}</Value>
      </Td>
      <Td>
        <Value>{x.no}</Value>
        {x.note && (
          <div style={{ fontSize: 12, color: C.muted }}>
            <Typed>{x.note}</Typed>
          </div>
        )}
      </Td>
      <Td style={nowrap}>
        <Value>{x.from}</Value>
      </Td>
      <Td style={nowrap}>{x.until ? <Value>{x.until}</Value> : <Word>Until it is taken back</Word>}</Td>
      <Td>
        <Badge color={color}>{label}</Badge>
      </Td>
      <Td>
        {m.home.may && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <Btn small variant="ghost" disabled={m.busy} onClick={() => m.mandate.open(mandateForm(x))}>
              EDIT
            </Btn>
            <ReasonButton busy={m.busy} label="REMOVE" run={note => m.removeMandate(x.id, note)} />
          </div>
        )}
      </Td>
    </tr>
  )
}

/** The mandates of the customs brokers with their last day, and who works without one */
export function Mandates({ m }: { m: Loaded }) {
  const { home } = m
  const open = withoutMandate(home)
  const add = home.may && home.brokers.length > 0 && (
    <Btn small onClick={() => m.mandate.open(mandateForm(undefined, open[0]?.id))}>
      + NEW MANDATE
    </Btn>
  )
  return (
    <Card title="MANDATES OF CUSTOMS BROKERS" right={add}>
      <div style={{ padding: '10px 14px' }}>
        <Hint>
          The mandate lets a customs broker file for your organization. The app reminds you before its last day.
        </Hint>
        {open.length > 0 && (
          <div style={{ color: C.amber, fontSize: 13, marginTop: 6 }}>
            <Word>Work now without a mandate that counts today</Word>: <Value>{open.map(b => b.name).join(', ')}</Value>
          </div>
        )}
      </div>
      {home.brokers.length === 0 && home.mandates.length === 0 ? (
        <Empty>No customs broker yet. Choose one on a shipment, or give an external organization that category.</Empty>
      ) : home.mandates.length === 0 ? (
        <Empty>Nothing was entered yet.</Empty>
      ) : (
        <Table
          list="broker-mandates"
          heads={['CUSTOMS BROKER', 'NUMBER OF THE MANDATE', 'FIRST DAY', 'LAST DAY', 'STATUS', '']}
        >
          {home.mandates.map(x => (
            <Row key={x.id} x={x} m={m} />
          ))}
        </Table>
      )}
    </Card>
  )
}
