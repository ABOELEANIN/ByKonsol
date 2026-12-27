import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import {
  goodsName,
  newShipmentPage,
  ORIGIN,
  qty,
  useQueue,
  whyOf,
  type Approval,
  type OrderKind,
  type QueueLine,
  type Show,
} from '@/features/shipments/goods'
import { Badge, Btn, C, Empty, Input, Td } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Card, Hint, num, Table, Value, Word } from '@/shared/ui/register'
import { Versions } from './Versions'

const SHOWS: [Show, string][] = [
  ['READY', 'READY'],
  ['BLOCKED', 'NOT ALLOWED'],
  ['DONE', 'ALL ON SHIPMENTS'],
]
const HEADS = ['', 'ORDER LINE', 'APPROVAL', 'APPROVED', 'ON SHIPMENTS', 'FULFILLED', 'STILL FREE', '']

function Approved({ a, open }: { a: Approval | null; open: () => void }) {
  if (!a) return <Value>—</Value>
  const who = a.checked ? [a.checked.by, a.checked.on].filter(Boolean).join(' · ') : ''
  return (
    <>
      <Value>{[a.by, a.on, a.ref].filter(Boolean).join(' · ')}</Value>
      <div style={{ color: C.faint, fontSize: 12 }}>
        <Word>{ORIGIN[a.origin]}</Word> <Value>{a.source}</Value>
      </div>
      {a.checked && (
        <div style={{ color: a.checked.result === 'CONFIRMED' ? C.green : C.red, fontSize: 12 }}>
          <Word>{a.checked.result === 'CONFIRMED' ? 'Compared with the ERP by' : 'Refused by'}</Word>{' '}
          <Value>{who}</Value>
        </div>
      )}
      <Btn small variant="ghost" onClick={open}>
        VERSIONS
      </Btn>
    </>
  )
}

function Row({
  l,
  on,
  tick,
  versions,
}: {
  l: QueueLine
  on: boolean
  tick: (on: boolean) => void
  versions: () => void
}) {
  return (
    <tr>
      <Td>
        {!l.why && (
          <input type="checkbox" aria-label="Put on a shipment" checked={on} onChange={e => tick(e.target.checked)} />
        )}
      </Td>
      <Td style={{ color: C.text }}>
        <Value>{`${l.order_no} / ${l.line_no} · ${goodsName(l)}`}</Value>
        <div style={{ color: C.faint, fontSize: 12 }}>
          <Value>{[l.party_name, l.order_date, l.incoterm].filter(Boolean).join(' · ')}</Value>
        </div>
      </Td>
      <Td>
        <Approved a={l.approval} open={versions} />
      </Td>
      {[l.approved, l.allocated, l.fulfilled].map((n, i) => (
        <Td key={i} style={num}>
          <Value>{`${qty(n)} ${l.uom}`}</Value>
        </Td>
      ))}
      <Td style={{ ...num, color: C.text }}>
        <Value>{`${qty(l.available)} ${l.uom}`}</Value>
      </Td>
      <Td>{l.why && <Badge color={l.why === 'NOTHING_LEFT' ? C.green : C.amber}>{whyOf(l.why)}</Badge>}</Td>
    </tr>
  )
}

function Pages({ page, total, go }: { page: number; total: number; go: (page: number) => void }) {
  if (total <= 100) return null
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '10px 16px' }}>
      <Btn small variant="ghost" disabled={page === 1} onClick={() => go(page - 1)}>
        PREVIOUS
      </Btn>
      <Value>{`${(page - 1) * 100 + 1}–${Math.min(page * 100, total)} / ${total}`}</Value>
      <Btn small variant="ghost" disabled={page * 100 >= total} onClick={() => go(page + 1)}>
        NEXT
      </Btn>
    </div>
  )
}

/** The lines of one kind of order: ready, not allowed with the reason, or used up */
export function Lines({ kind }: { kind: OrderKind }) {
  const router = useRouter()
  const [at, setAt] = useState<{ show: Show; search: string; page: number }>({ show: 'READY', search: '', page: 1 })
  const [ticked, setTicked] = useState<QueueLine[]>([])
  const [versions, setVersions] = useState<QueueLine | null>(null)
  const { queue, why, load } = useQueue(kind, at.show, at.search.trim(), at.page)
  const tick = (l: QueueLine, on: boolean) => setTicked(t => (on ? [...t, l] : t.filter(x => x.id !== l.id)))
  // a shipping request has one vendor or one customer
  const several = new Set(ticked.map(l => l.party)).size > 1
  const start = () =>
    router.push(
      newShipmentPage(
        kind,
        ticked.map(l => l.id),
      ),
    )
  return (
    <Card
      title={kind === 'PO' ? 'LINES OF PURCHASE ORDERS' : 'LINES OF SALES ORDERS'}
      right={
        <Btn small disabled={!ticked.length || several} onClick={start}>
          START A SHIPMENT
        </Btn>
      }
    >
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '10px 16px' }}>
        {SHOWS.map(([show, label]) => (
          <Btn
            key={show}
            small
            variant={at.show === show ? 'solid' : 'ghost'}
            onClick={() => setAt(a => ({ ...a, show, page: 1 }))}
          >
            <Word>{label}</Word> <Value>{queue ? ` ${queue.counts[show]}` : ''}</Value>
          </Btn>
        ))}
        <div style={{ flex: 1, minWidth: 220 }}>
          <Input
            type="search"
            aria-label="Search an order, goods or an organization"
            placeholder="Search an order, goods or an organization"
            value={at.search}
            onChange={e => setAt(a => ({ ...a, search: e.target.value, page: 1 }))}
          />
        </div>
      </div>
      {several && (
        <div role="status" style={{ padding: '0 16px 10px', color: C.amber, fontSize: 12 }}>
          {kind === 'PO'
            ? 'A shipping request has goods of one vendor only'
            : 'A shipping request has goods of one customer only'}
        </div>
      )}
      <NoAnswer why={why} again={() => void load()} />
      {at.show === 'BLOCKED' && (
        <div style={{ padding: '0 16px 10px' }}>
          <Hint>
            An approval that was entered here counts when another manager has compared it with the ERP, on the page
            APPROVALS.
          </Hint>
          <Link href="/approvals" style={{ color: C.blue, fontSize: 12 }}>
            OPEN APPROVALS
          </Link>
        </div>
      )}
      {queue &&
        (queue.lines.length ? (
          <Table heads={HEADS}>
            {queue.lines.map(l => (
              <Row
                key={l.id}
                l={l}
                on={ticked.some(x => x.id === l.id)}
                tick={on => tick(l, on)}
                versions={() => setVersions(l)}
              />
            ))}
          </Table>
        ) : (
          <Empty>No lines here.</Empty>
        ))}
      {queue && <Pages page={at.page} total={queue.total} go={page => setAt(a => ({ ...a, page }))} />}
      {versions && <Versions order={versions.order_id} no={versions.order_no} close={() => setVersions(null)} />}
    </Card>
  )
}
