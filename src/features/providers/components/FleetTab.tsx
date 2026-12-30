'use client'
import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Empty, Field, Select, Td, useToast } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { Card, grid, RecordWindow, Table, Tick } from '@/shared/ui/register'
import { providerFleet, saveDriver, saveTruck } from '../data/provider'
import { useChange } from '../hooks/useChange'
import { useRead } from '../hooks/useRead'
import type { Driver, Fleet, Truck } from '../lib/provider'
import { Box, Data, Said } from './parts'

type Form = Record<string, string> & { what: 'truck' | 'driver'; active: string }
const s = (v: unknown) => (v === null || v === undefined ? '' : String(v))
const truckForm = (t?: Truck): Form => ({
  ...{ what: 'truck', id: s(t?.id), plate: s(t?.plate), truck: s(t?.truck), kg: s(t?.kg), until: s(t?.until) },
  ...{ active: s(t?.active ?? true), note: s(t?.note) },
})
const driverForm = (d?: Driver): Form => ({
  ...{ what: 'driver', id: s(d?.id), name: s(d?.name), phone: s(d?.phone), licence: s(d?.licence) },
  ...{ until: s(d?.until), active: s(d?.active ?? true) },
})

const State = ({ of }: { of: Pick<Truck, 'active' | 'on_road' | 'until'> }) => {
  if (!of.active) return <Said of={['SWITCHED OFF', C.faint]} />
  if (of.until && of.until < todayIso()) return <Said of={['LICENCE ENDED', C.red]} />
  return <Said of={of.on_road ? ['ON THE ROAD', C.blue] : ['AVAILABLE', C.green]} />
}
const Edit = ({ open }: { open: () => void }) => (
  <Td>
    <Btn small variant="ghost" onClick={open}>
      EDIT
    </Btn>
  </Td>
)

type WindowProps = { f: Form; set: (k: string, v: string) => void; kinds: string[] }
function TruckBoxes({ f, set, kinds }: WindowProps) {
  return (
    <>
      <Field label="PLATE NUMBER" required>
        <Box value={f.plate} set={v => set('plate', v)} max={30} />
      </Field>
      <Field label="TYPE OF TRUCK">
        <Select
          value={f.truck}
          onChange={v => set('truck', v)}
          placeholder="Choose…"
          options={kinds.map(k => ({ value: k, label: k }))}
        />
      </Field>
      <Field label="CARRIES UP TO (KG)">
        <Box value={f.kg} set={v => set('kg', v)} type="number" />
      </Field>
      <Field label="LICENCE VALID UNTIL">
        <Box value={f.until} set={v => set('until', v)} type="date" />
      </Field>
      <Field label="NOTE">
        <Box value={f.note} set={v => set('note', v)} max={500} />
      </Field>
    </>
  )
}
const DriverBoxes = ({ f, set }: WindowProps) => (
  <>
    <Field label="NAME" required>
      <Box value={f.name} set={v => set('name', v)} max={120} />
    </Field>
    <Field label="PHONE">
      <Box value={f.phone} set={v => set('phone', v)} max={30} />
    </Field>
    <Field label="NUMBER OF THE LICENCE">
      <Box value={f.licence} set={v => set('licence', v)} max={40} />
    </Field>
    <Field label="LICENCE VALID UNTIL">
      <Box value={f.until} set={v => set('until', v)} type="date" />
    </Field>
  </>
)

function Trucks({ list, open }: { list: Truck[]; open: (f: Form) => void }) {
  return (
    <Card title="TRUCKS" right={<Btn onClick={() => open(truckForm())}>+ NEW TRUCK</Btn>}>
      {list.length ? (
        <Table
          list="provider-trucks"
          heads={['PLATE NUMBER', 'TYPE OF TRUCK', 'CARRIES UP TO (KG)', 'LICENCE VALID UNTIL', 'STATE', 'NOTE', '']}
        >
          {list.map(t => (
            <tr key={t.id}>
              <Data>{t.plate}</Data>
              <Data>{t.truck}</Data>
              <Data>{t.kg}</Data>
              <Data>{t.until}</Data>
              <Td>
                <State of={t} />
              </Td>
              <Data>{t.note}</Data>
              <Edit open={() => open(truckForm(t))} />
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>No trucks yet</Empty>
      )}
    </Card>
  )
}
function Drivers({ list, open }: { list: Driver[]; open: (f: Form) => void }) {
  return (
    <Card title="DRIVERS" right={<Btn onClick={() => open(driverForm())}>+ NEW DRIVER</Btn>}>
      {list.length ? (
        <Table
          list="provider-drivers"
          heads={['NAME', 'PHONE', 'NUMBER OF THE LICENCE', 'LICENCE VALID UNTIL', 'STATE', '']}
        >
          {list.map(d => (
            <tr key={d.id}>
              <Data>{d.name}</Data>
              <Data>{d.phone}</Data>
              <Data>{d.licence}</Data>
              <Data>{d.until}</Data>
              <Td>
                <State of={d} />
              </Td>
              <Edit open={() => open(driverForm(d))} />
            </tr>
          ))}
        </Table>
      ) : (
        <Empty>No drivers yet</Empty>
      )}
    </Card>
  )
}

/** The trucks and the drivers of a mainland trucker */
export function FleetTab() {
  const { flash, node } = useToast()
  const { data, why, load } = useRead<Fleet>(providerFleet)
  const { busy, change } = useChange(null, flash)
  const [form, setForm] = useState<Form | null>(null)
  if (!data) return <Waiting why={why} again={load} />

  async function save() {
    if (!form) return
    const { what, ...p } = form
    const run = what === 'truck' ? saveTruck : saveDriver
    const { ok } = await change(db => run(db, { p }), 'Saved', false)
    if (!ok) return
    setForm(null)
    await load()
  }
  const Boxes = form?.what === 'driver' ? DriverBoxes : TruckBoxes
  const set = (k: string, v: string) => setForm(f => f && { ...f, [k]: v })
  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <Trucks list={data.trucks} open={setForm} />
      <Drivers list={data.drivers} open={setForm} />
      {form && (
        <RecordWindow
          kicker="FLEET"
          title={form.what === 'truck' ? 'TRUCK' : 'DRIVER'}
          busy={busy}
          close={() => setForm(null)}
          save={() => void save()}
        >
          <div style={grid}>
            <Boxes f={form} set={set} kinds={data.kinds} />
          </div>
          <Tick on={form.active === 'true'} set={on => set('active', String(on))}>
            Can be planned for new trips
          </Tick>
        </RecordWindow>
      )}
      {node}
    </div>
  )
}
