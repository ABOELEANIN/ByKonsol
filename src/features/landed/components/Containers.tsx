import { Badge, Btn, C, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Card, grid, Hint, num, RecordWindow, Table, Value, Word } from '@/shared/ui/register'
import type { Landed } from '../hooks/useLanded'
import { DaysCost } from './DaysCost'
import { boxForm, money, qty, type Box, type Boxes, type BoxForm, type Home } from '../lib/landed'

function Row({ m, on, b, currency }: { m: Landed; on: boolean; b: Box; currency: string | null }) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Value>
          {b.container_no} {b.size_type || ''}
        </Value>
      </Td>
      <Td>
        <Value>{b.arrived_on || '—'}</Value>
      </Td>
      <Td>{b.running ? <Badge color={C.orange}>Not returned yet</Badge> : <Value>{b.ended_on || '—'}</Value>}</Td>
      <Td style={num}>
        <Value>{qty(b.days)}</Value>
      </Td>
      <Td style={num}>
        <Value>{qty(b.free_days)}</Value>
      </Td>
      <Td style={num}>
        <Value>{qty(b.port_charged)}</Value>
      </Td>
      <Td style={num}>
        <Value>
          {qty(b.charged_days === null || b.port_charged === null ? null : b.charged_days - b.port_charged)}
        </Value>
      </Td>
      <Td style={{ ...num, color: C.text }}>
        {b.amount === null ? (
          <Badge color={C.orange}>A part is missing</Badge>
        ) : (
          <Value>
            {money(b.amount)} {b.currency}
          </Value>
        )}
      </Td>
      <Td>
        <Btn small variant="ghost" disabled={!on} onClick={() => m.box.open(boxForm(b, currency))}>
          EDIT
        </Btn>
      </Td>
    </tr>
  )
}

function List({ m, on, at }: { m: Landed; on: boolean; at: Boxes }) {
  if (!at.units.length) return <Empty>No containers yet.</Empty>
  const heads = [
    'CONTAINER',
    'ARRIVED ON',
    'RETURNED ON',
    'DAYS',
    'FREE DAYS',
    'DEMURRAGE DAYS',
    'DETENTION DAYS',
    'AMOUNT',
    '',
  ]
  return (
    <>
      <Table heads={heads}>
        {at.units.map(b => (
          <Row key={b.unit_id} m={m} on={on} b={b} currency={at.currency} />
        ))}
      </Table>
      <div style={{ padding: '10px 16px', textAlign: 'end', color: C.text, fontWeight: 700 }}>
        <Word>Total</Word> <Value>{at.totals.map(t => `${money(t.amount)} ${t.currency}`).join(' + ') || '—'}</Value>
        {at.unknown > 0 && (
          <div style={{ color: C.orange, fontSize: 12, fontWeight: 400 }}>
            <Word>Containers without a full answer, not in the total:</Word> <Value>{at.unknown}</Value>
          </div>
        )}
      </div>
    </>
  )
}

/** Demurrage and detention: every container has its own arrival and its own return */
export function Containers({ m, home }: { m: Landed; home: Home }) {
  const { key, record, why, choose, again } = m.boxes
  return (
    <Card
      title="CONTAINER DAYS"
      right={
        <Btn small disabled={!home.on || !record} onClick={() => m.box.open(boxForm({}, record?.currency ?? null))}>
          + CONTAINER
        </Btn>
      }
    >
      <div style={{ padding: '10px 16px', maxWidth: 420 }}>
        <Field label="SHIPMENT">
          <Select
            value={key}
            placeholder="Choose a shipment"
            onChange={choose}
            options={home.shipments.map(s => ({ value: s.id, label: s.reference }))}
          />
        </Field>
      </div>
      <div style={{ padding: '0 16px 10px' }}>
        <Hint>
          The day after the arrival is day 1. A container that is not returned yet counts until today. The return of one
          container never ends the days of another.
        </Hint>
      </div>
      {record && <NoAnswer why={why} again={again} />}
      {record ? <List m={m} on={home.on} at={record} /> : key && <Waiting why={why} again={again} />}
      {!!record?.units.length && home.types.length > 0 && home.consignments.length > 0 && (
        <DaysCost key={record.shipment} m={m} home={home} at={record} />
      )}
    </Card>
  )
}

export function ContainerWindow({ m }: { m: Landed }) {
  const { row: f, change, close } = m.box
  if (!f) return null
  const set = (part: Partial<BoxForm>) => change(x => ({ ...x, ...part }))
  const day = (key: 'arrived_on' | 'left_on' | 'returned_on') => (
    <Input type="date" value={f[key]} onChange={e => set({ [key]: e.target.value })} />
  )
  return (
    <RecordWindow
      kicker="CONTAINER DAYS"
      title={f.id ? 'EDIT CONTAINER' : 'NEW CONTAINER'}
      busy={m.busy}
      close={close}
      save={() => m.saveBox(f)}
    >
      <div style={grid}>
        <Field label="CONTAINER NUMBER" required>
          <Input value={f.container_no} maxLength={20} onChange={e => set({ container_no: e.target.value })} />
        </Field>
        <Field label="SIZE">
          <Input
            value={f.size_type}
            maxLength={11}
            placeholder="CNDYGP-40HC"
            onChange={e => set({ size_type: e.target.value })}
          />
        </Field>
        <Field label="ARRIVED ON">{day('arrived_on')}</Field>
        <Field label="LEFT THE PORT ON">{day('left_on')}</Field>
        <Field label="RETURNED ON">{day('returned_on')}</Field>
        <Field label="FREE DAYS">
          <Input type="number" min={0} value={f.free_days} onChange={e => set({ free_days: e.target.value })} />
        </Field>
        <Field label="PRICE PER DAY">
          <Input type="number" min={0} step="any" value={f.per_day} onChange={e => set({ per_day: e.target.value })} />
        </Field>
        <Field label="CURRENCY">
          <Input
            value={f.currency}
            maxLength={3}
            placeholder="EGP"
            onChange={e => set({ currency: e.target.value.toUpperCase() })}
          />
        </Field>
      </div>
      <Hint>
        What you leave empty comes from the shipment: its arrival, and the free days and prices of the shipment or its
        contract.
      </Hint>
    </RecordWindow>
  )
}
