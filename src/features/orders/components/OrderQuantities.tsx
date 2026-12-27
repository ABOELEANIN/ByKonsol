'use client'
import { useState } from 'react'
import type { Db } from '@/infra/supabase/types'
import { Btn, C, Drawer, Empty, Field, Input, Select, Td } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { grid, Hint, num, RecordWindow, Table, Value } from '@/shared/ui/register'
import { useQuantities, type Quantities } from '../hooks/useQuantities'
import { confirmForm, madeForForm, shipForm, whyUnknown, type Progress, type ProgressLine } from '../lib/quantities'
import { MadeForList, MadeForWindow } from './MadeFor'
import { SalesQuantities } from './SalesQuantities'
import { qtyFmt } from '../lib/ordersShared'

const HEADS = [
  'LINE',
  'ORDERED',
  'CONFIRMED',
  'ON SHIPMENTS',
  'STILL TO SHIP',
  'ON THE WAY',
  'RECEIVED',
  'SHORT',
  'REFUSED',
  'BILLED',
  '',
]

function Amount({ n, bad }: { n: number | null; bad?: boolean }) {
  return (
    <Td style={{ ...num, color: bad && n ? C.orange : undefined }}>
      <Value>{n === null ? '—' : qtyFmt(Number(n))}</Value>
    </Td>
  )
}

function Confirmed({ m, l }: { m: Quantities; l: ProgressLine }) {
  const [asks, setAsks] = useState('')
  const [reason, setReason] = useState('')
  return l.confirmations.map(c => (
    <div key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '2px 0' }}>
      <span>Confirmed by the supplier</span>
      <Value>{`${qtyFmt(Number(c.qty))} · ${c.delivery_on} · ${c.reference}`}</Value>
      {c.withdrawn !== null ? (
        <span style={{ color: C.faint }}>
          <span>Withdrawn</span> <Value>{c.withdrawn}</Value>
        </span>
      ) : asks === c.id ? (
        <>
          <Input
            aria-label="Reason"
            placeholder="Reason"
            style={{ maxWidth: 200 }}
            value={reason}
            maxLength={1000}
            onChange={e => setReason(e.target.value)}
          />
          <Btn small disabled={m.busy || !reason.trim()} onClick={() => m.withdraw(c.id, reason)}>
            WITHDRAW
          </Btn>
        </>
      ) : (
        <Btn small variant="ghost" onClick={() => (setAsks(c.id), setReason(''))}>
          WITHDRAW
        </Btn>
      )}
    </div>
  ))
}

function LineRows({ m, l, open }: { m: Quantities; l: ProgressLine; open: boolean }) {
  const why = whyUnknown(l)
  const more = [l.confirmations, l.shipments, l.made_for].some(x => x.length) || !!why
  return (
    <>
      <tr>
        <Td style={{ color: C.text }}>
          <Value>{`${l.line_no} · ${l.item_code} · ${l.uom}`}</Value>
          <div style={{ color: C.faint, fontSize: 12 }}>
            <Value>{l.description}</Value>
          </div>
        </Td>
        <Amount n={l.ordered} />
        <Amount n={l.confirmed} />
        <Amount n={l.shipped} />
        <Amount n={l.to_ship} />
        <Amount n={l.on_the_way} />
        <Amount n={l.received} />
        <Amount n={l.short} bad />
        <Amount n={l.rejected} bad />
        <Amount n={l.billed} bad={!!l.billed_too_much} />
        <Td>
          <div style={{ display: 'flex', gap: 6 }}>
            <Btn small variant="ghost" disabled={!open} onClick={() => m.confirm.open(confirmForm(l))}>
              CONFIRM
            </Btn>
            <Btn small variant="ghost" disabled={!open} onClick={() => m.ship.open(shipForm(l))}>
              SHIPMENT
            </Btn>
            <Btn small variant="ghost" disabled={!open} onClick={() => m.madeFor.open(madeForForm(l))}>
              MADE FOR
            </Btn>
          </div>
        </Td>
      </tr>
      {more && (
        <tr>
          <td
            colSpan={HEADS.length}
            style={{ paddingBlock: '0 10px', paddingInline: '24px 12px', fontSize: 12, color: C.sec }}
          >
            {why && <Hint>{why}</Hint>}
            <MadeForList l={l} />
            <Confirmed m={m} l={l} />
            {l.shipments.map(s => (
              <div key={s.id}>
                <span>Shipment</span> <Value>{`${s.reference} · ${qtyFmt(Number(s.qty))}`}</Value>
              </div>
            ))}
          </td>
        </tr>
      )}
    </>
  )
}

