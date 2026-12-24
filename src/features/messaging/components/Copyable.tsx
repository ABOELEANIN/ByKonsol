'use client'
import { Btn, Field, Input } from '@/shared/ui/kit'
import { useCopy } from '../hooks/useCopy'

/** A value to paste somewhere else, with a button that copies it */
export function Copyable({ label, value }: { label: string; value: string }) {
  const { copied, copy } = useCopy(value)
  return (
    <Field label={label}>
      <div style={{ display: 'flex', gap: 6 }}>
        <Input value={value} readOnly onFocus={e => e.target.select()} />
        <Btn small variant="ghost" onClick={copy}>
          {copied ? 'COPIED' : 'COPY'}
        </Btn>
      </div>
    </Field>
  )
}
