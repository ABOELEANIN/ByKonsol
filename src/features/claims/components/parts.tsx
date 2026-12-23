import type { CSSProperties, ReactNode } from 'react'
import { Btn, C, Drawer, mono, Panel, Th } from '@/shared/ui/kit'

export const grid: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
  gap: '12px 16px',
}
export const num: CSSProperties = { textAlign: 'end', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }
export const nowrap: CSSProperties = { whiteSpace: 'nowrap' }

/** A name, a number or an amount: never translated */
export const Value = ({ children }: { children: ReactNode }) => <span translate="no">{children}</span>
export const Word = ({ children }: { children: string }) => <span>{children}</span>
export const Hint = ({ children }: { children: string }) => (
  <div style={{ color: C.faint, fontSize: 12, lineHeight: 1.6 }}>{children}</div>
)

export function Table({ heads, children }: { heads: string[]; children: ReactNode }) {
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            {heads.map((h, i) => (
              <Th key={h || i}>{h}</Th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

/** A card that is always open: the tab above it was chosen to see what is in it */
export function Card({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <Panel>
      <div>
        <div
          style={{
            ...{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
            ...{ padding: '10px 16px', borderBottom: `1px solid ${C.border}`, background: C.bg },
          }}
        >
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, letterSpacing: '0.03em' }}>{title}</span>
          {right}
        </div>
        {children}
      </div>
    </Panel>
  )
}

/** A window with CANCEL and SAVE */
export function FormWindow({
  title,
  busy,
  close,
  save,
  extra,
  children,
}: {
  title: string
  busy: boolean
  close: () => void
  save: () => void
  extra?: ReactNode
  children: ReactNode
}) {
  return (
    <Drawer
      open
      onClose={close}
      kicker="GUARANTEES & CLAIMS"
      title={title}
      footer={
        <>
          {extra}
          <Btn variant="ghost" onClick={close} disabled={busy}>
            CANCEL
          </Btn>
          <Btn onClick={save} disabled={busy}>
            {busy ? 'SAVING…' : 'SAVE'}
          </Btn>
        </>
      }
    >
      {children}
    </Drawer>
  )
}
