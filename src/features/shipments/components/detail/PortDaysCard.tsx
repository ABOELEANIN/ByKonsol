'use client'
import { createClient } from '@/infra/supabase/client'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { savePortDays } from '../../data/shipments'
import { portDaysForm, portDaysToSave, type PortDays, type PortDaysForm } from '../../lib/portDays'
import { EditCard } from './EditCard'
import { box, Field, grid, Moment, Shown } from './fields'

const LABEL = {
  free: 'FREE DAYS OF THE CONTAINER',
  day: 'DEMURRAGE PER DAY',
  cur: 'DEMURRAGE CURRENCY',
  back: 'EMPTY CONTAINER RETURNED',
  store_free: 'FREE STORAGE DAYS',
  store_day: 'STORAGE PER DAY',
  store_cur: 'STORAGE CURRENCY',
  out: 'LEFT THE PORT',
} as const
const ORDER = ['free', 'day', 'cur', 'back', 'store_free', 'store_day', 'store_cur', 'out'] as const
type Key = (typeof ORDER)[number]

const isDate = (k: Key): k is 'back' | 'out' => k === 'back' || k === 'out'
const isCurrency = (k: Key) => k === 'cur' || k === 'store_cur'

const View = ({ p }: { p: PortDays }) => (
  <div style={grid}>
    {ORDER.map(k => (
      <Field shown key={k} label={LABEL[k]}>
        {isDate(k) ? <Moment at={p[k]} /> : <Shown value={p[k] == null ? '' : String(p[k])} />}
      </Field>
    ))}
  </div>
)

function Box({ k, value, onChange }: { k: Key; value: string; onChange: (v: string) => void }) {
  if (isDate(k))
    return <input type="datetime-local" style={box} value={value} onChange={e => onChange(e.target.value)} />
  const days = k === 'free' || k === 'store_free'
  return (
    <input
      type="number"
      min={0}
      max={days ? 365 : undefined}
      step={days ? 1 : 'any'}
      style={box}
      value={value}
      onChange={e => onChange(e.target.value)}
    />
  )
}

const Boxes = ({ f, set }: { f: PortDaysForm; set: (k: Key, v: string) => void }) => (
  <div style={grid}>
    {ORDER.map(k => (
      <Field key={k} label={LABEL[k]} shown={isCurrency(k)}>
        {isCurrency(k) ? (
          <CurrencySelect style={box} value={f[k]} onChange={v => set(k, v)} />
        ) : (
          <Box k={k} value={f[k]} onChange={v => set(k, v)} />
        )}
      </Field>
    ))}
  </div>
)

/** Free days, storage and their prices of an import. My MAP counts the days from the actual arrival. */
export default function PortDaysCard({ shipmentId, days }: { shipmentId: string; days: PortDays | null }) {
  if (!days) return null
  return (
    <EditCard<PortDays, PortDaysForm>
      id="shipment-port-days"
      title="DEMURRAGE AND STORAGE"
      note="My MAP counts these days from the actual arrival. Without a price it shows days only."
      first={days}
      formOf={portDaysForm}
      view={p => <View p={p} />}
      boxes={(f, set) => <Boxes f={f} set={set} />}
      save={f => savePortDays(createClient(), { p_shipment: shipmentId, p_data: portDaysToSave(f) })}
    />
  )
}
