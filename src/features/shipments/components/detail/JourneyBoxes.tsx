'use client'
import { loadsOf } from '@/shared/lib/loadTypes'
import PortPicker from '@/shared/ui/PortPicker'
import { loadFor, MODES, viaList, type JourneyForm } from '../../lib/journey'
import { box, Field, grid } from './fields'
import { DATE_BOXES, LoadRule } from './journeyParts'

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

/** The boxes to change the journey */
export function JourneyBoxes({ f, set }: { f: JourneyForm; set: (k: keyof JourneyForm, v: string) => void }) {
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
