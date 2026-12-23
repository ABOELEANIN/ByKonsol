import type { CSSProperties } from 'react'

export const grid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
  gap: '12px 16px',
}
export const select: CSSProperties = {
  width: '100%',
  background: 'var(--byk-bg)',
  border: '1px solid var(--byk-border)',
  borderRadius: 6,
  padding: '9px 12px',
  color: 'var(--byk-text)',
  fontSize: 14,
}
