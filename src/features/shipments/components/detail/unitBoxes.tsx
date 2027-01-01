'use client'
// The lines of the trucks and containers of a shipment, each with the details of its type (docs/adr/0080).
import { useState } from 'react'
import { createClient } from '@/infra/supabase/client'
import { loadLabel } from '@/shared/lib/loadTypes'
import { isVehicle } from '@/shared/lib/vehicles'
import { EquipmentCode } from '@/shared/ui/VehicleName'
import { LoadSign } from '@/shared/ui/LoadSign'
import { Btn } from '@/shared/ui/kit'
import { saveContainers } from '../../data/shipments'
import { dayOf, type Fleet, type Journey } from '../../lib/journey'
import {
  containersOf,
  kindOfUnitKey,
  lackingUnits,
  nameOfUnitKey,
  unitForm,
  unitsToSave,
  weightOfTrucks,
  type Unit,
  type UnitForm,
  type UnitKey,
} from '../../lib/units'
import { useChange } from './bookingPapers'
import { box, Day, Field, grid, Moment, Shown } from './fields'
import { font } from './look'
import { Part, Wrong } from './journeyParts'
import { dim, Said } from './TenderRates'

type Of = Pick<Journey, 'fields' | 'parties' | 'side' | 'cargo_kg'>

/** One truck or container: its picture, type and place in the list, then its details */
function Line({ u, count, children }: { u: Unit; count: number; children: React.ReactNode }) {
  const label = loadLabel(u.code) || u.code
  return (
    <div
      role="group"
      aria-label={`${u.n}/${count} ${u.code}`}
      style={{ border: '1px solid var(--byk-border)', borderRadius: 8, padding: '12px 16px 16px', marginBottom: 12 }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12, fontFamily: font, fontSize: 14 }}>
        <LoadSign load={u.code} size={40} />
        <span translate="no" style={{ color: 'var(--byk-dim)' }}>{`${u.n}/${count}`}</span>
        <span style={{ fontWeight: 700, color: 'var(--byk-text)' }}>
          {isVehicle(u.code) ? <EquipmentCode code={u.code} /> : label}
        </span>
      </div>
      {children}
    </div>
  )
}

const forWhom = (of: Of) => (of.side === 'SHIPPER' ? 'SHIPPER' : 'CONSIGNEE')

type LinesProps = { of: Of; units: Unit[] }
type BoxesProps = LinesProps & {
  form: UnitForm
  set: (form: UnitForm) => void
  must?: boolean
  /** The trucks and drivers of the service provider itself, to choose from */
  fleet?: Fleet
}
type LineProps = Omit<BoxesProps, 'units' | 'set'> & { u: Unit; put: (more: UnitForm[number]) => void }

function PartyBox({ of, u, form, put }: LineProps) {
  if (of.parties.length < 2) return null
  return (
    <Field label={forWhom(of)}>
      <select style={box} value={form[u.n]?.party ?? ''} onChange={e => put({ party: e.target.value })}>
        <option value="">{of.side === 'SHIPPER' ? 'All shippers' : 'All consignees'}</option>
        {of.parties.map(p => (
          <option key={p.id} value={p.id} translate="no">
            {p.name}
          </option>
        ))}
      </select>
    </Field>
  )
}

const listOf = (u: Unit, k: UnitKey, fleet?: Fleet) => {
  if (!fleet || u.kind !== 'TRUCK') return undefined
  return k === 'no' ? 'own-trucks' : k === 'driver' ? 'own-drivers' : undefined
}
function UnitBox({ of, u, k, form, must, put, fleet }: LineProps & { k: UnitKey }) {
  const kind = kindOfUnitKey(k, of.fields)
  const name = nameOfUnitKey(u, k, of.fields.home) + (must && u.need.includes(k) ? ' *' : '')
  const change = (v: string) => {
    // a driver of its own comes with the phone
    const phone = k === 'driver' && fleet?.drivers.find(d => d.name === v)?.phone
    put({ [k]: v, ...(phone && { phone }) })
  }
  return (
    <Field label={name}>
      <input
        {...{ type: kind, style: box, list: listOf(u, k, fleet), value: form[u.n]?.[k] ?? '' }}
        step={kind === 'number' ? 'any' : undefined}
        maxLength={kind === 'text' ? (k === 'phone' ? 30 : 60) : undefined}
        onChange={e => change(e.target.value)}
      />
    </Field>
  )
}

