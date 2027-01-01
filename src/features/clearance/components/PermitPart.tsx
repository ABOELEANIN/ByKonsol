import { useState } from 'react'
import { Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { Card, grid, Hint, Tick, Word } from '@/shared/ui/register'
import { TransferPart } from './TransferPart'
import type { Opened } from '../hooks/useFiles'
import { declaredAfter, linkedLists, permitForm, permitReady, PROCEDURES, withLevel, type Permit } from '../lib/permit'

type Form = { of: Permit; busy: boolean; may: boolean; save: (v: ReturnType<typeof permitForm>) => void }
function PermitForm({ of, busy, may, save }: Form) {
  const [v, setV] = useState(() => permitForm(of))
  const [all, setAll] = useState(false)
  const lists = linkedLists(of.procedures, v, all)
  const follows = declaredAfter(of.procedures.find(p => String(p.no) === v.name))
  const set = (key: string, value: string) => setV(was => ({ ...was, [key]: value }))
  const same = (names: string[]) => names.map(x => ({ value: x, label: x }))
  const box = (key: string, label: string, type: 'text' | 'date' = 'text', required = false) => (
    <Field label={label} required={required}>
      <Input
        type={type}
        value={v[key]}
        disabled={!may}
        maxLength={type === 'text' ? 200 : undefined}
        onChange={e => set(key, e.target.value)}
      />
    </Field>
  )
  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <Tick on={all} set={setAll}>
        Show also the procedures of other movements
      </Tick>
      <div style={{ ...grid, alignItems: 'end' }}>
        <Field label="CUSTOMS PROCEDURE" required>
          <Select
            value={v.procedure}
            disabled={!may}
            placeholder="— select —"
            options={lists.procedures.map(x => ({ value: x, label: PROCEDURES[x] ?? x }))}
            onChange={x => setV(was => withLevel(was, 'procedure', x))}
          />
        </Field>
        <Field label="CUSTOMS PROCESS" required>
          <Select
            value={v.process}
            disabled={!may || !v.procedure}
            placeholder="—"
            options={same(lists.processes)}
            onChange={x => setV(was => withLevel(was, 'process', x))}
          />
        </Field>
      </div>
      <Field label="DECLARATION PROCEDURE" required>
        <Select
          value={v.name}
          disabled={!may || !v.process}
          placeholder="—"
          options={lists.names.map(p => ({ value: String(p.no), label: p.name }))}
          onChange={x => setV(was => withLevel(was, 'name', x))}
        />
      </Field>
      {follows && (
        <div role="status" style={{ fontSize: 13, color: C.text }}>
          <Word>{follows}</Word>
        </div>
      )}
      <div style={{ ...grid, alignItems: 'end' }}>
        {box('authority', 'ZONE AUTHORITY', 'text', true)}
        {box('no', 'PERMIT NUMBER', 'text', true)}
        {box('issued_on', 'ISSUED ON', 'date', true)}
        {box('valid_until', 'VALID UNTIL', 'date')}
        {box('paper', 'PAPER OR FILE NAME')}
      </div>
      <div>
        <Btn disabled={busy || !may || !permitReady(v)} onClick={() => save(v)}>
          SAVE THE PERMIT
        </Btn>
      </div>
    </div>
  )
}

/** The permit of the zone authority: the first paper of every transaction with a zone. The declaration waits for it. */
export function PermitPart({ m }: { m: Opened }) {
  const { permit, facts } = m.file
  if (!permit) return null
  return (
    <>
      <TransferPart m={m} />
      <Card title="PERMIT OF THE ZONE">
        <div style={{ padding: '12px 14px', display: 'grid', gap: 12 }}>
          <Hint>
            The authority of the zone gives a permit for every transaction. The declaration starts from this permit, so
            it comes first. Free zones and economic zones have the same procedure.
          </Hint>
          {permit.now?.late && (
            <div role="alert" style={{ fontSize: 13, color: C.red }}>
              This permit is no longer valid. Enter the new one.
            </div>
          )}
          <PermitForm
            key={`${m.file.file.id} ${JSON.stringify(permit.now)}`}
            of={permit}
            busy={m.busy}
            may={m.home.may_prepare && !facts.submitted}
            save={v => void m.savePermit(v)}
          />
        </div>
      </Card>
    </>
  )
}
