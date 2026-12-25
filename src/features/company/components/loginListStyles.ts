import type { CSSProperties } from 'react'
import { C, exo, mono } from '@/shared/ui/kit'

export const selectStyle: CSSProperties = {
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  color: C.text,
  borderRadius: 6,
  padding: '7px 10px',
  fontFamily: exo,
  fontSize: 13,
}
export const th: CSSProperties = {
  padding: '8px 14px',
  textAlign: 'start',
  fontFamily: mono,
  fontSize: 11,
  color: C.faint,
  letterSpacing: '0.03em',
  fontWeight: 400,
  borderBottom: '1px solid var(--byk-border)',
  whiteSpace: 'nowrap',
}
export const td: CSSProperties = {
  padding: '9px 14px',
  fontFamily: exo,
  fontSize: 13,
  color: C.sec,
  borderBottom: '1px solid var(--byk-border)',
  verticalAlign: 'middle',
}
