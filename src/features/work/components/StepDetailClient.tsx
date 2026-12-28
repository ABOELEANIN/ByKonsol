'use client'
import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { createClient } from '@/infra/supabase/client'
import { setMyStepStatus, submitRecord } from '../data/work'
import { statusText } from '../lib/stepStatus'
import { useStep } from '../hooks/useStep'
import { Badge, Btn, C, Empty, Field, Panel, STATUS_COLORS, errMsg, exo, mono, orb, useToast } from '@/shared/ui/kit'
import { Waiting } from '@/shared/ui/NoAnswer'
import { buildPayload, missingRequired } from '../lib/formValues'
import { FieldInput, displayValue } from './FieldInput'
import { FormGrid, withLayouts } from './FormGrid'

type StepData = ReturnType<typeof useStep>
type Step = NonNullable<StepData['d']>
const small = { fontFamily: mono, fontSize: 12 } as const
const dayOf = (at: string | null | undefined) => (at ? new Date(at).toLocaleString() : '—')

/** Which step this is, for whom, and when it is due. */
function StepHead({ d }: { d: Step }) {
  return (
    <div className="byk-step-head" style={{ padding: '18px 22px', display: 'flex', gap: 20, alignItems: 'flex-start' }}>
      <div style={{ flex: 1 }}>
        <div className="byk-wrap" style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
          <Badge color={C.indigo}>{d.customer_company.toUpperCase()}</Badge>
          <Badge color={STATUS_COLORS[d.status] || C.sec}>{d.status.replace('_', ' ')}</Badge>
          {d.departments && <span style={{ ...small, color: C.muted }}>ASSIGNED TO {d.departments.toUpperCase()}</span>}
        </div>
        <div style={{ fontFamily: orb, fontWeight: 700, fontSize: 18, color: C.text }}>{d.step_name.toUpperCase()}</div>
        <div style={{ ...small, color: C.muted, marginTop: 4 }}>
          {d.process_name} · {d.phase_name} · SHIPMENT {d.shipment_reference}
        </div>
        {d.step_description && (
          <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, marginTop: 10, lineHeight: 1.6 }}>
            {d.step_description}
          </div>
        )}
      </div>
      <div style={{ textAlign: 'end', ...small, color: C.muted, lineHeight: 1.8 }}>
        <div>DUE {dayOf(d.due_at)}</div>
        <div>STARTED {dayOf(d.started_at)}</div>
        <div>COMPLETED {dayOf(d.completed_at)}</div>
      </div>
    </div>
  )
}

type SetStatus = (status: string, outcome?: 'YES' | 'NO') => void
const WAITS: Record<string, string> = {
  BLOCKED: 'WAITING FOR EARLIER STEPS',
  SKIPPED: 'SKIPPED BY THE WORKFLOW',
}

/** The answer to a question or an approval: the two buttons, and later what was answered. */
function Decision({
  done,
  flow,
  busy,
  setStatus,
}: { done: boolean; busy: boolean; setStatus: SetStatus } & Pick<StepData, 'flow'>) {
  const isApproval = flow?.kind === 'APPROVAL'
  const yes = flow?.outcome === 'YES'
  if (done)
    return (
      <Badge color={yes ? C.green : C.red}>
        {isApproval ? (yes ? 'APPROVED' : 'REJECTED') : yes ? 'ANSWERED YES' : 'ANSWERED NO'}
      </Badge>
    )
  const [ok, no] = isApproval ? ['✓ APPROVE', '✕ REJECT'] : ['✓ YES', '✕ NO']
  return (
    <>
      <Btn color={C.green} disabled={busy} onClick={() => setStatus('COMPLETED', 'YES')}>
        {ok}
      </Btn>
      <Btn color={C.red} disabled={busy} onClick={() => setStatus('COMPLETED', 'NO')}>
        {no}
      </Btn>
    </>
  )
}

