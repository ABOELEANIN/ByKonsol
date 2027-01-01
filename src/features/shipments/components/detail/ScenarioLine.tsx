'use client'
// Why the goods of an export leave, when it is no normal sale of own goods (docs/adr/0099).
import { useRouter } from '@/shared/lib/nav'
import { useEffect, useMemo, useState } from 'react'
import { SCENARIOS, wordOf } from '@/features/customs/names'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { Select } from '@/shared/ui/kit'
import { saveScenario, shipmentScenario } from '../../data/shipments'
import { font } from './look'

type OfShipment = { may: boolean; code: string | null; choices: { code: string; confirmed: boolean }[] }
const SALE = 'Normal sale of own goods'
const small = { fontFamily: font, fontSize: 12, marginTop: 4 }

export function ScenarioLine({ shipmentId }: { shipmentId: string }) {
  const supabase = useMemo(() => createClient(), [])
  const router = useRouter()
  const [now, setNow] = useState<OfShipment | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    void shipmentScenario(supabase, shipmentId).then(got => {
      setError(got.error ? errorText(got.error) : '')
      setNow(recordOf<OfShipment>(got.data))
    })
  }, [supabase, shipmentId])
  async function choose(code: string) {
    const { data, error: refused } = await saveScenario(supabase, { p_shipment: shipmentId, p_scenario: code })
    setError(refused ? errorText(refused) : '')
    if (refused) return
    setNow(recordOf<OfShipment>(data))
    router.refresh()
  }
  if (!now) return error ? <span role="alert">{error}</span> : null
  const open = now.choices.find(c => c.code === now.code)?.confirmed === false
  return (
    <div>
      {now.may ? (
        <Select
          aria-label="EXPORT SCENARIO"
          value={now.code ?? ''}
          onChange={code => void choose(code)}
          options={[{ value: '', label: SALE }, ...SCENARIOS.filter(s => now.choices.some(c => c.code === s.value))]}
        />
      ) : (
        <span>{now.code ? wordOf(SCENARIOS, now.code) : SALE}</span>
      )}
      {open && (
        <div role="status" style={{ ...small, color: 'var(--byk-dim)' }}>
          The customs broker still has to confirm that this matches the official procedure.
        </div>
      )}
      {error && (
        <div role="alert" style={{ ...small, color: '#EF4444' }}>
          {error}
        </div>
      )}
    </div>
  )
}
