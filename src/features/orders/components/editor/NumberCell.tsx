'use client'
import { useState } from 'react'
import { cellIn } from '../orderStyles'

/**
 * An amount in a table of lines. It shows the text as it is typed: made from the number alone, the "0.0" on the way
 * to 0.05 would be shown as empty, and the 5 after it would become a five.
 */
export function NumberCell({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (value: number) => void
}) {
  const [text, setText] = useState('')
  const typed = (parseFloat(text) || 0) === (value || 0)
  return (
    <input
      aria-label={label}
      type="number"
      min={0}
      step="any"
      value={typed ? text : value || ''}
      onChange={e => {
        setText(e.target.value)
        onChange(parseFloat(e.target.value) || 0)
      }}
      style={{ ...cellIn, textAlign: 'right' }}
    />
  )
}
