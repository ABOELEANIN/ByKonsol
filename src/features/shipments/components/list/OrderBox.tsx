'use client'
import { useState, type ReactNode } from 'react'
import { PlusBox } from '@/shared/ui/Collapse'
import { dim, text } from './look'

/** `words`: the value is a text of the app, in the language of the reader */
export const Said = ({ label, value, words = false }: { label: string; value: string; words?: boolean }) => (
  <span style={text}>
    <span style={dim}>{label}</span> <span translate={words ? undefined : 'no'}>{value}</span>
  </span>
)

type Props = { no: string; notes: string | null; facts: ReactNode; children: ReactNode }
/** One order under its number: closed at first, then its notes and its goods */
export function OrderBox({ no, notes, facts, children }: Props) {
  const [open, setOpen] = useState(false)
  return (
    <section aria-label={no} style={{ border: '1px solid var(--byk-border)', borderRadius: 8, marginBottom: 8 }}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{
          ...{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px 18px', width: '100%' },
          ...{ background: 'none', border: 'none', cursor: 'pointer', textAlign: 'start', padding: '10px 14px' },
        }}
      >
        <PlusBox open={open} color="#129AF1" />
        <span translate="no" style={{ ...text, fontWeight: 700 }}>
          {no}
        </span>
        {facts}
      </button>
      {open && (
        <div style={{ padding: '0 14px 14px' }}>
          {notes && (
            <p style={{ ...text, margin: '0 0 10px', whiteSpace: 'pre-wrap' }}>
              <Said label="Notes" value={notes} />
            </p>
          )}
          {children}
        </div>
      )}
    </section>
  )
}
