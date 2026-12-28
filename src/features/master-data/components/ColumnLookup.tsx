'use client'
// The field of an own column of the type Lookup: found by typing, chosen from the list, never typed freely.
import dynamic from 'next/dynamic'
import { Input } from '@/shared/ui/kit'

// most organizations have no such column: the picker is loaded with the first one
const LookupInput = dynamic(() => import('@/features/work/forms').then(m => m.LookupInput), {
  loading: () => <Input aria-label="Loading…" disabled />,
})

type Props = {
  /** public.organization_columns.id: the database looks up which list the column uses and whose records it may offer */
  column: string
  label: string
  value: unknown
  onChange: (v: string) => void
  disabled?: boolean
  over?: boolean
}
export function ColumnLookup({ column, label, value, onChange, disabled, over }: Props) {
  return (
    <LookupInput
      cfg={{ table: `column.${column}`, column, value: '', show: ['name'] }}
      {...{ label, disabled, over }}
      value={String(value ?? '')}
      onChange={v => onChange(v)}
    />
  )
}
