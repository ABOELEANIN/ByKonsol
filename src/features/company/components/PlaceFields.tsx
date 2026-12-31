'use client'
import { useState } from 'react'
import { PARTY_AREAS, regimeLabel } from '@/shared/lib/customsRegime'
import { Btn, Field, Input, Select } from '@/shared/ui/kit'
import { inZone, placeGiven, placeOf, samePlace, withArea, type Place } from '../lib/place'

const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 12 }
type Props = { place: Place; set: (place: Place) => void; required?: boolean; none?: string }

/** The area, and the name of the zone when it is one. `none`: the area may stay empty, and what that means. */
export function AreaFields({ place, set, required, none }: Props) {
  const areas = PARTY_AREAS.map(a => ({ value: a.value, label: a.label }))
  return (
    <div style={grid}>
      <Field label="MAINLAND OR ZONE" required={required}>
        <Select
          value={place.area}
          placeholder={none ? undefined : '— select —'}
          options={none ? [{ value: '', label: none }, ...areas] : areas}
          onChange={area => set(withArea(place, area))}
        />
      </Field>
      {inZone(place.area) && (
        <Field label="NAME OF THE ZONE" required>
          <Input value={place.zone} maxLength={200} onChange={e => set({ ...place, zone: e.target.value })} />
        </Field>
      )}
    </div>
  )
}

type EditorProps = {
  saved: { area: string | null; zone: string | null }
  may: boolean
  busy: boolean
  /** What an empty area means */
  none: string
  /** The area may be taken away again */
  optional?: boolean
  save: (place: Place) => void
}
/** The place of an organization or a site, to read or to change */
export function PlaceEditor({ saved, may, busy, none, optional, save }: EditorProps) {
  const was = placeOf(saved)
  const [place, set] = useState(was)
  if (!may)
    return (
      <div style={{ fontSize: 13, color: 'var(--byk-text)' }}>
        <span>{was.area ? regimeLabel(was.area) : none}</span>
        {was.zone && <span translate="no">{` · ${was.zone}`}</span>}
      </div>
    )
  const ready = placeGiven(place) || (optional && !place.area)
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <AreaFields {...{ place, set }} none={optional || !was.area ? none : undefined} />
      {!samePlace(place, was) && (
        <div>
          <Btn small disabled={busy || !ready} onClick={() => save(place)}>
            SAVE
          </Btn>
        </div>
      )}
    </div>
  )
}
