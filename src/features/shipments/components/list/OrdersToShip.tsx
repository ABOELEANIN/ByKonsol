'use client'
import Link from '@/shared/lib/nav'
import { useState } from 'react'
import { incotermLabel } from '@/shared/lib/incoterms'
import { PlusBox } from '@/shared/ui/Collapse'
import { Btn, Empty, Input } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { ListCard } from '@/shared/ui/PageParts'
import { keepReadyDay, useReadyGroup, type ToShipState } from '../../hooks/useToShip'
import { itemNameOf, newShipmentPage, qty } from '../../lib/goods'
import { countOf, dayOf, GROUPS, leftOf, weekOf, type ToShipLine, type ToShipOrder } from '../../lib/toShip'
import { cell, dim, linkButton, text } from './look'
import { OrderBox, Said } from './OrderBox'

type Flash = (msg: string, ok?: boolean) => void

/** The goods of an order: what was ordered, what is on a request or a shipment, and what is left */
const Goods = ({ lines }: { lines: ToShipLine[] }) => (
  <div style={{ maxHeight: 340, overflow: 'auto' }}>
    {/* on a phone the table moves sideways, so that its words stay whole */}
    <div style={{ minWidth: 480 }}>
      <ListCard
        head={['GOODS', 'ORDERED', 'ON REQUESTS OR SHIPMENTS', 'STILL TO SHIP']}
        none="No goods yet."
        empty={!lines.length}
      >
        {lines.map(l => (
          <tr key={l.id}>
            <td translate="no" style={cell}>
              {itemNameOf(l)}
            </td>
            <td translate="no" style={cell}>{`${qty(l.ordered)} ${l.uom}`}</td>
            <td translate="no" style={cell}>{`${qty(l.shipped)} ${l.uom}`}</td>
            <td translate="no" style={{ ...cell, fontWeight: 600 }}>{`${qty(l.left)} ${l.uom}`}</td>
          </tr>
        ))}
      </ListCard>
    </div>
  </div>
)

/** Those who may change the order enter its readiness day here; it then moves to the group of that week */
function ReadyDay({ o, saved, flash }: { o: ToShipOrder; saved: () => void; flash: Flash }) {
  const [day, setDay] = useState(o.ready ?? '')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const why = await keepReadyDay(o.id, day)
    setBusy(false)
    if (why) return flash(why, false)
    flash('The readiness day is saved.')
    saved()
  }
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
      <span style={dim}>READINESS DAY</span>
      <Input
        type="date"
        aria-label="READINESS DAY"
        value={day}
        onChange={e => setDay(e.target.value)}
        style={{ width: 170 }}
      />
      <Btn small disabled={busy || day === (o.ready ?? '')} onClick={() => void save()}>
        SAVE
      </Btn>
    </div>
  )
}

const Facts = ({ o }: { o: ToShipOrder }) => (
  <>
    <span translate="no" style={{ ...text, color: 'var(--byk-sub)' }}>
      {[o.party ?? '—', o.country].filter(Boolean).join(' · ')}
    </span>
    <span translate="no" style={dim}>
      {o.module}
    </span>
    {o.ready && <Said label="Readiness day" value={dayOf(o.ready)} />}
    <Said label="Order date" value={dayOf(o.date)} />
    {o.incoterm && <Said words label="Incoterm" value={incotermLabel(o.incoterm)} />}
    <span style={{ ...dim, fontWeight: 700, color: o.partly ? '#F97316' : 'var(--byk-sub)' }}>
      {o.partly ? 'PARTLY SHIPPED' : 'NOT SHIPPED'}
    </span>
  </>
)

type GroupProps = { m: ToShipState; group: (typeof GROUPS)[number]; n: number; flash: Flash }
/** The orders of an opened group, the earliest readiness day first */
function Orders({ m, group, n, flash }: GroupProps) {
  const { rows, why, load } = useReadyGroup(group.key, m.asked)
  if (!rows) return <Waiting why={why} again={() => void load(1)} />
  return (
    <>
      {rows.map(o => (
        <OrderBox key={o.id} no={o.no} notes={o.notes} facts={<Facts o={o} />}>
          <Goods lines={o.lines} />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginTop: 12 }}>
            {o.edit && <ReadyDay o={o} saved={() => void m.again()} flash={flash} />}
            {o.off && (
              <span
                style={{ ...text, color: '#F97316' }}
              >{`${o.module} is switched off for this organization. The Logistics Manager can switch it on in Settings.`}</span>
            )}
            {o.ship && (
              <Link href={newShipmentPage(o.kind, leftOf(o))} style={linkButton}>
                + NEW SHIPPING REQUEST
              </Link>
            )}
          </div>
        </OrderBox>
      ))}
      <NoAnswer why={why} again={() => void load(1)} />
      {rows.length < n && (
        <Btn small variant="ghost" onClick={() => void load(Math.floor(rows.length / m.counts!.size) + 1)}>
          SHOW MORE
        </Btn>
      )}
    </>
  )
}

function Group(p: GroupProps & { week: string }) {
  const { group, n, week, m } = p
  const [open, setOpen] = useState(false)
  return (
    <section
      aria-label={group.label}
      style={{
        ...{ background: 'var(--byk-surface)', border: '1px solid var(--byk-border)', borderRadius: 10 },
        ...{ borderInlineStart: `3px solid ${group.color}`, marginBottom: 8, minWidth: 0 },
      }}
    >
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{
          ...{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 14px', width: '100%' },
          ...{ background: 'none', border: 'none', cursor: 'pointer', textAlign: 'start', padding: '14px 16px' },
        }}
      >
        <span style={{ color: group.color }}>
          <PlusBox open={open} />
        </span>
        <span style={{ ...text, fontWeight: 700 }}>{group.label}</span>
        <span translate="no" style={{ ...text, fontWeight: 700 }}>
          {n}
        </span>
        {group.about ? (
          <span style={dim}>{group.about}</span>
        ) : (
          <span translate="no" style={dim}>
            {weekOf(week, group.weeks ?? 0)}
          </span>
        )}
      </button>
      {open && (
        <div style={{ borderTop: '1px solid var(--byk-border)', padding: '14px 16px' }}>
          {n ? <Orders key={m.asked.turn} {...p} /> : <Empty>NO ORDERS IN THIS GROUP</Empty>}
        </div>
      )}
    </section>
  )
}

/** 0_ORDERS: the approved orders with goods still to ship, in five groups by the week of their readiness day */
export default function OrdersToShip({ m, flash }: { m: ToShipState; flash: Flash }) {
  const { counts, why } = m
  return (
    <>
      <NoAnswer why={why} again={() => void m.again()} />
      {counts && countOf(counts) > 0
        ? GROUPS.map(g => (
            <Group key={g.key} {...{ m, flash, group: g, n: counts.groups[g.key] ?? 0, week: counts.week }} />
          ))
        : !why && <Empty>NO ORDERS WITH GOODS STILL TO SHIP</Empty>}
    </>
  )
}
