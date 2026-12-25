import { useMemo } from 'react'
import { createClient } from '@/infra/supabase/client'
import { Field, Input, Select } from '@/shared/ui/kit'
import { grid, Tick } from '@/shared/ui/register'
import { nameOf } from '../lib/custody'
import { Search } from './custody/Search'

/** A form as it is typed: every value is text until the database reads it */
export type Values = Record<string, string>
export type FieldSpec = {
  key: string
  label: string
  kind?: 'text' | 'number' | 'day' | 'choice' | 'goods' | 'tick'
  required?: boolean
  max?: number
  hint?: string
  options?: { value: string; label: string }[]
  none?: string
  /** Shown only for some values of the form */
  when?: (v: Values) => boolean
}
type Set = (part: Values) => void

function Goods({ value, set }: { value: string; set: (code: string) => void }) {
  const db = useMemo(() => createClient(), [])
  return (
    <Search
      rpc="fn_bom_item_search"
      supabase={db}
      value={value}
      placeholder="Code or name"
      keyOf={h => h.item_code}
      render={h => `${h.item_code} · ${nameOf(h)}`}
      onPick={h => set(h.item_code)}
      onType={() => set('')}
    />
  )
}

function Box({ f, value, put }: { f: FieldSpec; value: string; put: (value: string) => void }) {
  if (f.kind === 'goods') return <Goods value={value} set={put} />
  if (f.kind === 'choice') return <Select value={value} onChange={put} options={f.options ?? []} placeholder={f.none} />
  const type = f.kind === 'number' ? 'number' : f.kind === 'day' ? 'date' : 'text'
  return (
    <Input
      type={type}
      step={type === 'number' ? 'any' : undefined}
      value={value}
      maxLength={type === 'text' ? (f.max ?? 200) : undefined}
      placeholder={f.hint}
      onChange={e => put(e.target.value)}
    />
  )
}

/** The fields of a form from one list, so that every page of customs asks in the same way */
export function Fields({ specs, values, set }: { specs: FieldSpec[]; values: Values; set: Set }) {
  return (
    <div style={{ ...grid, alignItems: 'end' }}>
      {specs
        .filter(f => !f.when || f.when(values))
        .map(f =>
          f.kind === 'tick' ? (
            <Tick key={f.key} on={values[f.key] === 'true'} set={on => set({ [f.key]: String(on) })}>
              {f.label}
            </Tick>
          ) : (
            <Field key={f.key} label={f.label} required={f.required}>
              <Box f={f} value={values[f.key] ?? ''} put={value => set({ [f.key]: value })} />
            </Field>
          ),
        )}
    </div>
  )
}
