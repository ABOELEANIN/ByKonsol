// The look of the order lists: fields, cells and small labels.
import type { CSSProperties } from 'react'
import { C, exo, mono } from '@/shared/ui/kit'

export const sel: CSSProperties = {
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  color: C.text,
  borderRadius: 6,
  padding: '7px 10px',
  fontFamily: exo,
  fontSize: 13,
}
export const cellIn: CSSProperties = { ...sel, width: '100%', padding: '6px 8px', boxSizing: 'border-box' }
export const th: CSSProperties = {
  padding: '8px 12px',
  textAlign: 'left',
  fontFamily: mono,
  fontSize: 11,
  color: C.faint,
  letterSpacing: '0.03em',
  fontWeight: 400,
  borderBottom: '1px solid var(--byk-border)',
  whiteSpace: 'nowrap',
}
export const td: CSSProperties = {
  padding: '9px 12px',
  fontFamily: exo,
  fontSize: 13,
  color: C.sec,
  borderBottom: '1px solid var(--byk-border)',
  verticalAlign: 'middle',
}
export const num: CSSProperties = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }
export const tag = (label: string, color: string) => (
  <span
    style={{
      fontFamily: mono,
      fontSize: 11,
      color,
      border: `1px solid ${color}55`,
      borderRadius: 3,
      padding: '2px 6px',
      whiteSpace: 'nowrap',
    }}
  >
    {label}
  </span>
)
