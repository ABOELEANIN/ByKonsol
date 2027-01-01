'use client'
import { useState } from 'react'
import { CollapseCard } from '@/shared/ui/Collapse'
import { Btn, C, Field, Select, useToast } from '@/shared/ui/kit'
import { grid, Hint, Typed, Value, Word } from '@/shared/ui/register'
import { giveWork } from '../data/provider'
import { useChange, type Change } from '../hooks/useChange'
import { STEPS, type Work } from '../lib/provider'
import { Box, Moment, Said } from './parts'
import { Payers } from './Payers'

type Slot = 'TRUCKING' | 'CLEARANCE'
const SLOTS: Record<'MAIN' | Slot, string> = {
  MAIN: 'MAIN TRANSPORT',
  TRUCKING: 'INLAND TRUCKING',
  CLEARANCE: 'CUSTOMS CLEARANCE',
}
type Job = Work['jobs'][number]
const SAID: Record<Job['status'], [string, string]> = {
  NEW: ['ASKED, NO ANSWER YET', C.orange],
  OPEN: ['IN WORK', C.blue],
  DONE: ['FINISHED', C.green],
  REFUSED: ['REFUSED', C.red],
  CANCELLED: ['TAKEN BACK', C.faint],
}
const line: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: '4px 14px', fontSize: 13, color: C.sec }

/** How far a job is, in the words of the service provider */
function Progress({ j }: { j: Job }) {
  return (
    <div style={{ display: 'grid', gap: 6, marginTop: 8 }}>
      {j.steps
        .filter(s => s.on)
        .map(s => (
          <div key={s.code} style={line}>
            <Word>{STEPS[s.code] ?? s.code}</Word>
            <Moment at={s.on} />
            {s.reference && <Value>{s.reference}</Value>}
            {s.note && <Typed>{s.note}</Typed>}
          </div>
        ))}
      {j.trips.map(t => (
        <div key={t.id} style={line}>
          <Word>{t.delivered ? 'Trip delivered' : t.loaded ? 'Trip on the road' : 'Trip planned'}</Word>
          {t.delivered || t.loaded ? <Moment at={t.delivered ?? t.loaded} /> : <Value>{t.planned}</Value>}
          <Value>{[t.plate, t.driver_name, t.phone, t.unit, t.waybill].filter(Boolean).join(' · ')}</Value>
        </div>
      ))}
      {j.reason && (
        <div style={line}>
          <Word>Reason</Word>
          <Typed>{j.reason}</Typed>
        </div>
      )}
    </div>
  )
}

type GiveProps = { id: string; slot: Slot; work: Work; busy: boolean; change: Change }
/** Chooses the trucker or the customs broker, or takes the work back */
function Give({ id, slot, work, busy, change }: GiveProps) {
  const [who, setWho] = useState('')
  const [note, setNote] = useState('')
  const has = work.jobs.some(j => j.slot === slot && (j.status === 'NEW' || j.status === 'OPEN'))
  const list = work.choices.filter(c => c.slot === slot)
  const give = (provider: string | null) =>
    change(
      db => giveWork(db, { p_shipment: id, p_slot: slot, p_provider: provider as string, p_note: note }),
      provider ? 'Work given' : 'Work taken back',
    )
  if (has)
    return (
      <Btn small variant="ghost" color={C.red} disabled={busy} onClick={() => void give(null)}>
        TAKE BACK
      </Btn>
    )
  if (!list.length)
    return (
      <Hint>
        {slot === 'CLEARANCE'
          ? 'No external organization of yours has the category customs broker yet.'
          : 'No external organization of yours has the category trucker yet.'}
      </Hint>
    )
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <div style={grid}>
        <Field label="SERVICE PROVIDER">
          <Select
            value={who}
            onChange={setWho}
            placeholder="Choose…"
            options={list.map(c => ({ value: c.id, label: c.name }))}
          />
        </Field>
        <Field label="MESSAGE">
          <Box value={note} set={setNote} max={2000} />
        </Field>
      </div>
      <div>
        <Btn disabled={busy || !who} onClick={() => void give(who)}>
          GIVE THE WORK
        </Btn>
      </div>
    </div>
  )
}

function Part({ slot, ...m }: { slot: 'MAIN' | Slot } & Omit<GiveProps, 'slot'>) {
  const jobs = m.work.jobs.filter(j => j.slot === slot)
  const done = jobs.some(j => j.status === 'DONE')
  const may = m.work.may && !done && slot !== 'MAIN' && (slot === 'CLEARANCE' || m.work.main)
  if (!jobs.length && !may) return null
  return (
    <section style={{ borderTop: `1px solid ${C.border}`, padding: '14px 0' }}>
      <h3 style={{ margin: '0 0 8px', fontSize: 12, color: C.faint, fontWeight: 700 }}>{SLOTS[slot]}</h3>
      {jobs.map(j => (
        <div key={j.id} style={{ marginBottom: 12 }}>
          <div style={{ ...line, alignItems: 'center' }}>
            <strong style={{ color: C.text, fontSize: 14 }}>
              <Value>{j.provider}</Value>
            </strong>
            <Said of={SAID[j.status]} />
          </div>
          <Progress j={j} />
        </div>
      ))}
      {may && <Give slot={slot} {...m} />}
    </section>
  )
}

/** SERVICE PROVIDERS of a shipment: who does the transport, the trucking and the clearance, and how far each one is */
export default function WorkCard({ shipmentId, work }: { shipmentId: string; work: Work }) {
  const { flash, node } = useToast()
  const { now, busy, change } = useChange(work, flash)
  const m = { id: shipmentId, work: now, busy, change }
  return (
    <CollapseCard
      id="shipment-work"
      style={{ borderInlineStart: `3px solid ${C.purple}`, padding: '20px 24px', marginBottom: 20 }}
      headerStyle={{ marginBottom: 14 }}
      header={<div style={{ fontWeight: 700, fontSize: 13, color: C.text }}>SERVICE PROVIDERS</div>}
    >
      <Part slot="MAIN" {...m} />
      <Part slot="TRUCKING" {...m} />
      <Part slot="CLEARANCE" {...m} />
      <Payers {...m} />
      <Hint>
        Reported by the service providers. It changes neither your customs file nor the dates of the shipment.
      </Hint>
      {node}
    </CollapseCard>
  )
}
