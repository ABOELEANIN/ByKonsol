import { useState, type ReactNode } from 'react'
import { C } from './kit'

/** One record of a list: its line, and what is inside when it is opened */
export function Fold({ line, children, start = false }: { line: ReactNode; children: ReactNode; start?: boolean }) {
  const [open, setOpen] = useState(start)
  return (
    <section style={{ borderTop: `1px solid ${C.border}` }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{
          ...{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', width: '100%', padding: '12px 14px' },
          ...{ background: 'none', border: 0, color: C.sec, cursor: 'pointer', textAlign: 'start', fontSize: 13 },
        }}
      >
        {line}
      </button>
      {open && <div style={{ display: 'grid', gap: 12, padding: '0 14px 14px' }}>{children}</div>}
    </section>
  )
}
