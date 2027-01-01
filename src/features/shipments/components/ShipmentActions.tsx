'use client'
import type { Enums } from '@/infra/supabase/database.types'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { whyNot } from '@/shared/lib/answers'
import { useToast } from '@/shared/ui/kit'
import { setShipmentStatus } from '../data/shipments'
import { useRouter } from '@/shared/lib/nav'

type StepStatus = Enums<'step_status'>

// Match actual DB enum values
type Action = { label: string; next: StepStatus; color: string }
const CANCEL: Action[] = [{ label: 'CANCEL THE REQUEST', next: 'CANCELLED', color: '#FB7185' }]
const transitions: Record<string, Action[]> = {
  DRAFT: [{ label: 'ACTIVATE', next: 'IN_PROGRESS', color: '#129AF1' }],
  PENDING: [{ label: 'ACTIVATE', next: 'IN_PROGRESS', color: '#129AF1' }],
  IN_PROGRESS: [
    { label: 'PUT ON HOLD', next: 'ON_HOLD', color: '#FBBF24' },
    { label: 'CLOSE', next: 'COMPLETED', color: '#22C55E' },
  ],
  ON_HOLD: [
    { label: 'RESUME', next: 'IN_PROGRESS', color: '#129AF1' },
    { label: 'CANCEL', next: 'CANCELLED', color: '#FB7185' },
  ],
  COMPLETED: [],
  CANCELLED: [],
}

type Props = { shipmentId: string; currentStatus: string; request?: boolean }
export default function ShipmentActions({ shipmentId, currentStatus, request }: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState('')
  const [sure, setSure] = useState(false)
  const { flash, node: toast } = useToast()

  async function transition(next: StepStatus) {
    setLoading(next)
    const supabase = createClient()
    const refused = whyNot(await setShipmentStatus(supabase, shipmentId, next))
    if (refused) flash(refused, false)
    else router.refresh()
    setLoading('')
  }

  // a shipping request is finished by loading it on a shipment: until then it can only be cancelled
  const open = !!transitions[currentStatus]?.length
  const actions = request ? (open ? CANCEL : []) : (transitions[currentStatus] ?? [])
  if (!actions.length) return null

  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
      {actions.map(a => (
        <button
          key={a.next}
          onClick={() => (request && !sure ? setSure(true) : transition(a.next))}
          disabled={loading === a.next}
          style={{
            background: loading === a.next ? 'var(--byk-muted)' : `${a.color}18`,
            color: a.color,
            border: `1px solid ${a.color}44`,
            borderRadius: 6,
            padding: '8px 18px',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 12,
            letterSpacing: '0.03em',
            cursor: loading ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s',
          }}
        >
          {loading === a.next ? '…' : request && sure ? 'REALLY CANCEL IT?' : a.label}
        </button>
      ))}
      {toast}
    </div>
  )
}
