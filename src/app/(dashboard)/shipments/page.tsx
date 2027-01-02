import { createClient } from '@/infra/supabase/server'
import { getMe, mayOpenWholeRequest } from '@/infra/session/me'
import { needed, recordOf } from '@/shared/lib/answers'
import Link from '@/shared/lib/nav'
import { modeBeside, ShipmentBoard, type Board, type ToShip } from '@/features/shipments/list'
import {
  mayCreateShipments,
  myBookings,
  mayPlanShipments,
  ordersToShip,
  shipmentBoard,
  shipmentsSharedWithMe,
} from '@/features/shipments/pages'

/** Purchasing, Sales and the managers create shipping requests; the others only see them */
async function createsShipments(supabase: Awaited<ReturnType<typeof createClient>>) {
  const [inbound, outbound] = await Promise.all([
    mayCreateShipments(supabase, 'PO'),
    mayCreateShipments(supabase, 'SO'),
  ])
  return inbound.data || outbound.data
}

const ButtonLink = ({ may, href, children }: { may: boolean | null; href: string; children: string }) =>
  may && (
    <Link
      href={href}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        background: '#129AF1',
        color: 'var(--byk-bg)',
        border: 'none',
        borderRadius: 6,
        padding: '9px 20px',
        fontFamily: "'Poppins',sans-serif",
        fontWeight: 700,
        fontSize: 13,
        letterSpacing: '0.03em',
        textDecoration: 'none',
      }}
    >
      {children}
    </Link>
  )

const NOTHING: Board = { tab: 'TRIGGER', size: 1, tabs: [], rows: [] }

type Asked = { tab?: string | string[]; find?: string | string[]; module?: string | string[]; mot?: string | string[] }
const one = (value?: string | string[]) => (typeof value === 'string' ? value : '')
const flow = (value?: string | string[]) => (/^(FIN|FOU|LIN|LOU)$/.test(one(value)) ? one(value) : '')

export default async function ShipmentsPage(props: { searchParams: Promise<Asked> }) {
  const asked = await props.searchParams
  const [wanted, find, module] = [one(asked.tab), one(asked.find), flow(asked.module)]
  const mot = modeBeside(module, one(asked.mot))
  const supabase = await createClient()
  const [list, toShip, shared, booked, mayCreate, plans, me] = await Promise.all([
    shipmentBoard(supabase, { tab: ['SHARED', 'ORDERS'].includes(wanted) ? '' : wanted, search: find, module, mot }),
    ordersToShip(supabase, { search: find }),
    shipmentsSharedWithMe(supabase),
    myBookings(supabase),
    createsShipments(supabase),
    mayPlanShipments(supabase),
    getMe(),
  ])
  const first = recordOf<Board>(needed(list)) ?? NOTHING
  const total = first.tabs.reduce((sum, t) => sum + t.n, 0)

  return (
    <div style={{ padding: '28px 32px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 900,
              fontSize: 20,
              color: 'var(--byk-text)',
              letterSpacing: '0.03em',
            }}
          >
            SHIPMENTS
          </div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 13,
              color: 'var(--byk-dim)',
              marginTop: 4,
              letterSpacing: '0.03em',
            }}
          >
            {`${total} RECORDS`}
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <ButtonLink may={mayCreate} href="/shipments/new">
            + NEW SHIPPING REQUEST
          </ButtonLink>
          <ButtonLink may={plans.data} href="/shipments/load">
            + NEW SHIPMENT
          </ButtonLink>
        </div>
      </div>

      {/* Gradient rule */}
      <div
        style={{
          height: 1,
          background: 'linear-gradient(90deg,#129AF1,#4754E8,#8844F5)',
          marginBottom: 24,
          opacity: 0.4,
        }}
      />

      <ShipmentBoard
        first={first}
        shared={needed(shared) ?? []}
        bookings={needed(booked) ?? []}
        toShip={recordOf<ToShip>(needed(toShip))}
        {...{ wanted, find, module, mot }}
        whole={mayOpenWholeRequest(me)}
      />
    </div>
  )
}
