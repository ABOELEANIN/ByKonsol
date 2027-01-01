'use client'
import Link from '@/shared/lib/nav'
import { useState } from 'react'
import { Btn, C, Field, Select, TextArea, inputStyle, useToast } from '@/shared/ui/kit'
import { Crumbs, PageName } from '@/shared/ui/PageParts'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, Table, Value } from '@/shared/ui/register'
import { answerJob, finishJob, saveJob } from '../data/provider'
import { useChange, type Change } from '../hooks/useChange'
import { factsOf, PORTALS, STATUS, type Job } from '../lib/provider'
import { JobMoney } from './JobMoney'
import { JobSteps } from './JobSteps'
import { JobTrips } from './JobTrips'
import { link } from './JobsTab'
import { Box, Data, Fact, Moment, pad, Said } from './parts'

export type JobProps = { job: Job; busy: boolean; change: Change }

/** Accept or refuse a new job; finish it, or open it again */
function Answer({ job, busy, change }: JobProps) {
  const id = job.id
  const refuse = async (why: string) =>
    (await change(db => answerJob(db, { p_job: id, p_yes: false, p_why: why }), 'Job refused')).ok
  const finish = async (done: boolean, why?: string) =>
    (await change(db => finishJob(db, { p_job: id, p_done: done, p_why: why }), done ? 'Job finished' : 'Job opened'))
      .ok
  if (job.status === 'NEW')
    return (
      <>
        <Btn
          disabled={busy}
          color={C.green}
          onClick={() => void change(db => answerJob(db, { p_job: id, p_yes: true }), 'Job accepted')}
        >
          ACCEPT
        </Btn>
        <ReasonButton busy={busy} run={refuse} label="REFUSE" />
      </>
    )
  if (job.status === 'DONE') return <ReasonButton busy={busy} run={why => finish(false, why)} label="OPEN AGAIN" />
  if (job.status !== 'OPEN') return null
  return job.ready ? (
    <Btn disabled={busy} color={C.green} onClick={() => void finish(true)}>
      FINISH THE JOB
    </Btn>
  ) : (
    <ReasonButton busy={busy} run={why => finish(true, why)} label="FINISH WITHOUT ALL STEPS" />
  )
}

function Facts({ job }: { job: Job }) {
  return (
    <Card
      title="SHIPMENT"
      right={
        job.booking && (
          <Link href={`/portal/bookings/${job.booking}`} style={link}>
            {job.to_book ? 'ADD THE BOOKING DETAILS' : 'BOOKING'}
          </Link>
        )
      }
    >
      <div style={{ ...grid, ...pad }}>
        {factsOf(job).map(([name, v]) => (
          <Fact key={name} name={name}>
            <Value>{v}</Value>
          </Fact>
        ))}
      </div>
      {!!job.goods.length && (
        <Table heads={['GOODS', 'QUANTITY', 'UNIT']}>
          {job.goods.map((g, i) => (
            <tr key={i}>
              <Data>{g.name}</Data>
              <Data>{g.qty}</Data>
              <Data>{g.uom}</Data>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  )
}

/** The own number, person and note of the service provider: its customer does not see them */
function Own({ job, busy, change }: JobProps) {
  const first = { own_ref: job.own_ref ?? '', own_note: job.own_note ?? '', responsible: job.responsible ?? '' }
  const [f, setF] = useState(first)
  const set = (k: keyof typeof first) => (v: string) => setF(x => ({ ...x, [k]: v }))
  return (
    <Card title="FOR YOUR ORGANIZATION ONLY">
      <div style={pad}>
        <div style={grid}>
          <Field label="YOUR REFERENCE">
            <Box value={f.own_ref} set={set('own_ref')} max={60} />
          </Field>
          <Field label="DONE BY">
            <Select
              value={f.responsible}
              onChange={set('responsible')}
              placeholder="Nobody yet"
              options={job.people.map(p => ({ value: p.id, label: p.name }))}
            />
          </Field>
        </div>
        <div style={{ margin: '12px 0' }}>
          <Field label="NOTE">
            <TextArea
              value={f.own_note}
              maxLength={2000}
              rows={3}
              onChange={e => set('own_note')(e.target.value)}
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </Field>
        </div>
        <Btn
          disabled={busy || JSON.stringify(f) === JSON.stringify(first)}
          onClick={() => void change(db => saveJob(db, { p_job: job.id, p: f }), 'Saved')}
        >
          SAVE
        </Btn>
      </div>
    </Card>
  )
}

/** What the customer asked, and why the job was refused, finished early or opened again */
function Message({ job }: { job: Job }) {
  const said: [string, string | null][] = [
    ['From the customer', job.asked],
    ['Reason', job.reason],
  ]
  if (!said.some(([, v]) => v)) return null
  return (
    <Card title="MESSAGE">
      <div style={{ ...grid, ...pad }}>
        {said
          .filter(([, v]) => v)
          .map(([name, v]) => (
            <Fact key={name} name={name}>
              <Value>{v}</Value>
            </Fact>
          ))}
        <Fact name="Given on">
          <Moment at={job.given} />
        </Fact>
      </div>
    </Card>
  )
}

/** One job of a service provider, from the answer to the invoice */
export function JobPage({ first }: { first: Job }) {
  const { flash, node } = useToast()
  const { now: job, busy, change } = useChange(first, flash)
  const portal = PORTALS[job.kind]
  const gone = job.status === 'REFUSED' || job.status === 'CANCELLED'
  const m = { job, busy, change }
  return (
    <div style={{ padding: '24px 32px', maxWidth: 1200 }}>
      <Crumbs above={[[portal.path, portal.title]]} here={job.no} color={C.blue} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', marginBottom: 18 }}>
        <PageName sub={<Value>{`${job.customer} · ${job.ref}`}</Value>}>{job.no}</PageName>
        <Said of={STATUS[job.status]} />
        <span style={{ marginInlineStart: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Answer {...m} />
        </span>
      </div>
      <div style={{ display: 'grid', gap: 16, gridTemplateColumns: 'minmax(0, 1fr)' }}>
        <Message job={job} />
        {gone ? (
          <Hint>This job is not yours any more, so the shipment is not shown.</Hint>
        ) : (
          <>
            <Facts job={job} />
            {job.kind === 'TRKR' ? <JobTrips {...m} /> : <JobSteps {...m} />}
          </>
        )}
        {job.money && <JobMoney {...m} />}
        <Own key={job.id} {...m} />
      </div>
      {node}
    </div>
  )
}
