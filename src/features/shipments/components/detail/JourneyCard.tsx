'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { errorText } from '@/shared/lib/format'
import { CollapseCard } from '@/shared/ui/Collapse'
import { Btn } from '@/shared/ui/kit'
import PortPicker from '@/shared/ui/PortPicker'
import { saveJourney } from '../../data/shipments'
import { formOf, MODES, modeOf, toSave, type Journey, type JourneyForm } from '../../lib/journey'
import { font } from './look'

const box: React.CSSProperties = {
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  borderRadius: 6,
  padding: '10px 12px',
  color: 'var(--byk-text)',
  fontFamily: font,
  fontSize: 14,
  width: '100%',
  boxSizing: 'border-box',
}
const grid: React.CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
  gap: '14px 20px',
}
const DATE_BOXES = [
  ['etd', 'PLANNED DEPARTURE'],
  ['atd', 'ACTUAL DEPARTURE'],
  ['eta', 'PLANNED ARRIVAL'],
  ['ata', 'ACTUAL ARRIVAL'],
] as const

function Field({ label, children, shown }: { label: string; children: React.ReactNode; shown?: boolean }) {
  const Tag = shown ? 'div' : 'label'
  return (
    <Tag style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
      <span style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}>{label}</span>
      {children}
    </Tag>
  )
}
function Shown({ value, words }: { value: string; words?: boolean }) {
  return (
    <span translate={words ? undefined : 'no'} style={{ fontFamily: font, fontSize: 14, color: 'var(--byk-text)' }}>
      {value || '—'}
    </span>
  )
}
const when = (at: string | null) =>
  at
    ? new Date(at).toLocaleString(document.documentElement.lang || 'en', { dateStyle: 'medium', timeStyle: 'short' })
    : ''

/** What is saved now. */
function JourneyView({ j }: { j: Journey }) {
  const mode = MODES.find(([k]) => k === modeOf(j.mode))
  // dates in the reader's own time and language: the server knows neither, so they come once the page is open
  const [here, setHere] = useState(false)
  useEffect(() => setHere(true), [])
  return (
    <div style={grid}>
      <Field shown label="HOW IT TRAVELS">
        <Shown value={mode ? mode[1] : ''} words />
      </Field>
      <Field shown label="SHIP OR FLIGHT">
        <Shown value={[j.vessel, j.voyage].filter(Boolean).join(' · ')} />
      </Field>
      <Field shown label="PORT OF LOADING">
        <Shown value={j.from || ''} />
      </Field>
      <Field shown label="PORT OF DISCHARGE">
        <Shown value={j.to || ''} />
      </Field>
      {DATE_BOXES.map(([k, label]) => (
        <Field shown key={k} label={label}>
          <Shown value={here ? when(j[k]) : ''} />
        </Field>
      ))}
    </div>
  )
}

function JourneyBoxes({ f, set }: { f: JourneyForm; set: (k: keyof JourneyForm, v: string) => void }) {
  return (
    <div style={grid}>
      <Field label="HOW IT TRAVELS">
        <select style={box} value={f.mode} onChange={e => set('mode', e.target.value)}>
          <option value="">—</option>
          {MODES.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="SHIP OR FLIGHT">
        <input style={box} maxLength={200} value={f.vessel} onChange={e => set('vessel', e.target.value)} />
      </Field>
      <Field label="VOYAGE NUMBER">
        <input style={box} maxLength={200} value={f.voyage} onChange={e => set('voyage', e.target.value)} />
      </Field>
      <Field label="PORT OF LOADING">
        <PortPicker value={f.from} onChange={v => set('from', v)} />
      </Field>
      <Field label="PORT OF DISCHARGE">
        <PortPicker value={f.to} onChange={v => set('to', v)} />
      </Field>
      {DATE_BOXES.map(([k, label]) => (
        <Field key={k} label={label}>
          <input type="datetime-local" style={box} value={f[k]} onChange={e => set(k, e.target.value)} />
        </Field>
      ))}
    </div>
  )
}

/** Ship or flight, ports and dates of a shipment. My MAP shows the shipment from these. */
export default function JourneyCard({ shipmentId, journey }: { shipmentId: string; journey: Journey | null }) {
  const router = useRouter()
  const [saved, setSaved] = useState(journey)
  const [form, setForm] = useState<JourneyForm | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  if (!saved) return null

  async function save() {
    if (!form) return
    setBusy(true)
    setError('')
    const { data, error: err } = await saveJourney(createClient(), { p_shipment: shipmentId, p_data: toSave(form) })
    setBusy(false)
    if (err) {
      setError(err.code === '42501' ? 'You cannot change this shipment' : errorText(err))
      return
    }
    setSaved(data as Journey)
    setForm(null)
    router.refresh()
  }

  return (
    <CollapseCard
      id="shipment-journey"
      style={{ borderLeft: '3px solid #0EA5E9', padding: '20px 24px', marginBottom: 20 }}
      headerStyle={{ marginBottom: 14 }}
      header={
        <div
          style={{ fontFamily: font, fontWeight: 700, fontSize: 13, color: 'var(--byk-text)', letterSpacing: '0.03em' }}
        >
          JOURNEY
        </div>
      }
    >
      {form ? <JourneyBoxes f={form} set={(k, v) => setForm({ ...form, [k]: v })} /> : <JourneyView j={saved} />}
      <div style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)', margin: '14px 0 12px' }}>
        My MAP shows this shipment from its ports and dates.
      </div>
      {error && (
        <div role="alert" style={{ fontFamily: font, fontSize: 13, color: '#EF4444', marginBottom: 12 }}>
          {error}
        </div>
      )}
      <div style={{ display: 'flex', gap: 10 }}>
        {form ? (
          <>
            <Btn onClick={save} disabled={busy}>
              {busy ? 'SAVING…' : 'SAVE'}
            </Btn>
            <Btn variant="ghost" onClick={() => setForm(null)} disabled={busy}>
              CANCEL
            </Btn>
          </>
        ) : (
          <Btn variant="ghost" onClick={() => setForm(formOf(saved))}>
            EDIT
          </Btn>
        )}
      </div>
    </CollapseCard>
  )
}
