'use client'
import dynamic from 'next/dynamic'
import Link from '@/shared/lib/nav'
import { todayIso } from '@/shared/lib/format'
import { CollapseCard } from '@/shared/ui/Collapse'
import { Btn, C, Td } from '@/shared/ui/kit'
import { Hint, num, Table, Typed, Value, Word } from '@/shared/ui/register'
import { useGoods, type GoodsModel } from '../../hooks/useGoods'
import {
  lineName,
  qty,
  STEP,
  stepForm,
  whyOf,
  type Goods,
  type GoodsLine,
  type Hold,
  type StepRow,
} from '../../lib/goods'
import { font } from './look'
import { SentBack } from './SentBack'

const GoodsWindows = dynamic(() => import('./GoodsWindows').then(m => m.GoodsWindows), { loading: () => null })

const ReturnMoney = dynamic(() => import('./ReturnMoney'), { loading: () => null })
const Incidents = dynamic(() => import('./Incidents').then(m => m.Incidents), { loading: () => null })

/** What holds the shipment. A shipment that left goes on; the difference stays until it is settled. */
function Holds({ holds, left }: { holds: Hold[]; left: boolean }) {
  if (!holds.length) return null
  return (
    <div role="alert" style={{ border: `1px solid ${C.red}66`, borderRadius: 8, padding: '10px 14px' }}>
      <div style={{ color: C.red, fontWeight: 700 }}>
        {left ? 'The goods left, and there is a difference to the orders' : 'This shipment is on hold'}
      </div>
      {holds.map(h => (
        <div key={[h.code, h.order_no, h.line_no].join()} style={{ color: C.text }}>
          <Value>{[h.order_no, h.line_no].filter(Boolean).join(' / ')}</Value> <Word>{whyOf(h.code)}</Word>{' '}
          <Value>{h.detail && `+${qty(Number(h.detail))}`}</Value>
        </div>
      ))}
      <Hint>
        What left under a valid approval goes on. The rest waits: no step is completed and nothing more is declared to
        customs until the approval, the order or the quantity is put right, or the held quantity is taken off the
        shipment.
      </Hint>
    </div>
  )
}

function Event({ m, e, uom }: { m: GoodsModel; e: StepRow; uom: string }) {
  const gone = e.taken_back !== null
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', color: gone ? C.faint : C.sec }}>
      <Word>{STEP[e.kind]}</Word>
      <Value>{[`${qty(e.qty)} ${uom}`, e.on, e.lot_no, e.reference, e.note, e.by].filter(Boolean).join(' · ')}</Value>
      {e.under_hold && <span style={{ color: C.red }}>Left while the shipment was on hold</span>}
      {gone ? (
        <span>
          <Word>Taken back</Word> <Value>{e.taken_back}</Value>
        </span>
      ) : (
        <Btn small variant="ghost" onClick={() => m.open(() => m.back.open({ id: e.id, note: '' }))}>
          TAKE BACK
        </Btn>
      )}
    </div>
  )
}

const SOLD = ['picked', 'packed', 'dispatched', 'delivered', 'returned'] as const

type LineProps = { m: GoodsModel; l: GoodsLine; sold: boolean; started: boolean; fixed: boolean }
function Line({ m, l, sold, started, fixed }: LineProps) {
  const name = `${lineName(l)} · ${l.uom}`
  return (
    <>
      <tr>
        <Td style={{ color: C.text }}>
          <Value>{name}</Value>
        </Td>
        <Td style={num}>
          <Value>{qty(l.qty)}</Value>
        </Td>
        <Td style={num}>
          <Value>{qty(l.gone)}</Value>
        </Td>
        <Td style={{ ...num, color: l.held ? C.red : undefined }}>
          <Value>{qty(l.held ?? 0)}</Value>
        </Td>
        {sold &&
          SOLD.map(k => (
            <Td key={k} style={num}>
              <Value>{qty(l[k])}</Value>
            </Td>
          ))}
        <Td>
          <div style={{ display: 'flex', gap: 6 }}>
            {!fixed && (
              <Btn
                small
                variant="ghost"
                onClick={() => m.open(() => m.amount.open({ line_id: l.line_id, name, qty: String(l.qty) }))}
              >
                QUANTITY
              </Btn>
            )}
            {sold && started && (
              <Btn small onClick={() => m.open(() => m.step.open(stepForm(l, todayIso())))}>
                WRITE DOWN A STEP
              </Btn>
            )}
          </div>
        </Td>
      </tr>
      {l.events.length > 0 && (
        <tr>
          <td colSpan={sold ? 10 : 5} style={{ paddingBlock: '0 10px', paddingInline: '24px 12px', fontSize: 12 }}>
            {l.events.map(e => (
              <Event key={e.id} m={m} e={e} uom={l.uom} />
            ))}
          </td>
        </tr>
      )}
    </>
  )
}

