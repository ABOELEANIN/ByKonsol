'use client'
import { useState } from 'react'
import { Btn, C, Field, Td } from '@/shared/ui/kit'
import { ReasonButton } from '@/shared/ui/ReasonButton'
import { Card, grid, Hint, RecordWindow, Table, Word } from '@/shared/ui/register'
import { fromBox, toBox } from '@/shared/lib/when'
import { saveStep, undoStep } from '../data/provider'
import { PAPER, STEPS, type Job, type Step } from '../lib/provider'
import type { JobProps } from './JobPage'
import { Box, Data, Moment, pad } from './parts'

const empty = () => ({ at: toBox(new Date()), reference: '', note: '' })

function Row({ s, open, busy, report, undo }: RowProps) {
  return (
    <tr>
      <Td style={{ color: C.text }}>
        <Word>{STEPS[s.code] ?? s.code}</Word>
        {!s.needed && <Hint>When it applies</Hint>}
      </Td>
      <Td>{s.on ? <Moment at={s.on} /> : '—'}</Td>
      <Data>{s.reference}</Data>
      <Data>{s.note}</Data>
      <Data>{s.by}</Data>
      <Td>
        {open && !s.on && (
          <Btn small disabled={busy} onClick={report}>
            REPORT
          </Btn>
        )}
        {open && s.on && <ReasonButton busy={busy} run={undo} label="TAKE BACK" />}
      </Td>
    </tr>
  )
}
type RowProps = { s: Step; open: boolean; busy: boolean; report: () => void; undo: (why: string) => Promise<boolean> }

const NOTE: Record<Job['kind'], string> = {
  FFWD: 'The customer sees these steps on its shipment. The dates of the voyage are answered in the booking.',
  TRKR: '',
  BRKR: 'The customer sees these steps on its shipment as reported by you. They do not change its customs file or its declaration.',
}

/** The steps of a forwarder or a customs broker: when each was done, and the number of its paper */
export function JobSteps({ job, busy, change }: JobProps) {
  const [step, setStep] = useState<Step | null>(null)
  const [f, setF] = useState(empty)
  const set = (k: keyof typeof f) => (v: string) => setF(x => ({ ...x, [k]: v }))
  async function save() {
    if (!step) return
    const p = { ...f, code: step.code, at: fromBox(f.at) }
    if ((await change(db => saveStep(db, { p_job: job.id, p }), 'Step reported')).ok) setStep(null)
  }
  return (
    <Card title="STEPS">
      <Table heads={['STEP', 'DONE ON', 'NUMBER', 'NOTE', 'REPORTED BY', '']}>
        {job.steps.map(s => (
          <Row
            key={s.code}
            {...{ s, busy, open: job.status === 'OPEN' }}
            report={() => {
              setF(empty())
              setStep(s)
            }}
            undo={async why => (await change(db => undoStep(db, { p_event: s.id!, p_why: why }), 'Step taken back')).ok}
          />
        ))}
      </Table>
      <div style={pad}>
        <Hint>{NOTE[job.kind]}</Hint>
      </div>
      {step && (
        <RecordWindow
          kicker={job.no}
          title={STEPS[step.code] ?? step.code}
          busy={busy}
          close={() => setStep(null)}
          save={() => void save()}
        >
          <div style={grid}>
            <Field label="DONE ON" required>
              <Box value={f.at} set={set('at')} type="datetime-local" />
            </Field>
            <Field label={PAPER[step.code] ?? 'NUMBER'} required={step.paper}>
              <Box value={f.reference} set={set('reference')} max={100} />
            </Field>
            <Field label="NOTE FOR THE CUSTOMER">
              <Box value={f.note} set={set('note')} max={2000} />
            </Field>
          </div>
        </RecordWindow>
      )}
    </Card>
  )
}
