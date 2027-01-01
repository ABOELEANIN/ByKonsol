'use client'
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { whyNot } from '@/shared/lib/answers'
import { useToast } from '@/shared/ui/kit'
import { selectQuotation as saveSelection } from '../data/quotations'
import { useRouter } from '@/shared/lib/nav'

export default function RateComparisonActions({
  quotationId,
  shipmentId,
  isSelected,
}: {
  quotationId: string
  shipmentId: string
  isSelected: boolean
}) {
  const [loading, setLoading] = useState(false)
  const router = useRouter()
  const { flash, node: toast } = useToast()

  async function selectQuotation() {
    setLoading(true)
    const supabase = createClient()
    const refused = whyNot(await saveSelection(supabase, shipmentId, quotationId))
    if (refused) flash(refused, false)
    else router.refresh()
    setLoading(false)
  }

  if (isSelected) {
    return (
      <span
        style={{
          background: 'rgba(34,197,94,0.15)',
          color: '#22C55E',
          borderRadius: 5,
          padding: '5px 12px',
          fontFamily: "'Poppins',sans-serif",
          fontWeight: 700,
          fontSize: 12,
          letterSpacing: '0.03em',
          border: '1px solid #22C55E',
        }}
      >
        ✓ SELECTED
      </span>
    )
  }

  return (
    <>
      <button
        onClick={selectQuotation}
        disabled={loading}
        style={{
          background: 'transparent',
          border: '1px solid #4754E8',
          borderRadius: 5,
          color: '#4754E8',
          padding: '5px 12px',
          cursor: loading ? 'not-allowed' : 'pointer',
          fontFamily: "'Poppins',sans-serif",
          fontWeight: 700,
          fontSize: 12,
          letterSpacing: '0.03em',
          opacity: loading ? 0.6 : 1,
        }}
      >
        {loading ? '...' : 'SELECT'}
      </button>
      {toast}
    </>
  )
}
