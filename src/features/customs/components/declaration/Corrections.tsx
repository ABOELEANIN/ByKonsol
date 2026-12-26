'use client'
import { useState } from 'react'
import { Badge, Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { grid, Hint, Value, Word } from '@/shared/ui/register'
import type { Customs } from '../../hooks/useCustoms'
import type { Correction, Dec } from '../../lib/customs'
import { isAtCustoms } from '../../lib/sources'

const KINDS = [
  { value: 'CHANGE', label: 'Customs lets the declaration be changed' },
  { value: 'CANCEL', label: 'Customs cancelled the declaration' },
]
const NEW = { kind: 'CHANGE', ref: '', on: '', reason: '' }

function state(c: Correction): [string, string] {
  if (c.accepted === null) return ['Waits for another person', C.amber]
  if (!c.accepted) return ['Refused', C.red]
  return c.used_at ? ['Done', C.green] : ['The declaration can be changed now', C.blue]
}

function One({ c, answer }: { c: Correction; answer: (accept: boolean, note: string) => void }) {
  const [note, setNote] = useState('')
  const [word, color] = state(c)
  return (
    <div style={{ borderBottom: `1px solid ${C.border}`, padding: '8px 0', display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <Badge color={color}>{word}</Badge>
        <Word>{KINDS.find(k => k.value === c.kind)?.label ?? c.kind}</Word>
        <Value>{[c.ref, c.on, c.reason, c.asked_by, c.answered_by, c.note].filter(Boolean).join(' · ')}</Value>
      </div>
      {c.accepted === null && !c.mine && (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <Input value={note} placeholder="Note" aria-label="Note" onChange={e => setNote(e.target.value)} />
          <Btn small onClick={() => answer(true, note)}>
            CONFIRM
          </Btn>
          <Btn small variant="ghost" color={C.red} onClick={() => answer(false, note)}>
            REFUSE
          </Btn>
        </div>
      )}
    </div>
  )
}

/** What customs decided about a declaration that is filed: only this makes a filed quantity smaller or free again */
export function Corrections({ m, dec }: { m: Customs; dec: Dec }) {
  const [form, setForm] = useState<typeof NEW | null>(null)
  if (!dec.id || (!isAtCustoms(dec) && !dec.corrections?.length)) return null
  const id = dec.id
  const all = dec.corrections ?? []
  const open = all.some(c => c.accepted === null || (c.accepted && !c.used_at))
  const send = async (p: Record<string, unknown>) => (await m.correct(id, p)) && setForm(null)
  return (
    <div style={{ marginTop: 18 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <span style={{ color: C.faint, fontSize: 12, flex: 1 }}>CORRECTION</span>
        {!open && !form && isAtCustoms(dec) && (
          <Btn small variant="ghost" onClick={() => setForm(NEW)}>
            + DECISION OF CUSTOMS
          </Btn>
        )}
      </div>
      <Hint>
        A declaration at customs keeps its quantity. Less, other goods or a cancellation need the decision of customs,
        entered by one person and confirmed by another.
      </Hint>
      {all.map(c => (
        <One key={c.id} c={c} answer={(accept, note) => void send({ id: c.id, accept, note })} />
      ))}
      {form && (
        <div style={{ ...grid, marginTop: 8 }}>
          <Field label="WHAT CUSTOMS DECIDED" required>
            <Select value={form.kind} onChange={kind => setForm({ ...form, kind })} options={KINDS} />
          </Field>
          <Field label="NUMBER OF THE DECISION" required>
            <Input value={form.ref} maxLength={200} onChange={e => setForm({ ...form, ref: e.target.value })} />
          </Field>
          <Field label="DAY" required>
            <Input type="date" value={form.on} onChange={e => setForm({ ...form, on: e.target.value })} />
          </Field>
          <Field label="REASON" required>
            <Input value={form.reason} maxLength={2000} onChange={e => setForm({ ...form, reason: e.target.value })} />
          </Field>
          <div style={{ display: 'flex', gap: 8, alignItems: 'end' }}>
            <Btn small onClick={() => void send({ ...form, declaration_id: id })}>
              ASK FOR CONFIRMATION
            </Btn>
            <Btn small variant="ghost" onClick={() => setForm(null)}>
              CANCEL
            </Btn>
          </div>
        </div>
      )}
    </div>
  )
}
