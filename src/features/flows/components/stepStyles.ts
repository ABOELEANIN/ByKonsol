import type { CSSProperties } from 'react'

const font = "'Poppins',sans-serif"

/** The small text above a field of a step. */
export const captionStyle: CSSProperties = {
  fontFamily: font,
  fontSize: 11,
  color: 'var(--byk-dim)',
  letterSpacing: '0.03em',
  marginBottom: 4,
}

/** A check box with its text. */
export const checkStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  fontFamily: font,
  fontSize: 12,
  color: 'var(--byk-sub)',
  cursor: 'pointer',
}

/** A coloured mark behind the name of a step. */
export const badge = (background: string, color: string, side: number): CSSProperties => ({
  background,
  color,
  borderRadius: 3,
  padding: `1px ${side}px`,
  fontFamily: font,
  fontSize: 11,
})
