'use client'
import { font } from './look'

export const head: React.CSSProperties = {
  ...{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em', marginBottom: 8 },
  ...{ borderBottom: '1px solid var(--byk-border)', paddingBottom: 6 },
}
type TickProps = { on: boolean; off?: boolean; one?: string; set: (on: boolean) => void; children: React.ReactNode }
/** A box to tick; `one`: a choice of which only one counts */
export function Tick({ on, off, one, set, children }: TickProps) {
  return (
    <label
      style={{
        ...{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '6px 0', opacity: off ? 0.5 : 1 },
        ...{ fontFamily: font, fontSize: 14, color: 'var(--byk-text)', cursor: off ? 'default' : 'pointer' },
      }}
    >
      <input
        type={one ? 'radio' : 'checkbox'}
        name={one}
        checked={on}
        disabled={off}
        onChange={e => set(e.target.checked)}
      />
      <span style={{ minWidth: 0 }}>{children}</span>
    </label>
  )
}