function StepButtons({
  d,
  flow,
  busy,
  setStatus,
}: { d: Step; busy: boolean; setStatus: SetStatus } & Pick<StepData, 'flow'>) {
  const done = d.status === 'COMPLETED'
  const isDecision = flow?.kind === 'DECISION' || flow?.kind === 'APPROVAL'
  const next = done
    ? { variant: 'ghost' as const, color: C.amber, to: 'IN_PROGRESS', word: 'REOPEN' }
    : { color: C.green, to: 'COMPLETED', word: 'MARK COMPLETED' }
  return (
    <div style={{ padding: '12px 22px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 8 }}>
      {d.status === 'PENDING' && (
        <Btn variant="ghost" color={C.blue} disabled={busy} onClick={() => setStatus('IN_PROGRESS')}>
          START
        </Btn>
      )}
      {WAITS[d.status] ? (
        <span style={{ ...small, color: C.faint }}>{WAITS[d.status]}</span>
      ) : isDecision ? (
        <Decision done={done} flow={flow} busy={busy} setStatus={setStatus} />
      ) : (
        <Btn variant={next.variant} color={next.color} disabled={busy} onClick={() => setStatus(next.to)}>
          {next.word}
        </Btn>
      )}
    </div>
  )
}

/** The fields of one section of the form. */
function Section({ name, m, ssId }: { name: string; m: StepData; ssId: string }) {
  const { d, fields, vals, setVals } = m
  const own = fields.filter(f => (f.section_name || '') === name)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {name && <div style={{ ...small, color: C.blue, letterSpacing: '0.03em' }}>{name.toUpperCase()}</div>}
      <FormGrid
        lays={withLayouts(own.map(f => ({ id: f.id, type: f.field_type, layout: f.layout })))}
        items={own.map(f => ({
          id: f.id,
          title: f.label,
          node: (
            <Field
              label={f.label.toUpperCase()}
              required={f.is_required && !['AUTO_NUMBER', 'CALCULATED'].includes(f.field_type)}
            >
              <FieldInput f={f} fields={fields} vals={vals} setVals={setVals} ssId={ssId} disabled={!d?.can_act} />
            </Field>
          ),
        }))}
      />
    </div>
  )
}

type FormProps = { m: StepData; ssId: string; busy: boolean; submit: () => void; open?: boolean }
function StepForm({ m, ssId, busy, submit, open }: FormProps) {
  const sections = Array.from(new Set(m.fields.map(f => f.section_name || '')))
  return (
    <Panel title="FORM" open={open}>
      <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
        {sections.map(sec => (
          <Section key={sec} name={sec} m={m} ssId={ssId} />
        ))}
        {m.d?.can_act ? (
          <div>
            <Btn disabled={busy} onClick={submit}>
              {busy ? 'SUBMITTING…' : 'SUBMIT RECORD'}
            </Btn>
          </div>
        ) : (
          <div style={{ ...small, color: C.muted }}>VIEW ONLY — THIS STEP IS NOT ASSIGNED TO YOUR DEPARTMENT</div>
        )}
      </div>
    </Panel>
  )
}

/** Everything that was submitted for this step. */
function History({ records, fields }: Pick<StepData, 'records' | 'fields'>) {
  const byKey = new Map(fields.map(f => [f.field_key, f]))
  return (
    <Panel title={`SUBMISSION HISTORY · ${records.length}`}>
      {records.length === 0 && (
        <Empty>
          {fields.length ? 'NO RECORDS SUBMITTED YET' : 'THIS STEP HAS NO FORM — MARK IT COMPLETED WHEN DONE'}
        </Empty>
      )}
      {records.map(r => (
        <div key={r.id} style={{ padding: '12px 16px', borderBottom: `1px solid ${C.border}` }}>
          <div style={{ ...small, color: C.muted, marginBottom: 6 }}>
            {dayOf(r.submitted_at)} · {r.submitted_by_name || '—'}
          </div>
          {Object.keys(r.data || {})
            .filter(k => !k.endsWith('__cur'))
            .map(k => (
              <div key={k} style={{ display: 'flex', gap: 10, fontFamily: exo, fontSize: 13, padding: '1px 0' }}>
                <span style={{ color: C.faint, minWidth: 120 }}>{byKey.get(k)?.label || k}</span>
                <span style={{ color: C.sec }}>{displayValue(byKey.get(k), r.data, k)}</span>
              </div>
            ))}
        </div>
      ))}
    </Panel>
  )
}

type WorkProps = {
  shipmentStepId: string
  /** The step was saved or its status changed */
  onChange?: () => void
  /** What stands above the step */
  above?: (d: Step) => ReactNode
  /** The buttons and the form stand open at first */
  open?: boolean
}

/** One step with its form, buttons and history, wherever it is shown */
export function StepWork({ shipmentStepId, onChange, above, open }: WorkProps) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const step = useStep(shipmentStepId)
  const { d, fields, records, vals, flow, loading, failed, load } = step
  const [busy, setBusy] = useState(false)

  async function submit() {
    const missing = missingRequired(fields, vals)
    if (missing.length) {
      flash(`Required: ${missing.map(m => m.label).join(', ')}`, false)
      return
    }
    setBusy(true)
    const payload = buildPayload(fields, vals)
    const { error } = await submitRecord(supabase, { p_ss: shipmentStepId, p_data: payload })
    setBusy(false)
    if (error) {
      flash(errMsg(error), false)
      return
    }
    flash('Record submitted')
    load()
    onChange?.()
  }

  async function setStatus(s: string, outcome?: 'YES' | 'NO') {
    setBusy(true)
    const { error } = await setMyStepStatus(supabase, {
      p_ss: shipmentStepId,
      p_status: s,
      p_outcome: outcome || null,
    })
    setBusy(false)
    if (error) flash(errMsg(error), false)
    else {
      flash(statusText(s, outcome, flow?.kind === 'APPROVAL'))
      load(false)
      onChange?.()
    }
  }

  if (failed || loading || !d)
    return (
      <>
        <Panel>
          {failed || loading ? (
            <Waiting why={failed} again={() => load(!d)} />
          ) : (
            <Empty>THIS STEP IS NOT AVAILABLE TO YOU</Empty>
          )}
        </Panel>
        {node}
      </>
    )

  return (
    <>
      {above?.(d)}
      <Panel open={open} style={{ marginBottom: 14 }}>
        <StepHead d={d} />
        {d.can_act && <StepButtons d={d} flow={flow} busy={busy} setStatus={setStatus} />}
      </Panel>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: fields.length ? '1.2fr 1fr' : '1fr',
          gap: 14,
          alignItems: 'start',
        }}
      >
        {fields.length > 0 && <StepForm m={step} ssId={shipmentStepId} busy={busy} submit={submit} open={open} />}
        <History records={records} fields={fields} />
      </div>
      {node}
    </>
  )
}

/** The page of one step, opened from My Portal */
export default function StepDetailClient({
  shipmentStepId,
  actingAs,
}: {
  shipmentStepId: string
  actingAs: string | null
}) {
  const backHref = `/portal${actingAs ? `?as=${actingAs}` : ''}`
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <StepWork
        shipmentStepId={shipmentStepId}
        above={d => (
          <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginBottom: 14 }}>
            <Link href={backHref} style={{ color: C.faint, textDecoration: 'none' }}>
              MY STEPS
            </Link>{' '}
            / <span style={{ color: C.blue }}>{d.shipment_reference}</span>
          </div>
        )}
      />
    </div>
  )
}
