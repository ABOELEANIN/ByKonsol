import type { CSSProperties, ReactNode } from 'react'
import { C, exo, mono, orb } from '@/shared/ui/kit'
import { momentText } from '@/shared/lib/when'

export const WIDE: CSSProperties = { gridColumn: '1 / -1' }
export const when = (t: string | null) => (t ? momentText(t) : '—')

/** One number with its name */
export function Stat({
  label,
  value,
  color = C.text,
  note,
}: {
  label: string
  value: string | number
  color?: string
  note?: string
}) {
  return (
    <div style={{ padding: '14px 16px', borderInlineEnd: `1px solid ${C.border}`, minWidth: 140, flex: '1 1 140px' }}>
      <div style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>{label}</div>
      <div style={{ fontFamily: orb, fontSize: 20, color, marginTop: 6 }}>{value}</div>
      {note && <div style={{ fontFamily: exo, fontSize: 13, color: C.faint, marginTop: 4 }}>{note}</div>}
    </div>
  )
}

/** The explanation under a table */
export function Footnote({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        padding: '8px 16px',
        fontFamily: exo,
        fontSize: 13,
        color: C.faint,
        borderTop: `1px solid ${C.border}`,
      }}
    >
      {children}
    </div>
  )
}
