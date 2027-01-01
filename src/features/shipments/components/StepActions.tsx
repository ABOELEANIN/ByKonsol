'use client'
import type { Enums } from '@/infra/supabase/database.types'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { setStepStatus } from '../data/shipments'
import { useRouter } from '@/shared/lib/nav'
import { errorText } from '@/shared/lib/format'

export default function StepActions({
  step,
  canSkip,
}: {
  step: { id: string; status: string; step_name?: string }
  /** Only without a workflow: a workflow decides itself which steps are skipped. */
  canSkip: boolean
}) {
  const router = useRouter()
  const [loading, setLoading] = useState('')
  const [error, setError] = useState('')

  async function updateStep(status: Enums<'step_status'>) {
    setLoading(status)
    const supabase = createClient()
    const { error: e } = await setStepStatus(supabase, step.id, status)
    setError(e ? errorText(e) : '')
    if (!e) router.refresh()
    setLoading('')
  }

  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexShrink: 0 }}>
      {step.status === 'PENDING' && (
        <button
          onClick={() => updateStep('IN_PROGRESS')}
          disabled={!!loading}
          style={{
            background: 'rgba(18,154,241,0.1)',
            color: '#129AF1',
            border: '1px solid rgba(18,154,241,0.3)',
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
      {canSkip && (step.status === 'PENDING' || step.status === 'IN_PROGRESS') && (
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
      {error && (
        <span role="alert" style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: '#FB7185' }}>
          {error}
        </span>
      )}
    </div>
  )
}
