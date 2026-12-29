import type { CSSProperties } from 'react'
import { font } from '../detail/look'

export const text: CSSProperties = { fontFamily: font, fontSize: 13, color: 'var(--byk-text)' }
export const dim: CSSProperties = { fontFamily: font, fontSize: 12, color: 'var(--byk-dim)' }
export const linkButton: CSSProperties = {
  ...{ fontFamily: font, fontSize: 12, fontWeight: 600, color: '#129AF1', textDecoration: 'none' },
  ...{ border: '1px solid rgba(18,154,241,0.3)', borderRadius: 5, padding: '7px 14px', display: 'inline-block' },
}
export const LATE = '#FB7185'
/** A cell of a table of goods */
export const cell: CSSProperties = { ...text, padding: '9px 14px', borderTop: '1px solid var(--byk-border)' }
