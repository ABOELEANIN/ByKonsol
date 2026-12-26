import { useState } from 'react'
import { todayIso } from '@/shared/lib/format'
import { Field, Input } from '@/shared/ui/kit'
import type { Claims } from '../hooks/useClaims'
import { usualAmount, type Claim, type Step } from '../lib/claims'
import { lateFor } from '../lib/programmes'
import { grid, Hint } from '@/shared/ui/register'
import { FormWindow } from './parts'

type Boxes = { amount: string; rejected: string }

/** What was approved and refused, received or written off. After an appeal the rest of what was refused stays refused. */
function Amounts({ c, s, f, set }: { c: Claim; s: Step; f: Boxes; set: (part: Partial<Boxes>) => void }) {
  const box = (key: keyof Boxes) => (
    <Input type="number" min={0} step="any" value={f[key]} onChange={e => set({ [key]: e.target.value })} />
  )
  if (!s.amount) return null
  return (
    <>
      <Field label={s.amount} required>
        {box('amount')}
      </Field>
      {s.refused && c.status !== 'APPEALED' && <Field label="REFUSED AMOUNT">{box('rejected')}</Field>}
    </>
  )
}

/** What the person is told before a step, and whether its reason has to be written */
function explain(action: string, confirmed: boolean, late: boolean) {
  if (action === 'APPROVE' && confirmed)
    return { hint: 'This is the approval of your organization. The authority decides later.', must: false }
  if (action === 'APPROVE')
    return { hint: 'The legal source of this claim is not confirmed. Enter why the claim may go ahead.', must: true }
  if (action === 'SUBMIT' && !confirmed)
    return {
      hint: 'No official source confirms this rule yet. The claim can be sent only with an exception that another person approved, on the page CUSTOMS SETTLEMENTS, tab EXCEPTIONS.',
      must: late,
    }
  if (action === 'SUBMIT' && late)
    return { hint: 'The last day of the programme is over. Enter why the claim is sent later.', must: true }
  return { hint: '', must: false }
}

/** One step of one claim. It is mounted per step, so its boxes start with the usual values each time. */
function StepForm({ m, claim: c, step: s, confirmed }: { m: Claims; claim: Claim; step: Step; confirmed: boolean }) {
  const [f, setF] = useState({
    ...{ amount: s.amount ? String(usualAmount(c, s.action)) : '', rejected: '', reference: '', note: '' },
    ...{ happened_on: todayIso(), due_on: c.due_on || '' },
  })
  const set = (part: Partial<typeof f>) => setF({ ...f, ...part })
  const { due_on, ...rest } = f
  const why = explain(s.action, confirmed, lateFor(m.home?.programmes, c, f.happened_on))
  const save = () => m.saveStep({ claim_id: c.id, action: s.action, ...rest, ...(s.due ? { due_on } : {}) })
  return (
    <FormWindow title={`${c.claim_no} · ${s.label}`} busy={m.busy} close={m.step.close} save={save}>
      {why.hint && <Hint>{why.hint}</Hint>}
      <div style={grid}>
        <Field label="DAY">
          <Input type="date" value={f.happened_on} onChange={e => set({ happened_on: e.target.value })} />
        </Field>
        <Amounts c={c} s={s} f={f} set={set} />
        {s.reference && (
          <Field label="REFERENCE" required={s.reference === 'must'}>
            <Input value={f.reference} maxLength={200} onChange={e => set({ reference: e.target.value })} />
          </Field>
        )}
        {s.due && (
          <Field label="NEXT DAY">
            <Input type="date" value={f.due_on} onChange={e => set({ due_on: e.target.value })} />
          </Field>
        )}
        <Field label={s.reason ? 'REASON' : 'NOTE'} required={s.reason === 'must' || why.must}>
          <Input value={f.note} maxLength={2000} onChange={e => set({ note: e.target.value })} />
        </Field>
      </div>
    </FormWindow>
  )
}

export function StepWindow({ m }: { m: Claims }) {
  const at = m.step.row
  if (!at) return null
  const confirmed = !!m.home?.sources.some(s => s.id === at.claim.source_id && s.verified_on)
  return <StepForm key={at.claim.id + at.step.action} m={m} claim={at.claim} step={at.step} confirmed={confirmed} />
}
