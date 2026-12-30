'use client'
import { useRef } from 'react'
import { createClient } from '@/infra/supabase/client'
import { saveStatusDates } from '../../data/shipments'
import { statusDatesForm, statusDatesToSave, type StatusDate, type StatusDatesForm } from '../../lib/statusDates'
import { EditCard } from './EditCard'
import { box, Field, grid, Moment } from './fields'

/** The dates that lead to the status of a shipment on My MAP. Which ones they are is set in Settings, SHIPMENT STATUS SETTINGS. */
export default function StatusDatesCard({ shipmentId, dates }: { shipmentId: string; dates: StatusDate[] | null }) {
  /** What the boxes were filled from */
  const from = useRef<StatusDate[]>([])
  if (!dates?.length) return null
  return (
    <EditCard<StatusDate[], StatusDatesForm>
      id="shipment-status-dates"
      title="DATES OF THE STATUS"
      note="The status on My MAP follows from these dates. Departure and arrival are changed in STEP 4, THE JOURNEY. A completed shipment stays Delivered."
      first={dates}
      formOf={saved => {
        from.current = saved
        return statusDatesForm(saved)
      }}
      view={saved => (
        <div className="byk-kpi" style={grid}>
          {saved.map(d => (
            <Field shown key={d.code} label={d.name}>
              <Moment at={d.at} />
            </Field>
          ))}
        </div>
      )}
      boxes={(form, set) => (
        <div style={grid}>
          {from.current.map(d => (
            <Field key={d.code} label={d.name}>
              <input
                type="datetime-local"
                style={box}
                value={form[d.code] ?? ''}
                onChange={e => set(d.code, e.target.value)}
              />
            </Field>
          ))}
        </div>
      )}
      save={form =>
        saveStatusDates(createClient(), { p_shipment: shipmentId, p_data: statusDatesToSave(from.current, form) })
      }
    />
  )
}
