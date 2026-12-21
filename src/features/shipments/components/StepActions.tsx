'use client'
import type { Enums } from '@/infra/supabase/database.types'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { useRouter } from 'next/navigation'

export default function StepActions({
  step,
}: {
  step: { id: string; status: string; step_name?: string }
  shipmentId: string
}) {
  const router = useRouter()
  const [loading, setLoading] = useState('')

  async function updateStep(status: Enums<'step_status'>) {
    setLoading(status)
    const supabase = createClient()
    await supabase
      .from('shipment_steps')
      .update({
        status,
        ...(status === 'IN_PROGRESS' ? { started_at: new Date().toISOString() } : {}),
        ...(status === 'COMPLETED' ? { completed_at: new Date().toISOString() } : {}),
      })
      .eq('id', step.id)
    router.refresh()
    setLoading('')
  }

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
      {step.status === 'PENDING' && (
        <button
          onClick={() => updateStep('IN_PROGRESS')}
          disabled={!!loading}
          style={{
            background: 'rgba(56,189,248,0.1)',
            color: '#38BDF8',
            border: '1px solid rgba(56,189,248,0.3)',
            borderRadius: 5,
            padding: '4px 11px',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            letterSpacing: '0.03em',
            cursor: 'pointer',
          }}
        >
          {loading === 'IN_PROGRESS' ? '…' : 'START'}
        </button>
      )}
      {step.status === 'IN_PROGRESS' && (
        <button
          onClick={() => updateStep('COMPLETED')}
          disabled={!!loading}
          style={{
            background: 'rgba(34,197,94,0.1)',
            color: '#22C55E',
            border: '1px solid rgba(34,197,94,0.3)',
            borderRadius: 5,
            padding: '4px 11px',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            letterSpacing: '0.03em',
            cursor: 'pointer',
          }}
        >
          {loading === 'COMPLETED' ? '…' : 'DONE'}
        </button>
      )}
      {(step.status === 'PENDING' || step.status === 'IN_PROGRESS') && (
        <button
          onClick={() => updateStep('SKIPPED')}
          disabled={!!loading}
          style={{
            background: 'transparent',
            color: 'var(--byk-dim)',
            border: '1px solid var(--byk-border)',
            borderRadius: 5,
            padding: '4px 11px',
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            letterSpacing: '0.03em',
            cursor: 'pointer',
          }}
        >
          SKIP
        </button>
      )}
    </div>
  )
}
