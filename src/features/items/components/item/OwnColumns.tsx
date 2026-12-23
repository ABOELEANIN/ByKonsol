'use client'
import { type Dispatch, type SetStateAction } from 'react'
import { Field, Input, Select } from '@/shared/ui/kit'
import { fmtAttr, s, type ItemRow, type Meta } from '../../lib/itemForm'
import { lab } from '../itemStyles'

function ColumnInput({
  c,
  v,
  w,
  set,
}: {
  c: Meta['columns'][number]
  v: unknown
  w: boolean
  set: (v: unknown) => void
}) {
  if (!w) return <Input value={fmtAttr(v)} disabled />
  return c.type === 'yesno' ? (
    <Select
      value={v === true ? 'Y' : v === false ? 'N' : ''}
      onChange={(x: string) => set(x === 'Y' ? true : x === 'N' ? false : '')}
      placeholder="—"
      options={[
        { value: 'Y', label: 'Yes' },
        { value: 'N', label: 'No' },
      ]}
    />
  ) : c.type === 'list' && Array.isArray(c.options) ? (
    <Select
      value={s(v)}
      onChange={(x: string) => set(x)}
      placeholder="—"
      options={(c.options as string[]).map(o => ({ value: o, label: o }))}
    />
  ) : (
    <Input
      value={s(v)}
      type={c.type === 'date' ? 'date' : 'text'}
      inputMode={c.type === 'number' ? 'decimal' : undefined}
      onChange={e => set(e.target.value)}
    />
  )
}

/** The columns that the organization added itself */
export function OwnColumns({
  f,
  meta,
  w,
  setF,
}: {
  f: ItemRow
  meta: Meta
  w: boolean
  setF: Dispatch<SetStateAction<ItemRow>>
}) {
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ ...lab, color: '#6366F1', margin: '6px 0' }}>YOUR ORGANIZATION&apos;S COLUMNS</div>
      {meta.columns.map(c => (
        <Field key={c.key} label={c.label.toUpperCase()} required={c.required}>
          <ColumnInput
            c={c}
            v={f.attrs?.[c.key]}
            w={w}
            set={v => setF(x => ({ ...x, attrs: { ...x.attrs, [c.key]: v } }))}
          />
        </Field>
      ))}
    </div>
  )
}
