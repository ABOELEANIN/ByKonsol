import { useState } from 'react'
import { Badge, Btn, C, Field, Input } from '@/shared/ui/kit'
import { Card, grid, Hint, Word } from '@/shared/ui/register'
import type { Opened } from '../hooks/useFiles'
import { approvalForm, STEPS, TRANSFERS, waitsForFirst, type ApprovalForm, type TransferStep } from '../lib/permit'

const state = (s: TransferStep) => {
  if (!s.approval) return { text: 'OPEN', color: C.amber }
  return s.approval.late ? { text: 'NO LONGER VALID', color: C.red } : { text: 'APPROVED', color: C.green }
}

type Props = { s: TransferStep; may: boolean; busy: boolean; waits: boolean; save: (f: ApprovalForm) => void }
function Step({ s, may, busy, waits, save }: Props) {
  const [f, setF] = useState(() => approvalForm(s))
  const open = may && !waits
  const box = (key: keyof ApprovalForm, label: string, type: 'text' | 'date' = 'text', required = false) => (
    <Field label={label} required={required}>
      <Input
        type={type}
        value={f[key]}
        disabled={!open}
        maxLength={type === 'text' ? 200 : undefined}
        onChange={e => setF({ ...f, [key]: e.target.value })}
      />
    </Field>
  )
  const { text, color } = state(s)
  return (
    <section style={{ display: 'grid', gap: 10 }}>
      <h3 style={{ color: C.text, fontSize: 13, margin: 0, display: 'flex', gap: 8, alignItems: 'center' }}>
        <Word>{STEPS[`${s.zone}_${s.what}`]}</Word> <Badge color={color}>{text}</Badge>
      </h3>
      {waits && <Hint>The zone that the goods leave approves first.</Hint>}
      <div style={{ ...grid, alignItems: 'end' }}>
        {box('authority', 'ZONE AUTHORITY', 'text', true)}
        {box('no', 'APPROVAL NUMBER', 'text', true)}
        {box('granted_on', 'GIVEN ON', 'date', true)}
        {box('valid_until', 'VALID UNTIL', 'date')}
        {box('paper', 'PAPER OR FILE NAME')}
      </div>
      <div>
        <Btn disabled={busy || !open || !f.no.trim() || !f.granted_on} onClick={() => save(f)}>
          SAVE THE APPROVAL
        </Btn>
      </div>
    </section>
  )
}

/** Goods that go from one zone to another: each zone approves, and the declaration waits for it (docs/adr/0104) */
export function TransferPart({ m }: { m: Opened }) {
  const { transfer, facts } = m.file
  if (!transfer) return null
  return (
    <Card title="TRANSFER BETWEEN ZONES">
      <div style={{ padding: '12px 14px', display: 'grid', gap: 18 }}>
        <div style={{ color: C.text, fontSize: 14 }}>
          <Word>{TRANSFERS[transfer.kind]}</Word>
        </div>
        {transfer.steps.map((s, i) => (
          <Step
            key={`${s.zone}${s.what}${s.approval?.id ?? ''}`}
            s={s}
            may={m.home.may_prepare && !facts.submitted}
            busy={m.busy}
            waits={waitsForFirst(transfer, i)}
            save={f => void m.approveTransfer({ ...f, zone: s.zone, what: s.what })}
          />
        ))}
      </div>
    </Card>
  )
}
