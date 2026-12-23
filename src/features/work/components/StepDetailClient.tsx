'use client'
import { useState } from 'react'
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

export default function StepDetailClient({
  shipmentStepId,
  actingAs,
}: {
  shipmentStepId: string
  actingAs: string | null
}) {
  const supabase = createClient()
  const { flash, node } = useToast()
  const { d, fields, records, vals, setVals, flow, loading, failed, load } = useStep(shipmentStepId)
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
      flash(statusText(s, outcome, isApproval))
      load(false)
    }
  }
  const isDecision = flow?.kind === 'DECISION' || flow?.kind === 'APPROVAL'
  const isApproval = flow?.kind === 'APPROVAL'

  if (failed || loading || !d)
    return (
      <div style={{ padding: 32 }}>
        <Panel>
          {failed || loading ? (
            <Waiting why={failed} again={() => load(!d)} />
          ) : (
            <Empty>THIS STEP IS NOT AVAILABLE TO YOU</Empty>
          )}
        </Panel>
        {node}
      </div>
    )

  const sections = Array.from(new Set(fields.map(f => f.section_name || '')))
  const done = d.status === 'COMPLETED'
  const backHref = `/portal${actingAs ? `?as=${actingAs}` : ''}`

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em', marginBottom: 14 }}>
        <Link href={backHref} style={{ color: C.faint, textDecoration: 'none' }}>
          MY STEPS
        </Link>{' '}
        / <span style={{ color: C.blue }}>{d.shipment_reference}</span>
      </div>

      <Panel style={{ marginBottom: 14 }}>
        <div style={{ padding: '18px 22px', display: 'flex', gap: 20, alignItems: 'flex-start' }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 6 }}>
              <Badge color={C.indigo}>{d.customer_company.toUpperCase()}</Badge>
              <Badge color={STATUS_COLORS[d.status] || C.sec}>{d.status.replace('_', ' ')}</Badge>
              {d.departments && (
                <span style={{ fontFamily: mono, fontSize: 12, color: C.muted }}>
                  ASSIGNED TO {d.departments.toUpperCase()}
                </span>
              )}
            </div>
            <div style={{ fontFamily: orb, fontWeight: 700, fontSize: 18, color: C.text }}>
              {d.step_name.toUpperCase()}
            </div>
            <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, marginTop: 4 }}>
              {d.process_name} · {d.phase_name} · SHIPMENT {d.shipment_reference}
            </div>
            {d.step_description && (
              <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, marginTop: 10, lineHeight: 1.6 }}>
                {d.step_description}
              </div>
            )}
          </div>
          <div style={{ textAlign: 'right', fontFamily: mono, fontSize: 12, color: C.muted, lineHeight: 1.8 }}>
            <div>DUE {d.due_at ? new Date(d.due_at).toLocaleString() : '—'}</div>
            <div>STARTED {d.started_at ? new Date(d.started_at).toLocaleString() : '—'}</div>
            <div>COMPLETED {d.completed_at ? new Date(d.completed_at).toLocaleString() : '—'}</div>
          </div>
        </div>
        {d.can_act && (
          <div style={{ padding: '12px 22px', borderTop: `1px solid ${C.border}`, display: 'flex', gap: 8 }}>
            {d.status === 'BLOCKED' && (
              <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>WAITING FOR EARLIER STEPS</span>
            )}
            {d.status === 'SKIPPED' && (
              <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>SKIPPED BY THE WORKFLOW</span>
            )}
            {d.status === 'PENDING' && (
              <Btn variant="ghost" color={C.blue} disabled={busy} onClick={() => setStatus('IN_PROGRESS')}>
                START
              </Btn>
            )}
            {!done && !isDecision && !['BLOCKED', 'SKIPPED'].includes(d.status) && (
              <Btn color={C.green} disabled={busy} onClick={() => setStatus('COMPLETED')}>
                MARK COMPLETED
              </Btn>
            )}
            {!done && isDecision && !['BLOCKED', 'SKIPPED'].includes(d.status) && (
              <>
                <Btn color={C.green} disabled={busy} onClick={() => setStatus('COMPLETED', 'YES')}>
                  {isApproval ? '✓ APPROVE' : '✓ YES'}
                </Btn>
                <Btn color={C.red} disabled={busy} onClick={() => setStatus('COMPLETED', 'NO')}>
                  {isApproval ? '✕ REJECT' : '✕ NO'}
                </Btn>
              </>
            )}
            {done && isDecision && (
              <Badge color={flow?.outcome === 'YES' ? C.green : C.red}>
                {isApproval ? (flow?.outcome === 'YES' ? 'APPROVED' : 'REJECTED') : `ANSWERED ${flow?.outcome}`}
              </Badge>
            )}
            {done && !isDecision && (
              <Btn variant="ghost" color={C.amber} disabled={busy} onClick={() => setStatus('IN_PROGRESS')}>
                REOPEN
              </Btn>
            )}
          </div>
        )}
      </Panel>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: fields.length ? '1.2fr 1fr' : '1fr',
          gap: 14,
          alignItems: 'start',
        }}
      >
        {fields.length > 0 && (
          <Panel title="FORM">
            <div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {sections.map(sec => (
                <div key={sec} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {sec && (
                    <div style={{ fontFamily: mono, fontSize: 12, color: C.blue, letterSpacing: '0.03em' }}>
                      {sec.toUpperCase()}
                    </div>
                  )}
                  {(() => {
                    const sf = fields.filter(f => (f.section_name || '') === sec)
                    return (
                      <FormGrid
                        lays={withLayouts(sf.map(f => ({ id: f.id, type: f.field_type, layout: f.layout })))}
                        items={sf.map(f => ({
                          id: f.id,
                          title: f.label,
                          node: (
                            <Field
                              label={f.label.toUpperCase()}
                              required={f.is_required && !['AUTO_NUMBER', 'CALCULATED'].includes(f.field_type)}
                            >
                              <FieldInput
                                f={f}
                                fields={fields}
                                vals={vals}
                                setVals={setVals}
                                ssId={shipmentStepId}
                                disabled={!d.can_act}
                              />
                            </Field>
                          ),
                        }))}
                      />
                    )
                  })()}
                </div>
              ))}
              {d.can_act ? (
                <div>
                  <Btn disabled={busy} onClick={submit}>
                    {busy ? 'SUBMITTING…' : 'SUBMIT RECORD'}
                  </Btn>
                </div>
              ) : (
                <div style={{ fontFamily: mono, fontSize: 12, color: C.muted }}>
                  VIEW ONLY — THIS STEP IS NOT ASSIGNED TO YOUR DEPARTMENT
                </div>
              )}
            </div>
          </Panel>
        )}

        <Panel title={`SUBMISSION HISTORY · ${records.length}`}>
          {records.length === 0 ? (
            <Empty>
              {fields.length ? 'NO RECORDS SUBMITTED YET' : 'THIS STEP HAS NO FORM — MARK IT COMPLETED WHEN DONE'}
            </Empty>
          ) : (
            records.map(r => (
              <div key={r.id} style={{ padding: '12px 16px', borderBottom: `1px solid ${C.border}` }}>
                <div style={{ fontFamily: mono, fontSize: 12, color: C.muted, marginBottom: 6 }}>
                  {new Date(r.submitted_at).toLocaleString()} · {r.submitted_by_name || '—'}
                </div>
                {Object.keys(r.data || {})
                  .filter(k => !k.endsWith('__cur'))
                  .map(k => (
                    <div key={k} style={{ display: 'flex', gap: 10, fontFamily: exo, fontSize: 13, padding: '1px 0' }}>
                      <span style={{ color: C.faint, minWidth: 120 }}>
                        {fields.find(f => f.field_key === k)?.label || k}
                      </span>
                      <span style={{ color: C.sec }}>
                        {displayValue(
                          fields.find(f => f.field_key === k),
                          r.data,
                          k,
                        )}
                      </span>
                    </div>
                  ))}
              </div>
            ))
          )}
        </Panel>
      </div>
      {node}
    </div>
  )
}
