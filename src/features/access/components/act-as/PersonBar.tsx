import type { ReactNode } from 'react'
import { Btn, C, exo } from '@/shared/ui/kit'
import { lab } from '../actAsShared'

/** The small bar on top of every page that says as whom one works, with STOP */
export function PersonBar(p: {
  color: string
  title: string
  who: ReactNode
  msg: string
  busy: boolean
  stopText: string
  onStop: () => void
  children?: ReactNode
}) {
  return (
    <div
      className="byk-actbar"
      style={{
        position: 'fixed',
        top: 8,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 10000, // also over My MAP when it fills the window
        background: C.surface,
        border: `2px solid ${p.color}`,
        borderRadius: 8,
        padding: '6px 12px',
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        boxShadow: '0 4px 14px rgba(0,0,0,0.3)',
        maxWidth: '92vw',
        flexWrap: 'wrap',
      }}
    >
      <span className="byk-actbar-lab" style={{ ...lab, color: p.color }}>
        {p.title}
      </span>
      <span style={{ fontFamily: exo, fontSize: 13, fontWeight: 700, color: C.text }}>{p.who}</span>
      {p.children}
      <Btn small color={C.red} disabled={p.busy} onClick={p.onStop}>
        {p.stopText}
      </Btn>
      <Refusal msg={p.msg} />
    </div>
  )
}

/** Why it was refused */
export const Refusal = ({ msg }: { msg: string }) =>
  msg ? (
    <div role="alert" style={{ fontFamily: exo, fontSize: 13, color: C.red, padding: 8 }}>
      {msg}
    </div>
  ) : null
