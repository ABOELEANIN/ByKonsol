'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Btn, C, exo, Input } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Hint, Value, Word } from '@/shared/ui/register'
import { useQueue } from '../hooks/useQueue'
import { goodsName, lineName, qty, type Picked, type Queue, type QueueLine } from '../lib/goods'
import type { OrderKind } from '../lib/shipmentOrders'

const WORDS = {
  PO: { label: 'GOODS OF APPROVED PURCHASE ORDERS *', none: 'No material of an approved purchase order is free.' },
  SO: { label: 'GOODS OF APPROVED SALES ORDERS *', none: 'No finished goods of an approved sales order are free.' },
}
const row = { display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '6px 0' } as const

function Chosen({ p, set, remove }: { p: Picked; set: (qty: string) => void; remove: () => void }) {
  return (
    <div style={{ ...row, borderBottom: `1px solid ${C.border}` }}>
      <span style={{ flex: 1, minWidth: 200, color: C.text }}>
        <Value>{lineName(p.line)}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{[p.line.party_name, `${qty(p.line.available)} ${p.line.uom}`].filter(Boolean).join(' · ')}</Value>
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
      <Btn type="button" small variant="ghost" color={C.red} onClick={remove}>
        REMOVE
      </Btn>
    </div>
  )
}

function Offer({ line, add }: { line: QueueLine; add: () => void }) {
  return (
    <div style={row}>
      <Btn type="button" small variant="ghost" onClick={add}>
        ADD
      </Btn>
      <span style={{ flex: 1, minWidth: 200 }}>
        <Value>{`${line.order_no} / ${line.line_no} · ${goodsName(line)}`}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{[line.party_name, line.order_date].filter(Boolean).join(' · ')}</Value>
        </div>
      </span>
      <Value>{`${qty(line.available)} ${line.uom}`}</Value>
    </div>
  )
}

/** What to do when there are too many lines, or none */
function Found({ queue, nothing }: { queue: Queue; nothing: boolean }) {
  if (queue.total > queue.lines.length)
    return <Hint>These are the first 100 lines. Search for the order you need.</Hint>
  if (queue.total) return null
  if (!nothing) return <Hint>Nothing found.</Hint>
  return (
    <div style={{ color: C.amber }}>
      <Word>{WORDS[queue.kind].none}</Word>{' '}
      <Link href="/orders/approved" style={{ color: C.blue, textDecoration: 'underline' }}>
        See why on APPROVED ORDERS
      </Link>
    </div>
  )
}

/** Lines of approved orders with a free quantity: a line is found, added, and its quantity set. */
export default function LinePicker({
  kind,
  chosen,
  set,
}: {
  kind: OrderKind
  chosen: Picked[]
  set: (lines: Picked[], added?: QueueLine) => void
}) {
  const [search, setSearch] = useState('')
  const { queue, why, load } = useQueue(kind, 'READY', search.trim(), 1)
  const taken = new Set(chosen.map(p => p.line.id))
  const left = (queue?.lines ?? []).filter(l => !taken.has(l.id))
  const add = (line: QueueLine) => set([...chosen, { line, qty: String(line.available) }], line)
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
      <Input
        type="search"
        aria-label="Search an order, goods or an organization"
        placeholder="Search an order, goods or an organization"
        value={search}
        onChange={e => setSearch(e.target.value)}
      />
      <NoAnswer why={why} again={() => void load()} />
      <div style={{ maxHeight: 260, overflowY: 'auto' }}>
        {left.map(l => (
          <Offer key={l.id} line={l} add={() => add(l)} />
        ))}
      </div>
      {queue && <Found queue={queue} nothing={!search && !chosen.length} />}
    </div>
  )
}
