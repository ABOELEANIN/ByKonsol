'use client'
import { useState } from 'react'
import { classesFor, familiesFor, firstVariant, variantName, vehiclesFor, type Vehicle } from '@/shared/lib/vehicles'
import { Btn, C, Field, Input, Select } from './kit'
import { LoadSign } from './LoadSign'
import { Carries, useVehicles } from './VehicleName'

const quiet = { color: C.faint, fontSize: 12 }

function VehicleList({ list, chosen, choose }: { list: Vehicle[]; chosen: string; choose: (v: Vehicle) => void }) {
  if (!list.length) return <div style={{ ...quiet, padding: '10px 0' }}>No vehicle found</div>
  return (
    <div
      role="listbox"
      aria-label="VEHICLE"
      style={{ maxHeight: 260, overflowY: 'auto', border: `1px solid ${C.border}`, borderRadius: 8, marginTop: 10 }}
    >
      {list.map(v => (
        <button
          key={v.code}
          type="button"
          role="option"
          aria-selected={v.code === chosen}
          onClick={() => choose(v)}
          style={{
            ...{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', padding: '7px 12px', fontSize: 13 },
            ...{ border: 'none', borderBottom: `1px solid ${C.border}`, textAlign: 'start', cursor: 'pointer' },
            ...{ color: C.text, font: 'inherit', background: v.code === chosen ? 'rgba(18,154,241,.16)' : 'none' },
          }}
        >
          <LoadSign load={v.code} size={28} />
          <span translate="no" style={{ fontWeight: 600, minWidth: 74 }}>
            {v.code}
          </span>
          <span style={{ flex: 1 }}>{v.name}</span>
          <span style={{ ...quiet, flex: 1 }}>{v.use}</span>
        </button>
      ))}
    </div>
  )
}

type Chosen = { one: Vehicle | null; end: string; setEnd: (end: string) => void } & Pick<Props, 'pick' | 'close'>
/** The cab, size or axles of the chosen vehicle, its whole code and what it carries */
function VariantBar({ one, end, setEnd, pick, close }: Chosen) {
  const variant = one?.variants.find(v => v.end === end)
  const code = one ? `${one.code}-${end}` : ''
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap', marginTop: 10 }}>
        {one && (
          <Field label="CAB, SIZE OR AXLES">
            <Select
              value={end}
              onChange={setEnd}
              options={one.variants.map(v => ({ value: v.end, label: variantName(v).join(' · ') }))}
            />
          </Field>
        )}
        <Btn
          small
          disabled={!variant}
          onClick={() => {
            pick(code)
            close()
          }}
        >
          CHOOSE THIS VEHICLE
        </Btn>
        <Btn small variant="ghost" onClick={close}>
          CANCEL
        </Btn>
        <span translate="no" style={{ fontWeight: 600, color: C.text, paddingBottom: 6 }}>
          {code}
        </span>
      </div>
      {variant && (
        <div style={{ ...quiet, marginTop: 8 }}>
          <Carries of={variant} />
        </div>
      )}
    </>
  )
}

type Props = { pick: (code: string) => void; close: () => void; mode?: string }
/** Class, family, vehicle and variant, or a search by code or name; the answer is the variant code, such as TRGCDV-AX03 */
export default function VehiclePicker({ pick, close, mode }: Props) {
  const { all, failed } = useVehicles()
  const [group, setGroup] = useState('')
  const [family, setFamily] = useState('')
  const [typed, setTyped] = useState('')
  const [one, setOne] = useState<Vehicle | null>(null)
  const [end, setEnd] = useState('')
  if (!all) return <div style={quiet}>{failed ? 'Something went wrong. Please try again.' : 'Loading…'}</div>
  const classes = classesFor(all, mode)
  const choose = (v: Vehicle) => {
    setOne(v)
    // a whole variant code that was typed is chosen with its variant
    setEnd(firstVariant(v, /-([a-z0-9]{4})\b/i.exec(typed)?.[1].toUpperCase() ?? end))
  }
  const options = (first: string, list: { code: string; name: string }[]) => [
    { value: '', label: first },
    ...list.map(x => ({ value: x.code, label: x.name })),
  ]
  return (
    <div role="group" aria-label="VEHICLE" style={{ marginTop: 10, maxWidth: 760 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: '10px 16px' }}>
        {classes.length > 1 && (
          <Field label="VEHICLE CLASS">
            <Select
              value={group}
              onChange={v => {
                setGroup(v)
                setFamily('')
              }}
              options={options('All classes', classes)}
            />
          </Field>
        )}
        <Field label="VEHICLE FAMILY">
          <Select
            value={family}
            onChange={setFamily}
            options={options('All families', familiesFor(all, mode, group))}
          />
        </Field>
        <Field label="SEARCH">
          <Input value={typed} placeholder="Code or name of the vehicle" onChange={e => setTyped(e.target.value)} />
        </Field>
      </div>
      <VehicleList list={vehiclesFor(all, mode, family || group, typed)} chosen={one?.code ?? ''} choose={choose} />
      <VariantBar one={one} end={end} setEnd={setEnd} pick={pick} close={close} />
      <div style={{ ...quiet, marginTop: 8 }}>
        The figures are estimates. Confirm that the vehicle fits before you book it.
      </div>
    </div>
  )
}
