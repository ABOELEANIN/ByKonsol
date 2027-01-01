'use client'
import { Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { Tick, Value, Word } from '@/shared/ui/register'
import { dt } from '../../lib/customs'
import type { Line } from '../../lib/customs'
import { hasLastDay, lacking, openProposal, proofLabel, PURPOSES, TREATMENTS, wordOf } from '../../lib/clearance'

type Props = { line: Line; set: (part: Partial<Line>) => void }

/** What the chosen treatment asks for: its proof, the share, the condition, the last day */
function Needs({ line: l, set }: Props) {
  const proof = proofLabel(l.treatment)
  return (
    <>
      {proof && (
        <Field label={proof}>
          <Input
            value={l.treatment_proof || ''}
            maxLength={200}
            onChange={e => set({ treatment_proof: e.target.value })}
          />
        </Field>
      )}
      {l.treatment === 'PARTIAL_EXEMPTION' && (
        <Field label="SHARE OF THE DUTY TAKEN AWAY, %" required>
          <Input
            value={l.treatment_share ?? ''}
            inputMode="decimal"
            onChange={e => set({ treatment_share: e.target.value })}
          />
        </Field>
      )}
      {l.treatment === 'CONDITIONAL_EXEMPTION' && (
        <Field label="CONDITION" required>
          <Input
            value={l.treatment_condition || ''}
            maxLength={1000}
            onChange={e => set({ treatment_condition: e.target.value })}
          />
        </Field>
      )}
      {hasLastDay(l.treatment) && (
        <Field label="LAST DAY">
          <Input type="date" value={dt(l.treatment_until)} onChange={e => set({ treatment_until: e.target.value })} />
        </Field>
      )}
    </>
  )
}

/** What the goods of one line are and what happens to the duty. The app proposes both, a person confirms them */
export function LineClearance({ line: l, set }: Props) {
  const open = openProposal(l)
  const missing = lacking(l)
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ color: C.faint, fontSize: 12, marginBottom: 6 }}>PURPOSE AND CUSTOMS TREATMENT</div>
      {open && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', color: C.sec, fontSize: 13 }}>
          <Word>The app proposes:</Word>
          {open.import_purpose && <Word>{wordOf(PURPOSES, open.import_purpose)}</Word>}
          {open.treatment && <Word>{wordOf(TREATMENTS, open.treatment)}</Word>}
          {open.guaranteed && <Word>Covered by a guarantee</Word>}
          <Btn small variant="ghost" onClick={() => set(open)}>
            CONFIRM
          </Btn>
        </div>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
        <Field label="IMPORT PURPOSE">
          <Select
            value={l.import_purpose || ''}
            placeholder="—"
            onChange={(v: string) => set({ import_purpose: v })}
            options={PURPOSES}
          />
        </Field>
        <Field label="CUSTOMS TREATMENT">
          <Select
            value={l.treatment || ''}
            placeholder="Not confirmed yet"
            onChange={(v: string) => set({ treatment: v })}
            options={TREATMENTS}
          />
        </Field>
        <Needs line={l} set={set} />
      </div>
      <Tick on={!!l.guaranteed} set={guaranteed => set({ guaranteed })}>
        Covered by a guarantee
      </Tick>
      {missing && (
        <div style={{ color: C.amber, fontSize: 13, marginTop: 6 }}>
          <Word>{missing}</Word>
        </div>
      )}
      {l.treatment && l.treatment_at && (
        <div style={{ color: C.faint, fontSize: 12, marginTop: 6 }}>
          <Word>Confirmed</Word> <Value>{[dt(l.treatment_at), l.treatment_who].filter(Boolean).join(' · ')}</Value>
        </div>
      )}
    </div>
  )
}
