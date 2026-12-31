'use client'
// In which capacity the organization imports or exports the goods of this shipment (docs/adr/0083).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useCompanyLists } from '@/features/company/profile'
import { createClient } from '@/infra/supabase/client'
import { recordOf } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { dayText } from '@/shared/lib/when'
import { Select } from '@/shared/ui/kit'
import { saveCapacity, shipmentCapacity } from '../../data/shipments'
import { font } from './look'

type Lack = { register: 'IMPORTERS' | 'EXPORTERS'; until: string | null }
type OfShipment = { may: boolean; code: string | null; choices: string[]; registers: Lack[] }

/** What the registers of the organization lack for this capacity: a reminder, it stops nothing */
const lackText = ({ register, until }: Lack) => {
  if (until) return `The entry in the register expired on ${dayText(until)}.`
  return register === 'IMPORTERS'
    ? 'The company profile has no number of the importers register.'
    : 'The company profile has no number of the exporters register.'
}
const small = { fontFamily: font, fontSize: 12, marginTop: 4 }

export function CapacityLine({ shipmentId }: { shipmentId: string }) {
  const supabase = useMemo(() => createClient(), [])
  const { capacities } = useCompanyLists()
  const [now, setNow] = useState<OfShipment | null>(null)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    const got = await shipmentCapacity(supabase, shipmentId)
    setError(got.error ? errorText(got.error) : '')
    setNow(recordOf<OfShipment>(got.data))
  }, [supabase, shipmentId])
  useEffect(() => {
    void load()
  }, [load])
  async function choose(code: string) {
    const { data, error: refused } = await saveCapacity(supabase, { p_shipment: shipmentId, p_capacity: code })
    setError(refused ? errorText(refused) : '')
    if (!refused) setNow(recordOf<OfShipment>(data))
  }
  if (!now) return error ? <span role="alert">{error}</span> : null
  const nameOf = (code: string) => `${code} · ${capacities.find(c => c.code === code)?.name ?? ''}`
  return (
    <div>
      {now.may ? (
        <Select
          aria-label="TRADE CAPACITY"
          value={now.code ?? ''}
          onChange={code => void choose(code)}
          options={[{ value: '', label: 'Not chosen yet' }, ...now.choices.map(c => ({ value: c, label: nameOf(c) }))]}
        />
      ) : (
        <span translate="no">{now.code ? nameOf(now.code) : '—'}</span>
      )}
      {now.registers.map(r => (
        <div key={r.register} role="status" style={{ ...small, color: '#F97316' }}>
          {lackText(r)}
        </div>
      ))}
      {error && (
        <div role="alert" style={{ ...small, color: '#EF4444' }}>
          {error}
        </div>
      )}
    </div>
  )
}
