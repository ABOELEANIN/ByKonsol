import Link from 'next/link'
import { Badge, Btn, C, Empty, Field, Input, Td } from '@/shared/ui/kit'
import { Card, Hint, nowrap, num, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import type { Loaded } from '../hooks/useApprovals'
import { KIND, lateness, WHY, type Waiting } from '../lib/approvals'

const money = (n: number | null) =>
  n === null ? '—' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const COLOR = { late: C.red, remind: C.orange, new: undefined }

function Decide({ m, w }: { m: Loaded; w: Waiting }) {
  if (w.why) return <Hint>{WHY[w.why]}</Hint>
  // one of the service providers has to be chosen, which only the page of the shipment can
  if (w.kind === 'LOAD')
    return (
      <Link href={w.page} style={{ color: C.blue, fontWeight: 700 }}>
        OPEN
      </Link>
    )
  const open = (approve: boolean) => m.decision.open({ kind: w.kind, item: w.item, label: w.label, approve, note: '' })
  return (
    <div style={{ display: 'flex', gap: 6 }}>
      <Btn small disabled={m.busy} onClick={() => open(true)}>
        APPROVE
      </Btn>
      {w.can_refuse && (
        <Btn small variant="ghost" color={C.red} disabled={m.busy} onClick={() => open(false)}>
          REFUSE
        </Btn>
      )}
    </div>
  )
}

function Row({ m, w }: { m: Loaded; w: Waiting }) {
  const color = COLOR[lateness(w, m.home.setting)]
  return (
    <tr>
      <Td>
        <Word>{KIND[w.kind]}</Word>
      </Td>
      <Td style={{ color: C.text }}>
        {m.home.manager || (m.home.decides && !m.home.stands_in.length) ? (
          <Link href={w.page} style={{ color: C.blue }}>
            <Value>{w.label}</Value>
          </Link>
        ) : (
          <Value>{w.label}</Value>
        )}
      </Td>
      <Td style={num}>
        <Value>{w.amount === null ? '—' : [money(w.amount), w.currency].filter(Boolean).join(' ')}</Value>
      </Td>
      <Td>
        <Value>{w.by ?? '—'}</Value>
      </Td>
      <Td style={nowrap}>
        <Value>{w.since.slice(0, 10)}</Value>
      </Td>
      <Td style={{ ...num, color }}>
        {color ? (
          <Badge color={color}>
            <Value>{w.days}</Value>
          </Badge>
        ) : (
          <Value>{w.days}</Value>
        )}
      </Td>
      <Td>
        <Decide m={m} w={w} />
      </Td>
    </tr>
  )
}

export function WaitingList({ m }: { m: Loaded }) {
  const { home } = m
  return (
    <Card title="WAITS FOR A SECOND PERSON">
      <div style={{ padding: '10px 16px' }}>
        <Hint>
          Drafts are in the list too. What is not complete yet is refused with the reason, and can be completed on its
          own page.
        </Hint>
      </div>
      {home.waiting.length === 0 ? (
        <Empty>
          {home.manager || home.decides || home.stands_in.length
            ? 'Nothing waits for an approval.'
            : 'You see approvals here when a manager lets you approve during an absence, or gives you a work role.'}
        </Empty>
      ) : (
        <Table list="approvals" heads={['KIND', 'WHAT', 'AMOUNT', 'PREPARED BY', 'SINCE', 'DAYS', '']}>
          {home.waiting.map(w => (
            <Row key={w.kind + w.item} m={m} w={w} />
          ))}
        </Table>
      )}
    </Card>
  )
}

export function DecisionWindow({ m }: { m: Loaded }) {
  const { row: d, change, close } = m.decision
  if (!d) return null
  const order = d.kind === 'ORDER'
  return (
    <RecordWindow
      kicker="APPROVALS"
      title={d.approve ? 'APPROVE' : 'REFUSE'}
      busy={m.busy}
      close={close}
      save={() => m.decide(d)}
    >
      <div style={{ color: C.text, fontSize: 13, marginBottom: 10 }}>
        <Word>{KIND[d.kind]}</Word> · <Value>{d.label}</Value>
      </div>
      {order && (
        <Hint>
          Open the order in the ERP. Compare the number, the external organization, the goods, the quantities and the
          prices.
        </Hint>
      )}
      <Field label={order ? 'WHAT YOU COMPARED' : 'REASON'} required={order || !d.approve}>
        <Input value={d.note} maxLength={2000} onChange={e => change(x => ({ ...x, note: e.target.value }))} />
      </Field>
    </RecordWindow>
  )
}
