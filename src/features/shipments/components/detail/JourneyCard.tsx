'use client'
import dynamic from 'next/dynamic'
import { createClient } from '@/infra/supabase/client'
import { loadLabel } from '@/shared/lib/loadTypes'
import { saveJourney } from '../../data/shipments'
import { formOf, MODES, modeOf, toSave, viaList, type Journey, type JourneyForm } from '../../lib/journey'
import { EditCard } from './EditCard'
import { Field, grid, Moment, Shown } from './fields'
import { DATE_BOXES, LoadRule } from './journeyParts'

// the boxes, with the list of ports, come when somebody edits
const JourneyBoxes = dynamic(() => import('./JourneyBoxes').then(m => m.JourneyBoxes))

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
