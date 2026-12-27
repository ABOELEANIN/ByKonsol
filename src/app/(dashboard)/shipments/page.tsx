import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { needed } from '@/shared/lib/answers'
import Link from 'next/link'
import { SharedTable, ShipmentTable } from '@/features/shipments/list'
import { mayCreateShipments, recentShipments, shipmentsSharedWithMe } from '@/features/shipments/pages'

/** Purchasing, Sales and the managers create shipping requests; the others only see them */
async function createsShipments(supabase: Awaited<ReturnType<typeof createClient>>) {
  const [inbound, outbound] = await Promise.all([
    mayCreateShipments(supabase, 'PO'),
    mayCreateShipments(supabase, 'SO'),
  ])
  return inbound.data || outbound.data
}

const NewShipmentLink = ({ may }: { may: boolean | null }) =>
  may && (
    <Link
      href="/shipments/new"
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
      + NEW SHIPPING REQUEST
    </Link>
  )

export default async function ShipmentsPage() {
  const supabase = await createClient()
  const me = await getMe()
  const TENANT = me?.tenant_id || ''
  const [list, shared, mayCreate] = await Promise.all([
    recentShipments(supabase, TENANT),
    shipmentsSharedWithMe(supabase),
    createsShipments(supabase),
  ])
  const [shipments, sharedWithMe] = [needed(list), needed(shared)]
  const shown = shipments?.length ?? 0
  const total = list.count ?? shown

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
            {shipments && <>{`${total} RECORDS`}</>}
            {total > shown && <span>{` · The newest ${shown} are shown`}</span>}
          </div>
        </div>
        <NewShipmentLink may={mayCreate} />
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

      <ShipmentTable shipments={shipments} />
      {!!sharedWithMe?.length && <SharedTable shipments={sharedWithMe} />}
    </div>
  )
}
