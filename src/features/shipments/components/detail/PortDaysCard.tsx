'use client'
import { createClient } from '@/infra/supabase/client'
import CurrencySelect from '@/shared/ui/CurrencySelect'
import { savePortDays } from '../../data/shipments'
import {
  choicesFor,
  portDaysForm,
  portDaysToSave,
  type ContractChoice,
  type PortDays,
  type PortDaysForm,
} from '../../lib/portDays'
import { EditCard } from './EditCard'
import { box, Field, grid, Moment, Shown } from './fields'

type Key = keyof PortDaysForm
type Kind = 'days' | 'price' | 'count' | 'currency' | 'date' | 'size' | 'DDEM' | 'DSTG'
const BOXES: [Key, string, Kind][] = [
  ['contract', 'CONTRACT FOR DEMURRAGE', 'DDEM'],
  ['store_contract', 'CONTRACT FOR STORAGE', 'DSTG'],
  ['size', 'CONTAINER SIZE', 'size'],
  ['count', 'NUMBER OF CONTAINERS', 'count'],
  ['free', 'FREE DAYS OF THE CONTAINER', 'days'],
  ['day', 'DEMURRAGE PER DAY', 'price'],
  ['cur', 'DEMURRAGE CURRENCY', 'currency'],
  ['back', 'EMPTY CONTAINER RETURNED', 'date'],
  ['store_free', 'FREE STORAGE DAYS', 'days'],
  ['store_day', 'STORAGE PER DAY', 'price'],
  ['store_cur', 'STORAGE CURRENCY', 'currency'],
  ['out', 'LEFT THE PORT', 'date'],
]
/** An export has detention only, and no empty containers to return: its days end when they are loaded on the vessel */
const EXPORT_LABELS: { [k in Key]?: string } = {
  contract: 'CONTRACT FOR DETENTION',
  day: 'DETENTION PER DAY',
  cur: 'DETENTION CURRENCY',
}
const EXPORT_BOXES = BOXES.flatMap(([k, label, kind]): [Key, string, Kind][] => {
  if (k === 'back') return [['taken', 'EMPTY CONTAINERS PICKED UP', kind]]
  if (k !== 'out') return [[k, EXPORT_LABELS[k] ?? label, kind]]
  return [
    ['at', 'CONTAINERS ENTERED THE PORT', kind],
    ['out', 'LOADED ON THE VESSEL', kind],
  ]
})
const IMPORT_NOTE =
  'My MAP counts these days from the actual arrival: demurrage until the containers leave the port, then detention until they are returned. The free days count for both together. An OFCL import without a contract or values here follows the standard tariff.'
const EXPORT_NOTE =
  'My MAP counts detention from the day the empty containers were picked up and storage from the day the full containers entered the port, both until they are loaded on the vessel. Each has its own free days. An OFCL export without a contract or values here follows the standard tariff.'
/** The owner gave no standard tariff for these lengths (docs/adr/0126) */
const WITHOUT_TARIFF = ['10', '30', '53']
const NO_TARIFF =
  'There is no standard tariff for containers of this size yet. Choose a contract or enter the free days and the price per day.'
const SIZES = [
  { value: '10', label: '10 ft' },
  { value: '20', label: '20 ft' },
  { value: '30', label: '30 ft' },
  { value: '40', label: '40 ft' },
  { value: '45', label: '45 ft' },
  { value: '53', label: '53 ft' },
]
const choicesOf = (kind: Kind, contracts: ContractChoice[]) =>
  kind === 'size' ? SIZES : kind === 'DDEM' || kind === 'DSTG' ? choicesFor(contracts, kind) : null

function Saved({ p, k, kind, contracts }: { p: PortDays; k: Key; kind: Kind; contracts: ContractChoice[] }) {
  const value = p[k] == null ? '' : String(p[k])
  if (kind === 'date') return <Moment at={value || null} />
  const choice = choicesOf(kind, contracts)?.find(c => c.value === value)
  return <Shown value={choice ? choice.label : value} words={kind === 'size'} />
}

type BoxProps = { kind: Kind; value: string; onChange: (v: string) => void; contracts: ContractChoice[] }
const NUMBER = {
  days: { min: 0, max: 365, step: 1 },
  count: { min: 1, max: 9999, step: 1 },
  price: { min: 0, step: 'any' },
}

function Box({ kind, value, onChange, contracts }: BoxProps) {
  const choices = choicesOf(kind, contracts)
  if (choices)
    return (
      <select style={box} value={value} onChange={e => onChange(e.target.value)}>
        <option value="">—</option>
        {choices.map(c => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
    )
  if (kind === 'currency') return <CurrencySelect style={box} value={value} onChange={onChange} />
  const type = kind === 'date' ? { type: 'datetime-local' } : { type: 'number', ...NUMBER[kind as keyof typeof NUMBER] }
  return <input {...type} style={box} value={value} onChange={e => onChange(e.target.value)} />
}

const NoTariff = ({ size }: { size: unknown }) =>
  WITHOUT_TARIFF.includes(String(size)) && (
    <p style={{ gridColumn: '1 / -1', margin: 0, fontSize: 13, color: '#D97706' }}>{NO_TARIFF}</p>
  )

/** Free days, storage and their prices of an import, or of an OFCL export at the port of loading. */
export default function PortDaysCard({
  shipmentId,
  days,
  contracts,
}: {
  shipmentId: string
  days: PortDays | null
  contracts: ContractChoice[]
}) {
  if (!days) return null
  const boxes = days.export ? EXPORT_BOXES : BOXES
  return (
    <EditCard<PortDays, PortDaysForm>
      id="shipment-port-days"
      title={days.export ? 'DETENTION AND STORAGE' : 'DEMURRAGE AND STORAGE'}
      note={days.export ? EXPORT_NOTE : IMPORT_NOTE}
      first={days}
      formOf={portDaysForm}
      view={p => (
        <div className="byk-kpi" style={grid}>
          <NoTariff size={p.size} />
          {boxes.map(([k, label, kind]) => (
            <Field shown key={k} label={label}>
              <Saved p={p} k={k} kind={kind} contracts={contracts} />
            </Field>
          ))}
        </div>
      )}
      boxes={(f, set) => (
        <div style={grid}>
          <NoTariff size={f.size} />
          {boxes.map(([k, label, kind]) => (
            <Field key={k} label={label} shown={kind === 'currency'}>
              <Box kind={kind} value={f[k]} onChange={v => set(k, v)} contracts={contracts} />
            </Field>
          ))}
        </div>
      )}
      save={f => savePortDays(createClient(), { p_shipment: shipmentId, p_data: portDaysToSave(f) })}
    />
  )
}
