import type { CSSProperties } from 'react'

const font = "'Poppins',sans-serif"

export const inputStyle: CSSProperties = {
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  borderRadius: 6,
  color: 'var(--byk-text)',
  fontFamily: font,
  fontSize: 14,
  padding: '7px 10px',
  outline: 'none',
  width: '100%',
  boxSizing: 'border-box',
}
export const btnPrimary = (accent: string): CSSProperties => ({
  background: accent,
  color: 'var(--byk-bg)',
  border: 'none',
  borderRadius: 5,
  padding: '6px 14px',
  fontFamily: font,
  fontWeight: 700,
  fontSize: 12,
  letterSpacing: '0.03em',
  cursor: 'pointer',
})
export const btnGhost: CSSProperties = {
  background: 'transparent',
  color: 'var(--byk-sub)',
  border: '1px solid var(--byk-muted)',
  borderRadius: 5,
  padding: '5px 12px',
  fontFamily: font,
  fontSize: 12,
  letterSpacing: '0.03em',
  cursor: 'pointer',
}
export const btnDanger: CSSProperties = {
  background: 'transparent',
  color: '#EF4444',
  border: '1px solid #EF4444',
  borderRadius: 5,
  padding: '5px 10px',
  fontFamily: font,
  fontSize: 12,
  cursor: 'pointer',
}
