'use client'
import dynamic from 'next/dynamic'
import { useCallback } from 'react'
import { useModulesOff } from '@/features/company/features'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Btn, Empty, Input, useToast } from '@/shared/ui/kit'
import { Segments, type Choice } from '@/shared/ui/Segments'
import { useBoard, type BoardState } from '../../hooks/useBoard'
import { useToShip } from '../../hooks/useToShip'
import { modesBeside, ORDERS, pagesOf, SHARED, startOf, tabsOf, type Board } from '../../lib/board'
import { FLOWS } from '../../lib/load'
import { countOf, type ToShip } from '../../lib/toShip'
import { dim } from './look'
import { ShipmentLine } from './ShipmentLine'
import { SharedTable, type Shared } from './ShipmentTables'
import { StatusTabs } from './StatusTabs'
import { BookingList, type Booking } from '../portal/RequestList'

const OrdersToShip = dynamic(() => import('./OrdersToShip'))

function Filters({ m }: { m: BoardState }) {
  const off = useModulesOff()
  const modules: Choice[] = [['', 'ALL'], ...FLOWS.filter(f => !off.includes(f)).map((f): Choice => [f, f])]
  const modes: Choice[] = [['', 'ALL'], ...modesBeside(m.query.module).map((t): Choice => [t.code, t.code, t.label])]
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 14 }}>
      <Segments label="FLOW" value={m.query.module} set={module => m.ask({ module })} choices={modules} shown />
      {/* an order gets its mode of transport when its request is planned */}
      {m.tab !== ORDERS && (
        <Segments label="MOT" value={m.query.mot} set={mot => m.ask({ mot })} choices={modes} shown />
      )}
      <Input
        type="search"
        aria-label="SEARCH SHIPMENTS"
        placeholder="Reference, organization or order number"
        value={m.query.search}
        onChange={e => m.ask({ search: e.target.value })}
        style={{ maxWidth: 340 }}
      />
    </div>
  )
}

function Pages({ m }: { m: BoardState }) {
  const [page, pages] = [m.query.page, pagesOf(m.board)]
  if (pages < 2) return null
  return (
    <div style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'center', marginTop: 14 }}>
      <Btn small variant="ghost" disabled={page < 2} onClick={() => m.ask({ page: page - 1 })}>
        PREVIOUS
      </Btn>
      <span translate="no" style={dim}>
        {page} / {pages}
      </span>
      <Btn small variant="ghost" disabled={page >= pages} onClick={() => m.ask({ page: page + 1 })}>
        NEXT
      </Btn>
    </div>
  )
}

function Lines({ m, whole }: { m: BoardState; whole: boolean }) {
  const { board, query } = m
  // the rows of the tab before stay out of sight while those of the new one are on their way
  const rows = board.tab === query.tab ? board.rows : null
  return (
    <div aria-busy={m.busy}>
      {rows?.map(r => (
        <ShipmentLine
          key={r.id}
          {...{
            r,
            whole,
            tab: board.tab,
            open: m.open === r.id,
            toggle: () => m.toggle(r.id),
            onChange: () => void m.again(),
          }}
        />
      ))}
      {!rows?.length && !m.why && <Empty>{rows ? 'NO SHIPMENTS WITH THIS STATUS' : 'LOADING…'}</Empty>}
      <Pages m={m} />
    </div>
  )
}

/** Shared with us: first the bookings that wait for the service provider */
const SharedPart = ({ shared, bookings }: { shared: Shared[]; bookings: Booking[] }) => (
  <>
    {bookings.length > 0 && <BookingList bookings={bookings} />}
    {shared.length > 0 && <SharedTable shipments={shared} />}
  </>
)

type Props = {
  first: Board
  shared: Shared[]
  /** The bookings that are requested from my organization, when it is a service provider */
  bookings?: Booking[]
  /** The orders with goods still to ship, counted; empty for a person without work in this organization */
  toShip: ToShip | null
  wanted: string
  /** The number that a link asked for: it stands in the search, and its line is open */
  find?: string
  /** The flow that the address asks for: FIN, FOU, LIN, LOU, or empty for all */
  module?: string
  /** The mode of transport that the address asks for, or empty for all */
  mot?: string
  whole: boolean
}
/** SHIPMENTS: a tab for each status, and under it its shipments, which open on what has to be done */
export function ShipmentBoard({ first, shared, bookings = [], toShip, wanted, find = '', module, mot, whole }: Props) {
  const { flash, node } = useToast()
  const moved = useCallback(() => flash('Saved. It went on to its next status.'), [flash])
  const own = first.tabs.length + countOf(toShip)
  const ours = new Set([...shared.map(s => s.shipment_id), ...bookings.map(b => b.id)]).size
  const m = useBoard(first, startOf({ wanted, find, own, shared: ours }), moved, { find, module, mot })
  const orders = useToShip(toShip, m.query)
  return (
    <>
      <StatusTabs tabs={tabsOf(m.board.tabs, ours, countOf(orders.counts))} at={m.tab} go={m.go} />
      {m.tab === SHARED ? (
        <SharedPart shared={shared} bookings={bookings} />
      ) : (
        <>
          <Filters m={m} />
          {m.tab === ORDERS ? (
            <OrdersToShip m={orders} flash={flash} />
          ) : (
            <>
              <NoAnswer why={m.why} again={() => void m.again()} />
              <Lines m={m} whole={whole} />
            </>
          )}
        </>
      )}
      {node}
    </>
  )
}
