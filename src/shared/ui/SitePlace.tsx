'use client'
// The place of a site (docs/adr/0072): a UN/LOCODE, or a location of the list LOCATIONS & SITES, which can be added here.
import { useCallback, useMemo, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { placeNew, placeSearch } from '@/shared/data/places'
import { rowsOf, unread } from '@/shared/lib/answers'
import { errorText } from '@/shared/lib/format'
import { Btn, C, Field, Input, exo } from '@/shared/ui/kit'
import PortPicker, { type PortSearch } from '@/shared/ui/PortPicker'

type Found = { place: string; code: string; name: string; country: string; country_name: string; kind: string }
type Location = { code: string; name: string; city: string; country: string; address: string; lat: string; lon: string }

const FIELDS: { key: keyof Location; label: string; required?: boolean }[] = [
  { key: 'code', label: 'LOCATION CODE', required: true },
  { key: 'name', label: 'NAME', required: true },
  { key: 'city', label: 'CITY', required: true },
  { key: 'country', label: 'COUNTRY CODE', required: true },
  { key: 'address', label: 'ADDRESS' },
  { key: 'lat', label: 'LATITUDE' },
  { key: 'lon', label: 'LONGITUDE' },
]

type NewProps = { tenant: string | null; country: string; onAdded: (place: string) => void; onClose: () => void }
function NewLocation({ tenant, country, onAdded, onClose }: NewProps) {
  const [f, setF] = useState<Location>({ code: '', name: '', city: '', country, address: '', lat: '', lon: '' })
  const [busy, setBusy] = useState(false)
  const [why, setWhy] = useState('')
  const add = async () => {
    setBusy(true)
    const { data, error } = await placeNew(createClient(), { p_tenant: tenant as string, p: f })
    setBusy(false)
    if (error) setWhy(errorText(error))
    else onAdded(String(data))
  }
  return (
    <div
      role="group"
      aria-label="NEW LOCATION"
      style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: 12, marginTop: 8 }}
    >
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
        {FIELDS.map(({ key, label, required }) => (
          <Field key={key} label={label} required={required}>
            <Input
              value={f[key]}
              maxLength={key === 'country' ? 2 : key === 'code' ? 40 : undefined}
              onChange={e => {
                const typed = e.target.value
                setF({ ...f, [key]: key === 'code' || key === 'country' ? typed.toUpperCase() : typed })
              }}
            />
          </Field>
        ))}
      </div>
      {why && (
        <div role="alert" style={{ color: C.red, fontFamily: exo, fontSize: 13, marginTop: 8 }}>
          {why}
        </div>
      )}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 10 }}>
        <Btn small variant="ghost" color={C.sec} onClick={onClose}>
          CANCEL
        </Btn>
        <Btn small disabled={busy || FIELDS.some(x => x.required && !f[x.key].trim())} onClick={add}>
          ADD LOCATION
        </Btn>
      </div>
    </div>
  )
}

type Props = {
  /** The organization the site belongs to, or that keeps it on its list; empty: the own one */
  tenant: string | null
  /** Two letters; only places of this country are offered */
  country?: string | null
  /** UNL:<UN/LOCODE> or LOC:<organization>:<location code> */
  value: string
  /** Code and name of the place it has now: a location of another organization is in no list here */
  name?: string | null
  /** Only UN/LOCODE: for people who cannot see the locations of the organization */
  codesOnly?: boolean
  onChange: (place: string) => void
}
export function SitePlace({ tenant, country, value, name, codesOnly, onChange }: Props) {
  const db = useMemo(() => createClient(), [])
  const [adding, setAdding] = useState(false)
  const [now] = useState({ place: value, name })
  const within = country?.length === 2 ? country : undefined
  const search: PortSearch = useCallback(
    async (q, limit) => {
      if (now.name && q === now.place)
        return { list: [{ code: q, shown: now.name, name: '', country: '', country_name: '', kind: '' }], why: '' }
      const answer = await placeSearch(db, {
        p_tenant: tenant as string,
        p_q: q,
        p_country: within,
        p_limit: limit,
      })
      const found = rowsOf<Found>(answer.data).filter(p => !codesOnly || p.place.startsWith('UNL:'))
      const list = found.map(p => ({ ...p, code: p.place, shown: p.code }))
      return { list, why: unread(answer) || 'No matching place. Type a UN/LOCODE or a city, or add a location.' }
    },
    [db, tenant, within, now, codesOnly],
  )
  return (
    <div>
      <PortPicker value={value} onChange={onChange} search={search} placeholder="UN/LOCODE, city or location" />
      {adding ? (
        <NewLocation
          tenant={tenant}
          country={within || ''}
          onClose={() => setAdding(false)}
          onAdded={place => {
            setAdding(false)
            onChange(place)
          }}
        />
      ) : (
        !value &&
        !codesOnly && (
          <div style={{ marginTop: 6 }}>
            <Btn small variant="ghost" color={C.blue} onClick={() => setAdding(true)}>
              + NEW LOCATION
            </Btn>
          </div>
        )
      )}
    </div>
  )
}
