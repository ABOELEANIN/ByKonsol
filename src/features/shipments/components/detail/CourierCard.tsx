'use client'
import { COURIERS, courierOf, ParcelStatus, trackingPage } from '@/features/intel/tracking'
import { createClient } from '@/infra/supabase/client'
import { saveCourier } from '../../data/shipments'
import { EditCard } from './EditCard'
import { box, Field, grid, Shown } from './fields'

/** Courier and tracking number of a shipment (public.fn_shipment_courier) */
export type CourierOf = { courier: string | null; number: string | null }
type Form = { courier: string; number: string }

function CourierView({ saved, live }: { saved: CourierOf; live: boolean }) {
  const { courier, number } = saved
  return (
    <>
      <div className="byk-kpi" style={grid}>
        <Field shown label="COURIER">
          <Shown value={courierOf(courier)?.name ?? ''} words={courier === 'OTHER'} />
        </Field>
        <Field shown label="TRACKING NUMBER">
          <Shown value={number ?? ''} />
        </Field>
        {courier && number && (
          <Field shown label="TRACKING PAGE">
            <a
              href={trackingPage(courier, number)}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--byk-text)', fontSize: 14, fontWeight: 700 }}
            >
              TRACK
            </a>
          </Field>
        )}
      </div>
      {live && courier && number && <ParcelStatus key={`${courier}${number}`} courier={courier} number={number} />}
    </>
  )
}

/** Which courier carries the parcel or the papers, and its number. */
export default function CourierCard(p: { shipmentId: string; courier: CourierOf | null; live: boolean }) {
  if (!p.courier) return null
  return (
    <EditCard<CourierOf, Form>
      id="shipment-courier"
      title="COURIER"
      note="For goods or original documents sent by courier."
      first={p.courier}
      formOf={s => ({ courier: s.courier ?? '', number: s.number ?? '' })}
      view={s => <CourierView saved={s} live={p.live} />}
      boxes={(f, set) => (
        <div style={grid}>
          <Field label="COURIER">
            <select style={box} value={f.courier} onChange={e => set('courier', e.target.value)}>
              <option value="">—</option>
              {COURIERS.map(c => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="TRACKING NUMBER">
            <input style={box} maxLength={60} value={f.number} onChange={e => set('number', e.target.value)} />
          </Field>
        </div>
      )}
      save={f => saveCourier(createClient(), { p_shipment: p.shipmentId, p_data: f })}
    />
  )
}