const kg = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 3 })} kg`
/** The trucks added up, beside the weight of the shipment. Advice only: nothing is refused (docs/adr/0130). */
function TruckWeights({ of, units, form }: Pick<BoxesProps, 'of' | 'units' | 'form'>) {
  const all = weightOfTrucks(units, form, of.cargo_kg)
  if (!all) return null
  return (
    <div role="status" aria-label="CARGO ON THE TRUCKS" style={{ ...dim, fontSize: 13, display: 'grid', gap: 4 }}>
      <div>
        <span>Cargo on the trucks</span> <b translate="no">{kg(all.kg)}</b> · <span>Weight of the shipment</span>{' '}
        <b translate="no">{kg(all.shipment)}</b>
      </div>
      {all.differs && (
        <div style={{ color: '#D97706' }}>
          The trucks do not add up to the weight of the shipment. This is advice: you can save it as it is.
        </div>
      )}
    </div>
  )
}

export function UnitBoxes(props: BoxesProps) {
  const { units, form, set, fleet } = props
  if (!units.length) return null
  return (
    <div style={{ marginTop: 16 }}>
      {fleet && (
        <>
          <datalist id="own-trucks">
            {fleet.trucks.map(t => (
              <option key={t.no} value={t.no} label={t.code ?? undefined} />
            ))}
          </datalist>
          <datalist id="own-drivers">
            {fleet.drivers.map(d => (
              <option key={d.name} value={d.name} />
            ))}
          </datalist>
        </>
      )}
      {units.map(u => {
        const line = {
          ...props,
          u,
          put: (more: UnitForm[number]) => set({ ...form, [u.n]: { ...form[u.n], ...more } }),
        }
        return (
          <Line key={u.n} u={u} count={units.length}>
            <div style={grid}>
              {u.show.map(k => (
                <UnitBox key={k} {...line} k={k} />
              ))}
              <PartyBox {...line} />
            </div>
          </Line>
        )
      })}
      <TruckWeights {...{ of: props.of, units, form }} />
    </div>
  )
}

function UnitValue({ of, u, k }: { of: Of; u: Unit; k: UnitKey }) {
  const [kind, value] = [kindOfUnitKey(k, of.fields), u.now[k] === null ? '' : String(u.now[k])]
  if (kind === 'datetime-local') return <Moment at={value || null} />
  return kind === 'date' ? <Day at={dayOf(value)} /> : <Shown value={value} />
}
export function UnitsView({ of, units }: LinesProps) {
  return (
    <div style={{ marginTop: 16 }}>
      {units.map(u => (
        <Line key={u.n} u={u} count={units.length}>
          <div className="byk-kpi" style={grid}>
            {u.show.map(k => (
              <Field shown key={k} label={nameOfUnitKey(u, k, of.fields.home)}>
                <UnitValue {...{ of, u, k }} />
              </Field>
            ))}
            {u.party && of.parties.length > 1 && (
              <Field shown label={forWhom(of)}>
                <Shown value={of.parties.find(p => p.id === u.party)?.name ?? ''} />
              </Field>
            )}
          </div>
        </Line>
      ))}
    </div>
  )
}

const CONTAINERS = {
  ...{
    title: 'CONTAINERS',
    save: 'SAVE THE CONTAINERS',
    fill: 'FILL IN THE CONTAINERS',
    change: 'CHANGE THE CONTAINERS',
  },
  hint: 'Fill in every container as soon as its number is known. It is needed before the loading.',
}
const ULDS = {
  ...{ title: 'ULDs', save: 'SAVE THE ULDs', fill: 'FILL IN THE ULDs', change: 'CHANGE THE ULDs' },
  hint: 'Fill in every ULD as soon as its number is known. It is needed before the loading.',
}
type ContainersOf = Of & Pick<Journey, 'units' | 'running'>
type ContainersProps<T> = { id: string; of: ContainersOf; may: boolean; onDone: (now: T) => void }
/** The containers or unit load devices of a shipment: their numbers are known after the booking, so they are saved on their own */
export function Containers<T>({ id, of, may, onDone }: ContainersProps<T>) {
  const units = containersOf(of.units)
  const [form, setForm] = useState<UnitForm | null>(null)
  const c = useChange<T>(now => {
    setForm(null)
    onDone(now)
  })
  if (!units.length) return null
  const works = may && of.running
  const texts = units[0].kind === 'ULD' ? ULDS : CONTAINERS
  const left = lackingUnits(units, unitForm(units, of.fields))
  const save = (f: UnitForm) =>
    c.run(saveContainers(createClient(), { p_shipment: id, p_units: unitsToSave(units, f, of.fields) }))
  return (
    <Part title={texts.title}>
      {left > 0 && works && <Said text={texts.hint} />}
      {form ? <UnitBoxes {...{ of, units, form, set: setForm, must: true }} /> : <UnitsView {...{ of, units }} />}
      <Wrong text={c.why} />
      {works && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {form ? (
            <>
              <Btn small disabled={c.busy} onClick={() => save(form)}>
                {texts.save}
              </Btn>
              <Btn small variant="ghost" disabled={c.busy} onClick={() => setForm(null)}>
                CANCEL
              </Btn>
            </>
          ) : (
            <Btn small variant="ghost" onClick={() => setForm(unitForm(units, of.fields))}>
              {left > 0 ? texts.fill : texts.change}
            </Btn>
          )}
        </div>
      )}
    </Part>
  )
}
