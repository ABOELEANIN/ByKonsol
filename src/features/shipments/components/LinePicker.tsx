'use client'
import Link from '@/shared/lib/nav'
import { useState } from 'react'
import { Badge, Btn, C, exo, Input } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Hint, Value, Word } from '@/shared/ui/register'
import { useQueue } from '../hooks/useQueue'
import { useWholeOrder } from '../hooks/useWholeOrder'
import { goodsName, lineName, MOST_LINES, ordersOf, qty, type Picked, type Queue, type QueueLine } from '../lib/goods'
import type { OrderKind } from '../lib/shipmentOrders'

const WORDS = {
  PO: { label: 'GOODS OF APPROVED PURCHASE ORDERS *', none: 'No material of an approved purchase order is free.' },
  SO: { label: 'GOODS OF APPROVED SALES ORDERS *', none: 'No finished goods of an approved sales order are free.' },
}
const row = { display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '6px 0' } as const

/** Whether everything of the line that is still free goes along */
const Share = ({ p }: { p: Picked }) =>
  Number(p.qty) >= p.line.available ? <Badge color={C.green}>FULL</Badge> : <Badge color={C.amber}>PARTIAL</Badge>

function Chosen({ p, set, remove }: { p: Picked; set: (qty: string) => void; remove: () => void }) {
  return (
    <div style={{ ...row, borderBottom: `1px solid ${C.border}` }}>
      <span style={{ flex: 1, minWidth: 200, color: C.text }}>
        <Value>{lineName(p.line)}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Word>{`Still free: ${qty(p.line.available)}`}</Word> <Value>{p.line.uom}</Value>
        </div>
      </span>
      <div style={{ width: 130 }}>
        <Input
          type="number"
          min={0}
          step="any"
          aria-label="QUANTITY"
          value={p.qty}
          onChange={e => set(e.target.value)}
        />
      </div>
      <Value>{p.line.uom}</Value>
      <Share p={p} />
      <Btn type="button" small variant="ghost" color={C.red} onClick={remove}>
        REMOVE
      </Btn>
    </div>
  )
}

function Offer({ line, add }: { line: QueueLine; add: () => void }) {
  return (
    <div style={{ ...row, paddingInlineStart: 16 }}>
      <Btn type="button" small variant="ghost" onClick={add}>
        ADD
      </Btn>
      <span style={{ flex: 1, minWidth: 200 }}>
        <Value>{`${line.order_no} / ${line.line_no} · ${goodsName(line)}`}</Value>
      </span>
      <Value>{`${qty(line.available)} ${line.uom}`}</Value>
    </div>
  )
}

type OrderProps = { lines: QueueLine[]; busy: boolean; whole: () => void; add: (line: QueueLine) => void }
/** One approved order: all that is free of it at once, or line by line */
function Order({ lines, busy, whole, add }: OrderProps) {
  const [{ order_no, order_date, party_name }] = lines
  return (
    <div style={{ borderBottom: `1px solid ${C.border}`, padding: '4px 0' }}>
      <div style={{ ...row, justifyContent: 'space-between' }}>
        <span style={{ color: C.text, fontWeight: 700 }}>
          <Value>{[order_no, order_date, party_name].filter(Boolean).join(' · ')}</Value>
        </span>
        <Btn type="button" small disabled={busy} title={`ADD WHOLE ORDER ${order_no}`} onClick={whole}>
          ADD WHOLE ORDER
        </Btn>
      </div>
      {lines.map(l => (
        <Offer key={l.id} line={l} add={() => add(l)} />
      ))}
    </div>
  )
}

/** How many orders and goods the shipment has so far */
function Sum({ chosen }: { chosen: Picked[] }) {
  const orders = new Set(chosen.map(p => p.line.order_id)).size
  if (!orders) return null
  return (
    <>
      <Hint>{`ORDERS: ${orders} · GOODS: ${chosen.length}`}</Hint>
      {chosen.length > MOST_LINES && (
        <div role="alert" style={{ color: C.amber }}>
          A shipping request is created with 500 lines at most. Take some off.
        </div>
      )}
    </>
  )
}

export const SeeWhy = ({ kind }: { kind: OrderKind }) => (
  <Link
    href={kind === 'PO' ? '/orders/purchase?tab=lines' : '/orders/sales?tab=lines'}
    style={{ color: C.blue, textDecoration: 'underline' }}
  >
    See why, line by line
  </Link>
)

/** What to do when there are too many lines, or none */
function Found({ queue, nothing, issued }: { queue: Queue; nothing: boolean; issued: boolean }) {
  if (queue.total > queue.lines.length)
    return <Hint>These are the first 100 lines. Search for the order you need.</Hint>
  if (queue.total) return null
  if (!nothing) return <Hint>Nothing found.</Hint>
  return (
    <div style={{ color: C.amber }}>
      <Word>{WORDS[queue.kind].none}</Word> {!issued && <SeeWhy kind={queue.kind} />}
    </div>
  )
}

const partyOf = (party: string | undefined, chosen: Picked[]) => party ?? chosen[0]?.line.party ?? ''
/** Lines of approved orders with a free quantity: whole orders or single lines are added, and their quantity set. */
export default function LinePicker({
  kind,
  party,
  chosen,
  issued = false,
  set,
}: {
  kind: OrderKind
  /** Only the orders of this vendor or customer; without it, of the one whose goods were chosen first */
  party?: string
  chosen: Picked[]
  /** The orders issued to my organization, not its own */
  issued?: boolean
  set: (lines: Picked[], added?: QueueLine) => void
}) {
  const [search, setSearch] = useState('')
  const { queue, why, load } = useQueue(kind, 'READY', search.trim(), 1, partyOf(party, chosen), issued)
  const taken = new Set(chosen.map(p => p.line.id))
  const left = (queue?.lines ?? []).filter(l => !taken.has(l.id))
  const add = (line: QueueLine) => set([...chosen, { line, qty: String(line.available) }], line)
  const takeWhole = (lines: QueueLine[]) => {
    const ids = new Set(lines.map(l => l.id))
    const rest = chosen.filter(p => !ids.has(p.line.id))
    set([...rest, ...lines.map(line => ({ line, qty: String(line.available) }))], lines[0])
  }
  const whole = useWholeOrder(kind, takeWhole, issued)
  return (
    <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, display: 'grid', gap: 6 }}>
      <span style={{ fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}>{WORDS[kind].label}</span>
      {chosen.map(p => (
        <Chosen
          key={p.line.id}
          p={p}
          set={q => set(chosen.map(x => (x === p ? { ...x, qty: q } : x)))}
          remove={() => set(chosen.filter(x => x !== p))}
        />
      ))}
      <Sum chosen={chosen} />
      <Input
        type="search"
        aria-label="Search an order, goods or an organization"
        placeholder="Search an order, goods or an organization"
        value={search}
        onChange={e => setSearch(e.target.value)}
      />
      <NoAnswer why={why} again={() => void load()} />
      {whole.why && (
        <div role="alert" style={{ color: C.red }}>
          {whole.why}
        </div>
      )}
      <div style={{ maxHeight: 360, overflowY: 'auto' }}>
        {ordersOf(left).map(lines => (
          <Order
            key={lines[0].order_id}
            lines={lines}
            busy={whole.busy}
            whole={() => void whole.take(lines[0].order_id)}
            add={add}
          />
        ))}
      </div>
      {queue && <Found queue={queue} nothing={!search && !chosen.length} issued={issued} />}
    </div>
  )
}
