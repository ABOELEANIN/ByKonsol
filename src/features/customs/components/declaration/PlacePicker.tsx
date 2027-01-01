import { useMemo } from 'react'
import { createClient } from '@/infra/supabase/client'
import { rowsOf, unread } from '@/shared/lib/answers'
import PortPicker, { type PortSearch } from '@/shared/ui/PortPicker'
import { cstPlaces } from '../../data/customs'
import { placeHint, type PlaceRow } from '../../lib/places'

/** Looks among the places for one purpose. The places of the organization stand first, also before anything is typed. */
const placesFor =
  (role: string): PortSearch =>
  async (q, limit) => {
    const answer = await cstPlaces(createClient(), { p_role: role, p_q: q, p_limit: limit })
    const list = rowsOf<PlaceRow>(answer.data).map(p => ({
      ...{ code: p.code, name: p.name, country: p.country, country_name: p.country_name || p.country },
      kind: placeHint(p),
    }))
    return { list, why: unread(answer) }
  }

export function PlacePicker({ role, value, onChange }: { role: string; value: string; onChange: (v: string) => void }) {
  const search = useMemo(() => placesFor(role), [role])
  return (
    <PortPicker
      value={value}
      onChange={onChange}
      search={search}
      placeholder="Search by name, code, country or customs office"
    />
  )
}
