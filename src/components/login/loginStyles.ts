import type { CSSProperties } from 'react'

export const FONT = "'Poppins',sans-serif"

export const inputStyle: CSSProperties = {
  width: '100%',
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  borderRadius: 6,
  color: 'var(--byk-text)',
  padding: '10px 14px',
  fontFamily: FONT,
  fontSize: 14,
  outline: 'none',
}
export const labelStyle: CSSProperties = {
  display: 'block',
  fontFamily: FONT,
  fontSize: 12,
  color: 'var(--byk-sub)',
  letterSpacing: '0.03em',
  marginBottom: 6,
}
/** The buttons of Google, LinkedIn and the organization. */
export const wideButton: CSSProperties = {
  width: '100%',
  minHeight: 44,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 10,
  borderRadius: 6,
  fontFamily: FONT,
  fontWeight: 600,
  fontSize: 14,
}
