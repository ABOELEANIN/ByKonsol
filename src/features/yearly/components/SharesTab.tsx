import { useEffect, useState } from 'react'
import { Facts } from '@/features/development/parts'
import { labelIn, Named, Num, PAPER_KINDS, qty } from '@/features/industrial/parts'
import { ALL_REGIMES } from '@/features/obligations/parts'
import { rowsOf } from '@/shared/lib/answers'
import { Badge, Btn, C, Empty, errMsg, Td } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { PaperList } from '@/shared/ui/PaperList'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, Hint, nowrap, Table, Value, Word } from '@/shared/ui/register'
import * as data from '../data/yearly'
import type { Loaded } from '../hooks/useYearly'
import { approved, METHODS, nameOfSource, SHARE_STATES, tooMuch, type Share, type SharedOrder } from '../lib/shares'
import type { Year } from '../lib/yearly'
import { YearChoice } from './parts'
import { ShareWindow } from './ShareWindow'

type Of = { m: Loaded; o: SharedOrder }

/** The shared orders of a year. Asked again after every change. */
function useShares(m: Loaded, y: Year) {
  const [got, setGot] = useState<{ id: string; rows?: SharedOrder[]; why: string }>({ id: '', why: '' })
  const [turn, setTurn] = useState(0)
  useEffect(() => {
    let late = false
    void data.sharedOrders(m.db, y.starts_on, y.ends_on).then(({ data: d, error }) => {
      if (!late) setGot(error ? { id: y.id, why: errMsg(error) } : { id: y.id, why: '', rows: rowsOf<SharedOrder>(d) })
    })
    return () => {
      late = true
    }
  }, [m.db, y, turn])
  return { rows: got.id === y.id ? got.rows : undefined, why: got.why, again: () => setTurn(t => t + 1) }
}

function Sources({ o }: { o: SharedOrder }) {
  const now = o.open ? undefined : approved(o)
  return (
    <Table heads={['DECLARATION', 'REGISTERED ON', 'LOT', 'REGIME', 'REALLY USED', 'APPROVED', 'TOO MUCH']}>
      {o.sources.map(s => {
        const over = tooMuch(o, s)
        return (
          <tr key={s.source}>
            <Named code={nameOfSource(s)} />
            <Td style={nowrap}>
              <Value>{s.registered_on ?? ''}</Value>
            </Td>
            <Td>
              <Value>{s.lot_no ?? ''}</Value>
            </Td>
            <Td>
              <Word>{labelIn(ALL_REGIMES, s.regime)}</Word>
            </Td>
            <Num n={s.used} />
            <Num n={now?.lines.find(l => l.source === s.source)?.qty ?? null} />
            <Num n={over} bad={(over ?? 0) > 0} />
          </tr>
        )
      })}
    </Table>
  )
}

const color = { PROPOSED: C.amber, APPROVED: C.green, REFUSED: C.red, TAKEN_BACK: C.red, REPLACED: C.faint }
const parts = (o: SharedOrder, h: Share) =>
  h.lines
    .map(l => {
      const s = o.sources.find(x => x.source === l.source)
      return `${s ? nameOfSource(s) : l.source}: ${qty(l.qty)}${l.weight === null ? '' : ` (${qty(l.weight)})`}`
    })
    .join(', ')

function Steps({ m, h, open }: { m: Loaded; h: Share; open: boolean }) {
  if (!open) return null
  return (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
      {h.status === 'PROPOSED' && (
        <>
          <Btn small disabled={m.busy} onClick={() => void m.shareStep(h.id, 'APPROVE')}>
            APPROVE
          </Btn>
          <ReasonButton busy={m.busy} label="REFUSE" run={note => m.shareStep(h.id, 'REFUSE', note)} />
        </>
      )}
      {h.status === 'APPROVED' && (
        <ReasonButton busy={m.busy} label="TAKE BACK" run={note => m.shareStep(h.id, 'TAKE_BACK', note)} />
      )}
    </div>
  )
}

function OneShare({ m, o, h, open }: Of & { h: Share; open: boolean }) {
  return (
    <div style={{ borderTop: `1px solid ${C.line}`, padding: '10px 16px' }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Value>{`v${h.version}`}</Value>
        <Badge color={color[h.status]}>{labelIn(SHARE_STATES, h.status)}</Badge>
        <Word>{labelIn(METHODS, h.method)}</Word>
        <Value>
          {[parts(o, h), h.reference, h.basis, h.day, h.by, h.decider, h.decided_why].filter(Boolean).join(' · ')}
        </Value>
      </div>
      <PaperList
        papers={h.papers}
        kinds={PAPER_KINDS}
        work={m.papers('ORDER_SHARE', h.id)}
        label="Paper of this share"
        empty="No papers yet."
      />
      <Steps m={m} h={h} open={open} />
    </div>
  )
}

function Order({ m, o, open }: Of & { open: boolean }) {
  const waits = o.shares.some(h => h.status === 'PROPOSED')
  return (
    <section style={{ borderTop: `1px solid ${C.border}`, paddingTop: 12 }} aria-label={`${o.order_no} ${o.material}`}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '0 16px 8px' }}>
        <Badge color={o.open ? C.red : C.green}>{o.open ? 'No approved share' : 'Approved'}</Badge>
        {open && !waits && (
          <Btn small variant="ghost" onClick={() => m.share.open(o)}>
            WRITE A SHARE DOWN
          </Btn>
        )}
      </div>
      <div style={{ padding: '0 16px 8px' }}>
        <Facts
          facts={[
            ['ORDER', o.order_no],
            ['FINISHED ON', o.finished_on],
            ['PRODUCT', [o.site_code, o.product].filter(Boolean).join(' · ')],
            ['MATERIAL', o.material],
            ['ACCEPTED FIGURES', o.figures],
            ['ACCEPTED', `${qty(o.accepted)} ${o.uom ?? ''}`],
          ]}
        />
      </div>
      <Sources o={o} />
      {o.shares.map(h => (
        <OneShare key={h.id} m={m} o={o} h={h} open={open} />
      ))}
    </section>
  )
}

function Orders({ m, y }: { m: Loaded; y: Year }) {
  const { rows, why, again } = useShares(m, y)
  if (!rows) return <Waiting why={why} again={again} />
  if (!rows.length) return <Empty>No production order of this year used one material from several imports.</Empty>
  return rows.map(o => <Order key={`${o.order_id} ${o.material}`} m={m} o={o} open={y.status === 'OPEN'} />)
}

/** Orders with several imports: which part of the accepted quantity belongs to which import, and who approved it */
export function SharesTab({ m }: { m: Loaded }) {
  const y = m.at
  if (!y) return <Empty>No fiscal years yet.</Empty>
  return (
    <Card title="SHARED ORDERS">
      <YearChoice m={m} />
      <div style={{ padding: '0 16px 12px' }}>
        <Hint>
          When one production order used the same material from several imports, the authority or its approval says
          which part of the accepted quantity belongs to which import. What was used does not say it. Without an
          approved share nothing of the order counts as too much, and the yearly report cannot be approved.
        </Hint>
      </div>
      <Orders m={m} y={y} />
      <ShareWindow m={m} />
    </Card>
  )
}
