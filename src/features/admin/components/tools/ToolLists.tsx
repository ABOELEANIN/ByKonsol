'use client'
// The second part of the tool drawer: the fields people fill in and the rules to check.
import { useState } from 'react'
import { Btn, C, Field, Input, Select } from '@/shared/ui/kit'
import { FIELD_TYPES, type ToolField } from '@/lib/tools'
import { labelled } from '../../lib/toolSpec'
import { RowButtons } from './parts'
import type { ToolDraftState } from './useToolDraft'

type Props = { m: ToolDraftState }
const replaced = <T,>(rows: T[], i: number, p: Partial<T>) => rows.map((r, j) => (j === i ? { ...r, ...p } : r))

/** The choices as they are typed: written back from the list, a comma could not be deleted and spaces were added. */
function Choices({ options, onChange }: { options: string[]; onChange: (o: string[]) => void }) {
  const [typed, setTyped] = useState(options.join(', '))
  const same = typed.split(',').join() === options.join()
  return (
    <Input
      value={same ? typed : options.join(', ')}
      placeholder="Choices, comma separated"
      onChange={e => {
        setTyped(e.target.value)
        onChange(e.target.value.split(','))
      }}
    />
  )
}

function FieldRow({ f, i, m }: Props & { f: ToolField; i: number }) {
  const fields = m.t.fields || []
  const change = (p: Partial<ToolField>) => m.set({ fields: replaced(fields, i, p) })
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr 130px auto auto', gap: 6, alignItems: 'center' }}>
      <Input value={f.label} placeholder="Label" onChange={e => change(labelled(f, e.target.value))} />
      {f.type === 'DROPDOWN' ? (
        <Choices options={f.options || []} onChange={options => change({ options })} />
      ) : (
        <Input value={f.key} placeholder="key" onChange={e => change({ key: e.target.value })} />
      )}
      <Select
        value={f.type}
        onChange={v => change({ type: v })}
        options={FIELD_TYPES.map(x => ({ value: x, label: x.replace('_', ' ') }))}
      />
      <label
        style={{ fontSize: 12, color: C.sec, display: 'flex', gap: 4, alignItems: 'center', whiteSpace: 'nowrap' }}
      >
        <input type="checkbox" checked={!!f.required} onChange={e => change({ required: e.target.checked })} />
        Required
      </label>
      <RowButtons rows={fields} i={i} change={next => m.set({ fields: next })} remove="Remove field" />
    </div>
  )
}

export function ToolFields({ m }: Props) {
  const fields = m.t.fields || []
  return (
    <Field label={`FIELDS (${fields.length})`}>
      <div style={{ display: 'grid', gap: 6 }}>
        {fields.map((f, i) => (
          <FieldRow key={i} f={f} i={i} m={m} />
        ))}
        <div>
          <Btn
            small
            variant="ghost"
            onClick={() => m.set({ fields: [...fields, { key: '', label: '', type: 'TEXT' }] })}
          >
            + ADD FIELD
          </Btn>
        </div>
      </div>
    </Field>
  )
}

export function ToolRules({ m }: Props) {
  const checks = m.t.checks || []
  return (
    <Field label={`RULES TO CHECK (${checks.length})`}>
      <div style={{ display: 'grid', gap: 6 }}>
        {checks.map((c, i) => (
          <div key={i} style={{ display: 'grid', gridTemplateColumns: '160px 1fr auto', gap: 6, alignItems: 'center' }}>
            <Input
              value={c.category}
              placeholder="Category"
              onChange={e => m.set({ checks: replaced(checks, i, { category: e.target.value }) })}
            />
            <Input
              value={c.rule}
              placeholder="Rule, e.g. Gross weight matches the packing list"
              onChange={e => m.set({ checks: replaced(checks, i, { rule: e.target.value }) })}
            />
            <RowButtons rows={checks} i={i} change={next => m.set({ checks: next })} remove="Remove rule" />
          </div>
        ))}
        <div>
          <Btn small variant="ghost" onClick={() => m.set({ checks: [...checks, { category: '', rule: '' }] })}>
            + ADD RULE
          </Btn>
        </div>
      </div>
    </Field>
  )
}
