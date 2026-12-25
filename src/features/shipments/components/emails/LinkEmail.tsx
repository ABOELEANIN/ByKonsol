'use client'
import { useState } from 'react'
import { Btn, C, exo } from '@/shared/ui/kit'
import { useEmailSearch, type ShipmentEmailsState } from '../../hooks/useShipmentEmails'
import { notLinkedYet, type EmailThread } from '../../lib/shipmentEmails'
import { when } from './when'

/** Searches the e-mails of the person and links one to the shipment. */
export function LinkEmail({ m, onClose }: { m: ShipmentEmailsState; onClose: () => void }) {
  const [q, setQ] = useState('')
  const { found, failed } = useEmailSearch(q)
  const shown = notLinkedYet(found || [], m.rows || [])
  const note = failed || (found === null ? 'Loading…' : shown.length === 0 ? 'No emails match.' : '')
  const pick = async (t: EmailThread) => {
    if (await m.link(t)) onClose()
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 6 }}>
        <input
          autoFocus
          value={q}
          onChange={e => setQ(e.target.value)}
          placeholder="Search your emails by subject or sender"
          onKeyDown={e => {
            if (e.key === 'Escape') onClose()
          }}
          style={{
            flex: 1,
            background: 'transparent',
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            padding: '6px 10px',
            color: C.text,
            fontFamily: exo,
            fontSize: 14,
          }}
        />
        <Btn small variant="ghost" onClick={onClose}>
          Cancel
        </Btn>
      </div>
      {shown.map(f => (
        <button
          key={f.id}
          disabled={m.busy === f.id}
          onClick={() => pick(f)}
          style={{
            textAlign: 'start',
            background: 'transparent',
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            padding: '7px 10px',
            cursor: 'pointer',
            color: C.text,
            fontFamily: exo,
            fontSize: 14,
          }}
        >
          {f.subject || '(no subject)'}{' '}
          <span style={{ color: C.faint, fontSize: 13 }}>
            · {f.from_address} · {when(f.last_message_at)}
          </span>
        </button>
      ))}
      {note && (
        <div role={failed ? 'alert' : undefined} style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
          {note}
        </div>
      )}
    </div>
  )
}
