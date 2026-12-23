'use client'
import { useState, type ReactNode } from 'react'
import { C, exo, mono } from '@/shared/ui/kit'
import type { ComposerModel } from '../../hooks/useComposer'

type RowProps = { label: string; value: string; set: (v: string) => void; placeholder?: string; children?: ReactNode }

function Row({ label, value, set, placeholder, children }: RowProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        borderBottom: `1px solid ${C.border}`,
        padding: '6px 0',
      }}
    >
      <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, width: 40, letterSpacing: '0.03em' }}>
        {label}
      </span>
      <input
        aria-label={label}
        value={value}
        onChange={e => set(e.target.value)}
        placeholder={placeholder}
        style={{
          flex: 1,
          background: 'transparent',
          border: 'none',
          outline: 'none',
          color: C.text,
          fontFamily: exo,
          fontSize: 14,
        }}
      />
      {children}
    </div>
  )
}

const PEOPLE = 'name@company.com, …'

/** To, cc, bcc and the subject. */
export function AddressRows({ m }: { m: ComposerModel }) {
  const [showCc, setShowCc] = useState(!!m.cc)
  return (
    <div>
      <Row label="TO" value={m.to} set={m.setTo} placeholder={PEOPLE}>
        {!showCc && (
          <button
            type="button"
            onClick={() => setShowCc(true)}
            style={{
              background: 'none',
              border: 'none',
              color: C.blue,
              fontFamily: mono,
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            CC / BCC
          </button>
        )}
      </Row>
      {showCc && <Row label="CC" value={m.cc} set={m.setCc} placeholder={PEOPLE} />}
      {showCc && <Row label="BCC" value={m.bcc} set={m.setBcc} placeholder={PEOPLE} />}
      <Row label="SUBJECT" value={m.subject} set={m.setSubject} />
    </div>
  )
}
