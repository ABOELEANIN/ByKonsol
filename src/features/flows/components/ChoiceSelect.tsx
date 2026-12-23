import type { CSSProperties } from 'react'

/** A choice from a fixed list of codes, shown by name; empty = not set */
export default function ChoiceSelect({
  name,
  choices,
  value,
  onChange,
  style,
}: {
  name: string
  choices: Record<string, string>
  value: string | null | undefined
  onChange: (v: string) => void
  style?: CSSProperties
}) {
  return (
    <select aria-label={name} style={style} value={value || ''} onChange={e => onChange(e.target.value)}>
      <option value="">Not set</option>
      {Object.entries(choices).map(([code, label]) => (
        <option key={code} value={code}>
          {label}
        </option>
      ))}
    </select>
  )
}
