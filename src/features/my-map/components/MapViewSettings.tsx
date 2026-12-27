'use client'
// Settings > MY MAP SETTINGS, the part of the Portal Super Admin: how near the globe and the close-up look, for everyone.
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createClient } from '@/infra/supabase/client'
import { unread } from '@/shared/lib/answers'
import { Btn, C, errMsg, Field, Input, useToast } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { mapView, mapViewSave } from '../data/map'
import { allowed, changed, LIMITS, settingsOf, STANDARD, type ViewKey, type ViewSettings } from '../lib/viewSettings'

type Row = [key: ViewKey, label: string]
const GROUPS: { title: string; help: string; rows: Row[] }[] = [
  {
    title: 'GLOBE',
    help: 'How far one press of + and - goes, and how high the globe stays over what was picked.',
    rows: [
      ['zoom_in', 'PLUS BUTTON, PERCENT CLOSER'],
      ['zoom_out', 'MINUS BUTTON, PERCENT FARTHER'],
      ['way_km', 'SHIPMENT ON THE WAY, KM'],
      ['place_km', 'SHIPMENT AT A PLACE, KM'],
    ],
  },
  {
    title: 'CLOSE-UP',
    help: 'The view level at which a close-up opens. A smaller number is nearer.',
    rows: [
      ['ship', 'SHIPS'],
      ['plane', 'PLANES'],
      ['truck', 'TRUCKS'],
      ['port', 'SEA PORTS'],
      ['airport', 'AIRPORTS'],
      ['customs', 'CUSTOMS AND BORDERS'],
      ['site', 'WAREHOUSES AND OTHER SITES'],
      ['cargo', 'A CLICK ON CARGO'],
    ],
  },
]
const KEYS = Object.keys(STANDARD) as ViewKey[]

type Typed = Record<ViewKey, string>
const typedOf = (all: ViewSettings) => Object.fromEntries(KEYS.map(key => [key, String(all[key])])) as Typed
const numbersOf = (typed: Typed) => Object.fromEntries(KEYS.map(key => [key, Number(typed[key])])) as ViewSettings

const line = '1px solid var(--byk-border)'
const small: CSSProperties = { fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)' }
const title: CSSProperties = { ...small, color: 'var(--byk-text)', fontWeight: 600, letterSpacing: '0.03em' }
const grid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))',
  gap: 12,
  alignItems: 'end',
  marginTop: 10,
}

type NumberProps = { row: Row; value: string; set: (key: ViewKey, value: string) => void }
function NumberField({ row: [key, label], value, set }: NumberProps) {
  const [least, most] = LIMITS[key]
  const wrong = !allowed(key, Number(value))
  return (
    <Field label={label}>
      <Input
        type="number"
        name={key}
        min={least}
        max={most}
        step="any"
        value={value}
        aria-invalid={wrong}
        style={wrong ? { borderColor: C.red } : undefined}
        onChange={e => set(key, e.target.value)}
      />
      <span style={{ ...small, display: 'block', marginTop: 4, color: wrong ? C.red : 'var(--byk-dim)' }}>
        {least} – {most}
      </span>
    </Field>
  )
}

export function MapViewSettings() {
  const supabase = useMemo(() => createClient(), [])
  const { flash, node } = useToast()
  const [typed, setTyped] = useState<Typed | null>(null)
  const [why, setWhy] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const answer = await mapView(supabase)
    setWhy(unread(answer))
    if (!answer.error) setTyped(typedOf(settingsOf(answer.data)))
  }, [supabase])
  useEffect(() => {
    load()
  }, [load])
  if (!typed) return why ? <NoAnswer why={why} again={load} /> : null

  const all = numbersOf(typed)
  const ready = KEYS.every(key => allowed(key, all[key]))
  async function save() {
    setBusy(true)
    const { data, error } = await mapViewSave(supabase, changed(all))
    setBusy(false)
    if (error) return flash(errMsg(error), false)
    setTyped(typedOf(settingsOf(data)))
    flash('Saved')
  }

  return (
    <div style={{ borderTop: line }}>
      <div style={{ ...small, padding: '12px 20px 0' }}>
        These numbers count for everyone who uses My MAP. Only the Portal Super Admin can change them.
      </div>
      {GROUPS.map(group => (
        <section key={group.title} style={{ padding: '14px 20px 4px' }}>
          <h3 style={{ ...title, margin: 0 }}>{group.title}</h3>
          <div style={small}>{group.help}</div>
          <div style={grid}>
            {group.rows.map(row => (
              <NumberField
                key={row[0]}
                row={row}
                value={typed[row[0]]}
                set={(key, value) => setTyped({ ...typed, [key]: value })}
              />
            ))}
          </div>
        </section>
      ))}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, padding: '14px 20px' }}>
        <Btn onClick={save} disabled={busy || !ready}>
          SAVE
        </Btn>
        <Btn variant="ghost" onClick={() => setTyped(typedOf(STANDARD))} disabled={busy}>
          STANDARD NUMBERS
        </Btn>
      </div>
      {node}
    </div>
  )
}
