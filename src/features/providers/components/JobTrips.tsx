'use client'
import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { Btn, C, Empty, Field, Select, Td } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Card, grid, Hint, RecordWindow, Table, Value } from '@/shared/ui/register'
import { fromBox, toBox } from '@/shared/lib/when'
import { dropTrip, providerFleet, saveTrip } from '../data/provider'
import { useRead } from '../hooks/useRead'
import { type Fleet, type Trip } from '../lib/provider'
import type { JobProps } from './JobPage'
import { Box, Data, Moment, pad, Said } from './parts'

const EMPTY = {
  ...{ id: '', planned: '', vehicle: '', driver: '', unit: '', loaded: '', delivered: '' },
  ...{ waybill: '', receiver: '', note: '' },
}
const formOf = (t?: Trip) => {
  if (!t) return { ...EMPTY, planned: todayIso() }
  const said = Object.fromEntries((Object.keys(EMPTY) as (keyof typeof EMPTY)[]).map(k => [k, t[k] ?? '']))
  return { ...EMPTY, ...said, loaded: toBox(t.loaded), delivered: toBox(t.delivered) }
}
type Form = ReturnType<typeof formOf>

const stateOf = (t: Trip): [string, string] => {
  if (t.delivered) return ['DELIVERED', C.green]
  if (t.loaded) return ['ON THE ROAD', C.blue]
  return t.planned < todayIso() ? ['PAST ITS DAY', C.red] : ['PLANNED', C.faint]
}

const At = ({ at }: { at: string | null }) => <Td>{at ? <Moment at={at} /> : '—'}</Td>

function Row({ t, open, edit }: { t: Trip; open: boolean; edit: () => void }) {
  return (
    <tr>
      <Data>{t.planned}</Data>
      <Data>{[t.plate, t.truck].filter(Boolean).join(' · ')}</Data>
      <Td>
        <Value>{t.driver_name ?? '—'}</Value>
        {t.phone && (
          <div>
            <a href={`tel:${t.phone.replace(/[^+\d]/g, '')}`} dir="ltr" style={{ color: C.blue, fontSize: 12 }}>
              <Value>{t.phone}</Value>
            </a>
          </div>
        )}
      </Td>
      <Data>{t.unit}</Data>
      <Td>
        <Said of={stateOf(t)} />
      </Td>
      <At at={t.loaded} />
      <At at={t.delivered} />
      <Data>{t.waybill}</Data>
      <Data>{t.receiver}</Data>
      <Td>
        {open && (
          <Btn small variant="ghost" onClick={edit}>
            EDIT
          </Btn>
        )}
      </Td>
    </tr>
  )
}

/** Trucks and drivers that can be planned, and the one that the trip has already */
function Who({ f, set, fleet }: { f: Form; set: (k: keyof Form) => (v: string) => void; fleet: Fleet | null }) {
  const trucks = fleet?.trucks.filter(t => t.active || t.id === f.vehicle) ?? []
  const drivers = fleet?.drivers.filter(d => d.active || d.id === f.driver) ?? []
  return (
    <>
      <Field label="TRUCK">
        <Select
          value={f.vehicle}
          onChange={set('vehicle')}
          placeholder="Choose…"
          options={trucks.map(t => ({ value: t.id, label: [t.plate, t.truck].filter(Boolean).join(' · ') }))}
        />
      </Field>
      <Field label="DRIVER">
        <Select
          value={f.driver}
          onChange={set('driver')}
          placeholder="Choose…"
          options={drivers.map(d => ({ value: d.id, label: d.name }))}
        />
      </Field>
    </>
  )
}

const Drop = ({ busy, run }: { busy: boolean; run: () => void }) => (
  <Btn variant="ghost" color={C.red} disabled={busy} onClick={run}>
    DELETE
  </Btn>
)

function Boxes({ f, set, fleet }: Parameters<typeof Who>[0]) {
  return (
    <div style={grid}>
      <Field label="DAY" required>
        <Box value={f.planned} set={set('planned')} type="date" />
      </Field>
      <Who f={f} set={set} fleet={fleet} />
      <Field label="CONTAINER OR GOODS">
        <Box value={f.unit} set={set('unit')} max={60} />
      </Field>
      <Field label="LOADED">
        <Box value={f.loaded} set={set('loaded')} type="datetime-local" />
      </Field>
      <Field label="DELIVERED">
        <Box value={f.delivered} set={set('delivered')} type="datetime-local" />
      </Field>
      <Field label="WAYBILL">
        <Box value={f.waybill} set={set('waybill')} max={60} />
      </Field>
      <Field label="RECEIVED BY">
        <Box value={f.receiver} set={set('receiver')} max={120} />
      </Field>
      <Field label="NOTE">
        <Box value={f.note} set={set('note')} max={1000} />
      </Field>
    </div>
  )
}

/** The trips of a trucking job: planned, loaded and delivered */
export function JobTrips({ job, busy, change }: JobProps) {
  const { data: fleet, why, load } = useRead<Fleet>(providerFleet)
  const [f, setF] = useState<Form | null>(null)
  const open = job.status === 'OPEN'
  const set = (k: keyof Form) => (v: string) => setF(x => x && { ...x, [k]: v })
  async function run(what: 'save' | 'drop') {
    if (!f) return
    const p = { ...f, loaded: fromBox(f.loaded), delivered: fromBox(f.delivered) }
    const { ok } =
      what === 'drop'
        ? await change(db => dropTrip(db, { p_trip: f.id }), 'Trip deleted')
        : await change(db => saveTrip(db, { p_job: job.id, p }), 'Trip saved')
    if (ok) setF(null)
  }
  const saved = job.trips.find(t => t.id === f?.id)
  return (
    <Card title="TRIPS" right={open && <Btn onClick={() => setF(formOf())}>+ NEW TRIP</Btn>}>
      {job.trips.length ? (
        <Table
          heads={[
            ...['DAY', 'TRUCK', 'DRIVER', 'CONTAINER OR GOODS', 'STATE', 'LOADED', 'DELIVERED'],
            ...['WAYBILL', 'RECEIVED BY', ''],
          ]}
        >
          {job.trips.map(t => (
            <Row key={t.id} t={t} open={open} edit={() => setF(formOf(t))} />
          ))}
        </Table>
      ) : (
        <Empty>No trips yet</Empty>
      )}
      <div style={pad}>
        <Hint>The customer sees the trips on its shipment, with the truck, the driver and the phone number.</Hint>
      </div>
      {f && (
        <RecordWindow
          kicker={job.no}
          title="TRIP"
          busy={busy}
          close={() => setF(null)}
          save={() => void run('save')}
          extra={saved && !saved.loaded && <Drop busy={busy} run={() => void run('drop')} />}
        >
          <NoAnswer why={why} again={load} />
          <Boxes f={f} set={set} fleet={fleet} />
        </RecordWindow>
      )}
    </Card>
  )
}
