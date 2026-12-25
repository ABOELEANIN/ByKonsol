import { todayIso } from '@/shared/lib/format'
import { Badge, Btn, C, Empty, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, num, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useRequests'
import { guessOf, orderForm, requestForm, STATUS, stepsOf, type Request, type Step } from '../lib/requests'

const TONE = { good: C.green, open: C.orange, bad: C.red, gone: C.faint }
const amount = (n: number | null) => (n === null ? '—' : n.toLocaleString('en-US', { maximumFractionDigits: 2 }))

function StepButton({ m, r, step }: { m: Loaded; r: Request; step: Step }) {
  const take = (label: string) => (
    <Btn small disabled={m.busy} onClick={() => void m.step(r.id, step)}>
      {label}
    </Btn>
  )
  const why = (label: string) => <ReasonButton busy={m.busy} label={label} run={note => m.step(r.id, step, note)} />
  switch (step) {
    case 'SUBMIT':
      return take('SEND FOR APPROVAL')
    case 'BACK':
      return take('TAKE BACK')
    case 'APPROVE':
      return take('APPROVE')
    case 'REFUSE':
      return why('REFUSE')
    case 'WITHDRAW':
      return why('WITHDRAW')
    case 'CLOSE':
      return why('CLOSE')
    case 'EDIT':
      return (
        <Btn small variant="ghost" onClick={() => m.request.open(requestForm(r))}>
          EDIT
        </Btn>
      )
    case 'ORDER':
      return (
        <Btn small disabled={m.busy} onClick={() => void m.openOrder(orderForm(r, todayIso()))}>
          MAKE ORDER
        </Btn>
      )
  }
}

function Row({ m, r }: { m: Loaded; r: Request }) {
  const status = STATUS[r.status]
  return (
    <tr>
      <Td style={{ ...nowrap, color: C.text }}>
        <Value>{r.request_no}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{r.created_at.slice(0, 10)}</Value>
        </div>
      </Td>
      <Td>
        <Value>{r.purpose}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{r.by}</Value>
        </div>
      </Td>
      <Td style={nowrap}>
        <Value>{r.needed_on ?? '—'}</Value>
      </Td>
      <Td>
        {r.lines.map(l => (
          <div key={l.id}>
            <Value>{`${l.item_code}: ${l.ordered} / ${l.qty} ${l.uom}`}</Value>
          </div>
        ))}
      </Td>
      <Td style={num}>
        <Value>{[amount(guessOf(r)), r.currency].filter(Boolean).join(' ')}</Value>
      </Td>
      <Td>
        <Badge color={TONE[status.tone]}>{status.label}</Badge>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{[r.decided, r.reason].filter(Boolean).join(' · ')}</Value>
        </div>
      </Td>
      <Td>
        {r.orders.map(o => (
          <div key={o.id} style={{ opacity: o.status === 'cancelled' ? 0.6 : 1 }}>
            <Value>{o.order_no}</Value> {o.status === 'cancelled' && <Word>Cancelled</Word>}
          </div>
        ))}
      </Td>
      <Td>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {stepsOf(r, m.home).map(s => (
            <StepButton key={s} m={m} r={r} step={s} />
          ))}
        </div>
      </Td>
    </tr>
  )
}

export function RequestList({ m }: { m: Loaded }) {
  return (
    <Card title="PURCHASE REQUESTS">
      {!m.home.by_hand && (
        <div style={{ padding: '10px 16px' }}>
          <Hint>
            This organization reads purchase orders from a source only, so no order is made here. The Logistics Manager
            can change this in Settings.
          </Hint>
        </div>
      )}
      {m.home.requests.length === 0 ? (
        <Empty>No purchase requests yet.</Empty>
      ) : (
        <Table
          list="purchase-requests"
          heads={['REQUEST', 'PURPOSE', 'NEEDED ON', 'ORDERED / ASKED', 'EXPECTED COST', 'STATUS', 'ORDERS', '']}
        >
          {m.home.requests.map(r => (
            <Row key={r.id} m={m} r={r} />
          ))}
        </Table>
      )}
    </Card>
  )
}