const HEADS = {
  PO: ['ORDER LINE', 'ON THIS SHIPMENT', 'REMAINING', 'ON HOLD', ''],
  SO: [
    'ORDER LINE',
    'ON THIS SHIPMENT',
    'REMAINING',
    'ON HOLD',
    'PICKED',
    'PACKED',
    'SENT',
    'DELIVERED',
    'SENT BACK',
    '',
  ],
}

const link: React.CSSProperties = { color: C.blue, textDecoration: 'underline' }
/** What came back of this shipment, or the shipment these goods came with */
function Returns({ id, goods }: { id: string; goods: Goods }) {
  const { return_of: of, returns, can_return } = goods
  return (
    <>
      {of && (
        <div style={{ color: C.text }}>
          <span>RETURN OF</span>{' '}
          <Link href={`/shipments/${of.id}`} translate="no" style={link}>
            {of.ref}
          </Link>{' '}
          <Typed>{of.why}</Typed>
        </div>
      )}
      {of && <ReturnMoney shipmentId={id} />}
      {returns?.map(r => (
        <div key={r.id}>
          <span>{r.status === 'CANCELLED' ? 'CANCELLED RETURN' : 'RETURN'}</span>{' '}
          <Link href={`/shipments/${r.id}`} translate="no" style={link}>
            {r.ref}
          </Link>{' '}
          <Typed>{r.why}</Typed>
        </div>
      ))}
      {can_return && (
        <div>
          <Link href={`/shipments/new?return=${id}`} style={link}>
            RETURN GOODS OF THIS SHIPMENT
          </Link>
        </div>
      )}
    </>
  )
}

/** The order lines on a shipment with their quantities, what happened with goods sold, and what holds the shipment */
export default function GoodsCard({ shipmentId, goods }: { shipmentId: string; goods: Goods | null }) {
  const m = useGoods(shipmentId)
  if (!goods?.kind) return null
  const { kind, lines, holds, left, started, incidents, return_of } = goods
  const sold = kind === 'SO' && !return_of
  return (
    <CollapseCard
      id="shipment-goods"
      style={{ padding: '20px 24px', marginBottom: 20 }}
      headerStyle={{ marginBottom: 14 }}
      header={
        <div style={{ fontFamily: font, fontWeight: 700, fontSize: 13, color: holds.length ? C.red : undefined }}>
          <Word>GOODS OF THE SHIPMENT</Word> <Value>{`· ${lines.length}`}</Value>
          {holds.length > 0 && <span> · ON HOLD</span>}
        </div>
      }
    >
      <div style={{ fontFamily: font, fontSize: 13, color: C.sec, display: 'grid', gap: 12 }}>
        <SentBack shipmentId={shipmentId} />
        <Holds holds={holds} left={left} />
        {incidents > 0 && <Incidents shipment={shipmentId} />}
        {lines.length > 0 ? (
          <Table heads={HEADS[sold ? 'SO' : 'PO']}>
            {lines.map(l => (
              <Line key={l.id} m={m} l={l} sold={sold} started={started} fixed={!!return_of} />
            ))}
          </Table>
        ) : (
          <Hint>No goods yet. Add lines of approved orders.</Hint>
        )}
        {!return_of && (
          <div>
            <Btn small variant="ghost" onClick={() => m.open(() => m.more.open([]))}>
              + ADD GOODS
            </Btn>
          </div>
        )}
        <Returns id={shipmentId} goods={goods} />
      </div>
      <GoodsWindows m={m} kind={kind} held={holds.length > 0} />
    </CollapseCard>
  )
}
