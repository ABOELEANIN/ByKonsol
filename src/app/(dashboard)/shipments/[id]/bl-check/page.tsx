import type { ComponentProps } from 'react'
import { notFound } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { BLCheckForm } from '@/features/shipments/blCheck'
import Link from '@/shared/lib/nav'
import { blCheckOf, shipmentView } from '@/features/shipments/pages'
import { found, needed, recordOf } from '@/shared/lib/answers'

export default async function BLCheckPage(props: { params: Promise<{ id: string }> }) {
  const params = await props.params
  const supabase = await createClient()
  const shipment = found(await shipmentView(supabase, params.id).maybeSingle())
  if (!shipment) notFound()
  const existing = needed(await blCheckOf(supabase, params.id))

  return (
    <div style={{ padding: '28px 32px', maxWidth: 800 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 20 }}>
        <Link
          href={`/shipments/${params.id}`}
          style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)', textDecoration: 'none' }}
        >
          ← SHIPMENT
        </Link>
        <span style={{ color: 'var(--byk-border)' }}>/</span>
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 900,
            fontSize: 18,
            color: '#129AF1',
            letterSpacing: '0.03em',
          }}
        >
          B/L CHECKER
        </div>
        {shipment?.reference && (
          <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-dim)' }}>
            {shipment.reference}
          </span>
        )}
      </div>
      <div
        style={{
          height: 1,
          background: 'linear-gradient(90deg,#129AF1,#4754E8,#8844F5)',
          marginBottom: 24,
          opacity: 0.4,
        }}
      />
      <BLCheckForm
        shipmentId={params.id}
        tenantId={shipment?.tenant_id ?? ''}
        existing={recordOf<NonNullable<ComponentProps<typeof BLCheckForm>['existing']>>(existing)}
      />
    </div>
  )
}
