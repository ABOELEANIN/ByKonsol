'use client'
import { createClient } from '@/infra/supabase/client'
import { loadLabel, loadRule, loadsOf } from '@/shared/lib/loadTypes'
import { LoadSign } from '@/shared/ui/LoadSign'
import PortPicker from '@/shared/ui/PortPicker'
import { saveJourney } from '../../data/shipments'
import { formOf, loadFor, MODES, modeOf, toSave, viaList, type Journey, type JourneyForm } from '../../lib/journey'
import { EditCard } from './EditCard'
import { box, Field, grid, Moment, Shown } from './fields'

const DATE_BOXES = [
  ['etd', 'PLANNED DEPARTURE'],
  ['atd', 'ACTUAL DEPARTURE'],
  ['eta', 'PLANNED ARRIVAL'],
  ['ata', 'ACTUAL ARRIVAL'],
] as const

/** The picture of the load type and what it means, in one sentence */
const LoadRule = ({ load }: { load: string }) => (
  <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
    <LoadSign load={load} size={40} />
    <span style={{ fontSize: 12, lineHeight: 1.4, color: 'var(--byk-dim)' }}>{loadRule(load)}</span>
  </span>
)

/** Full or shared container or truck; nothing to choose by air */
function LoadBox({ mode, load, set }: { mode: string; load: string; set: (load: string) => void }) {
  const choices = loadsOf(mode)
  if (!choices.length) return null
  const chosen = loadFor(mode, load)
  return (
    <Field label="LOAD TYPE">
      <select style={box} value={chosen} onChange={e => set(e.target.value)}>
        <option value="">—</option>
        {choices.map(t => (
          <option key={t.code} value={t.code}>
            {t.label}
          </option>
        ))}
      </select>
      {chosen && <LoadRule load={chosen} />}
    </Field>
  )
}

/** What is saved now. */
function JourneyView({ j }: { j: Journey }) {
  const mode = MODES.find(([k]) => k === modeOf(j.mode))
  return (
    <div className="byk-kpi" style={grid}>
      <Field shown label="HOW IT TRAVELS">
        <Shown value={mode ? mode[1] : ''} words />
      </Field>
      {j.load && (
        <Field shown label="LOAD TYPE">
          <Shown value={loadLabel(j.load)} words />
          <LoadRule load={j.load} />
        </Field>
      )}
      <Field shown label="SHIP OR FLIGHT">
        <Shown value={[j.vessel, j.voyage].filter(Boolean).join(' · ')} />
      </Field>
      <Field shown label="PORT OF LOADING">
        <Shown value={j.from || ''} />
      </Field>
      <Field shown label="PORT OF DISCHARGE">
        <Shown value={j.to || ''} />
      </Field>
      {j.via && (
        <Field shown label="PORTS IN BETWEEN">
          <Shown value={viaList(j.via).join(' · ')} />
        </Field>
      )}
      {DATE_BOXES.map(([k, label]) => (
        <Field shown key={k} label={label}>
          <Moment at={j[k]} />
        </Field>
      ))}
    </div>
  )
}

/** The ports where the goods change ship, in the order of the journey */
function ViaBoxes({ via, set }: { via: string; set: (via: string) => void }) {
  const ports = viaList(via)
  return (
    <>
      {ports.map((code, i) => (
        <Field key={`${i}-${code}`} label={`PORT IN BETWEEN ${i + 1}`}>
          <PortPicker value={code} onChange={v => set(ports.map((p, x) => (x === i ? v : p)).join(','))} />
        </Field>
      ))}
      {ports.length < 8 && (
        <Field key={`next-${ports.length}`} label="ADD A PORT IN BETWEEN">
          <PortPicker value="" onChange={v => set([...ports, v].join(','))} />
        </Field>
      )}
    </>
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
      <LoadBox mode={f.mode} load={f.load} set={v => set('load', v)} />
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
      <ViaBoxes via={f.via} set={v => set('via', v)} />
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
  if (!journey) return null
  return (
    <EditCard<Journey, JourneyForm>
      id="shipment-journey"
      title="JOURNEY"
      note="My MAP shows this shipment from its ports and dates."
      first={journey}
      formOf={formOf}
      view={j => <JourneyView j={j} />}
      boxes={(f, set) => <JourneyBoxes f={f} set={set} />}
      save={f => saveJourney(createClient(), { p_shipment: shipmentId, p_data: toSave(f) })}
    />
  )
}