function ConfirmWindow({ m }: { m: Quantities }) {
  const { row: f, change, close } = m.confirm
  if (!f) return null
  const box = (key: 'qty' | 'delivery_on' | 'reference' | 'note', type = 'text') => (
    <Input type={type} step="any" value={f[key]} onChange={e => change(x => ({ ...x, [key]: e.target.value }))} />
  )
  return (
    <RecordWindow
      kicker="QUANTITIES"
      title="CONFIRMATION OF THE SUPPLIER"
      busy={m.busy}
      close={close}
      save={() => m.saveConfirm(f)}
    >
      <Value>{f.name}</Value>
      <div style={grid}>
        <Field label="QUANTITY" required>
          {box('qty', 'number')}
        </Field>
        <Field label="DAY OF DELIVERY" required>
          {box('delivery_on', 'date')}
        </Field>
        <Field label="NUMBER OF THE PAPER" required>
          {box('reference')}
        </Field>
        <Field label="NOTE">{box('note')}</Field>
      </div>
    </RecordWindow>
  )
}

function ShipWindow({ m }: { m: Quantities }) {
  const { row: f, change, close } = m.ship
  if (!f) return null
  return (
    <RecordWindow
      kicker="QUANTITIES"
      title="GOODS ON A SHIPMENT"
      busy={m.busy}
      close={close}
      save={() => void m.saveShip(f)}
    >
      <Value>{f.name}</Value>
      <div style={grid}>
        <Field label="SHIPMENT" required>
          <Select
            value={f.shipment}
            placeholder="Choose a shipment"
            onChange={shipment => change(x => ({ ...x, shipment }))}
            options={(m.progress?.shipments || []).map(s => ({ value: s.id, label: s.reference }))}
          />
        </Field>
        <Field label="QUANTITY" required>
          <Input
            type="number"
            min={0}
            step="any"
            value={f.qty}
            onChange={e => change(x => ({ ...x, qty: e.target.value }))}
          />
        </Field>
      </div>
      <Hint>The quantity replaces the one this shipment had of the line. 0 takes the line off it.</Hint>
    </RecordWindow>
  )
}

const Bought = ({ m, progress }: { m: Quantities; progress: Progress }) => (
  <Table heads={HEADS}>
    {progress.lines.map(l => (
      <LineRows key={l.id} m={m} l={l} open={progress.open} />
    ))}
  </Table>
)

/** One order: a purchase order from the order to the bill, a sales order from the order to the delivery */
export function OrderQuantities({
  db,
  order,
  flash,
  close,
}: {
  db: Db
  order: string
  flash: (msg: string, ok?: boolean) => void
  close: () => void
}) {
  const m = useQuantities(db, order, flash)
  return (
    <>
      <Drawer
        open
        onClose={close}
        kicker="QUANTITIES"
        title={m.progress?.order_no || '…'}

        footer={
          <Btn variant="ghost" onClick={close}>
            CLOSE
          </Btn>
        }
      >
        <NoAnswer why={m.why} again={m.load} />
        {!m.progress && !m.why && <Empty>LOADING…</Empty>}
        {m.progress?.kind === 'SO' ? (
          <SalesQuantities lines={m.progress.lines} />
        ) : (
          m.progress && <Bought m={m} progress={m.progress} />
        )}
      </Drawer>
      <ConfirmWindow m={m} />
      <ShipWindow m={m} />
      <MadeForWindow m={m} />
    </>
  )
}
