'use client'
import { useMemo } from 'react'
import PortPicker, { type PortSearch } from '@/shared/ui/PortPicker'
import { Btn, C, exo, Field, Input } from '@/shared/ui/kit'
import { Hint, Tick, Value } from '@/shared/ui/register'
import { rowsOf, unread } from '@/shared/lib/answers'
import { createClient } from '@/infra/supabase/client'
import { cstPlaces } from '../../data/customs'
import { dt } from '../../lib/customs'
import type { Dec, PlaceChange } from '../../lib/customs'
import { isExport } from '../../lib/declaration'
import { filedAtPort, isNeeded, needsReason, placeHint, portOfGoods, purpose, ROLES } from '../../lib/places'
import type { PlaceRow } from '../../lib/places'
import type { Part } from './DeclarationHead'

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

/** Goods that leave again: the imports they came in with */
function Originals({ m, dec, set }: Part) {
  const chosen = dec.original_ids || []
  const imports = (m.home?.declarations || []).filter(d => d.decl_type !== 'ECD' && d.status !== 'CANCELLED')
  const add = (id: string) => id && set({ original_ids: [...chosen, id] })
  const name = (id: string) => imports.find(d => d.id === id)?.declaration_no || 'DRAFT'
  return (
    <Field label="ORIGINAL IMPORT DECLARATIONS" required>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        {chosen.map(id => (
          <Btn key={id} small variant="ghost" onClick={() => set({ original_ids: chosen.filter(x => x !== id) })}>
            <Value>{name(id)} ×</Value>
          </Btn>
        ))}
        <select
          aria-label="Add an original import"
          value=""
          onChange={e => add(e.target.value)}
          style={{
            ...{ background: C.bg, color: C.text, border: `1px solid ${C.border}` },
            borderRadius: 6,
            padding: 8,
          }}
        >
          <option value="">Choose an import</option>
          {imports
            .filter(d => !chosen.includes(d.id))
            .map(d => (
              <option key={d.id} value={d.id}>
                {`${d.declaration_no || 'DRAFT'} · ${d.customs_office || '—'} · ${d.discharge_place || '—'}`}
              </option>
            ))}
        </select>
      </div>
    </Field>
  )
}

function Changes({ rows }: { rows: PlaceChange[] }) {
  if (!rows.length) return null
  return (
    <details style={{ fontFamily: exo, fontSize: 12, color: C.muted, margin: '6px 0' }}>
      <summary style={{ cursor: 'pointer' }}>EARLIER PLACES</summary>
      {rows.map((c, i) => (
        <div key={i} translate="no" style={{ padding: '4px 0' }}>
          {[dt(c.at), c.place, `${c.old || '—'} → ${c.new || '—'}`, c.reason, c.by].filter(Boolean).join(' · ')}
        </div>
      ))}
    </details>
  )
}

/** Filed where the goods are loaded or discharged: offered as a copy, and only true when somebody says so */
function Confirm({ dec, set }: { dec: Dec; set: Part['set'] }) {
  const port = portOfGoods(dec)
  if (filedAtPort(dec))
    return (
      <Tick on={!!dec.filing_confirmed} set={filing_confirmed => set({ filing_confirmed })}>
        This declaration is really filed at the port of the goods
      </Tick>
    )
  if (dec.customs_office || !port) return null
  return (
    <Btn small variant="ghost" onClick={() => set({ customs_office: port, filing_confirmed: false })}>
      {isExport(dec) ? 'COPY THE PORT OF LOADING TO FILING' : 'COPY THE PORT OF DISCHARGE TO FILING'}
    </Btn>
  )
}

/** Where the declaration is filed, and where the goods are loaded and discharged: three places that are never mixed */
export function Places(part: Part) {
  const { dec, set } = part
  return (
    <div style={{ margin: '4px 0 12px' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        {ROLES.map(({ role, key, label }) => (
          <Field key={role} label={label} required={isNeeded(dec, role)}>
            <PlacePicker role={purpose(dec, role)} value={dec[key] || ''} onChange={v => set({ [key]: v })} />
          </Field>
        ))}
      </div>
      <div style={{ margin: '6px 0' }}>
        <Confirm dec={dec} set={set} />
      </div>
      {needsReason(dec) && (
        <Field label="WHY THE PLACE CHANGES" required>
          <Input value={dec.place_reason || ''} maxLength={500} onChange={e => set({ place_reason: e.target.value })} />
        </Field>
      )}
      {dec.regime === 'RE_EXPORT' && <Originals {...part} />}
      <Changes rows={dec.place_changes || []} />
      <Hint>
        The port of filing is the customs office that takes the declaration. It may be inland and is never taken from
        the other two places. For air, road and rail choose the airport, border crossing or station.
      </Hint>
    </div>
  )
}
