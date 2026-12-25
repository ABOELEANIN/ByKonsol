'use client'
// The choice between entering by hand and reading from a source, on the cards of ALL SETTINGS.
import type { CSSProperties, ReactNode } from 'react'
import type { EntryMode } from '@/shared/lib/entryMode'
import { Switch } from './kit'

const pop = "'Poppins',sans-serif"
const part: CSSProperties = { padding: '12px 20px', borderBottom: '1px solid var(--byk-border)' }

const toMode = (manual: boolean, source: boolean): EntryMode =>
  manual && source ? 'BOTH' : manual ? 'MANUAL' : 'SOURCE'

/** What the card is about */
export const EntryIntro = ({ children }: { children: ReactNode }) => (
  <div style={{ ...part, fontFamily: pop, fontSize: 12, color: 'var(--byk-dim)' }}>{children}</div>
)

type WaysProps = {
  title: string
  val: EntryMode
  set: (m: EntryMode) => void
  flash: (message: string, ok?: boolean) => void
  /** What each switch means, and what is said when both would be off */
  words: { manual: string; source: string; last: string }
}
/** The two switches of one kind of data; at least one stays on */
export function EntryWays({ title, val, set, flash, words }: WaysProps) {
  const manual = val !== 'SOURCE',
    source = val !== 'MANUAL'
  const choose = (m: boolean, s: boolean) => (m || s ? set(toMode(m, s)) : flash(words.last, false))
  const row = (on: boolean, flip: () => void, label: string, sub: string) => (
    <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start', marginBottom: 12 }}>
      <Switch on={on} onClick={flip} label={label} />
      <span>
        <span style={{ fontFamily: pop, fontSize: 13, color: on ? 'var(--byk-text)' : 'var(--byk-dim)' }}>{label}</span>
        <span style={{ display: 'block', fontFamily: pop, fontSize: 12, color: 'var(--byk-dim)' }}>{sub}</span>
      </span>
    </div>
  )
  return (
    <div style={part}>
      <div
        style={{ fontFamily: pop, fontSize: 12, color: 'var(--byk-sub)', letterSpacing: '0.03em', marginBottom: 10 }}
      >
        {title}
      </div>
      {row(manual, () => choose(!manual, source), 'MANUAL ENTRY', words.manual)}
      {row(source, () => choose(manual, !source), 'READ FROM A SOURCE', words.source)}
    </div>
  )
}
