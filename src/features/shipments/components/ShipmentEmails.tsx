'use client'
import { useState } from 'react'
import { Btn, C, exo, mono, useToast } from '@/shared/ui/kit'
import { CollapseCard } from '@/shared/ui/Collapse'
import { useShipmentEmails } from '../hooks/useShipmentEmails'
import { needsPerson } from '../lib/shipmentEmails'
import { EmailRowView } from './emails/EmailRowView'
import { LinkEmail } from './emails/LinkEmail'
import { Sign } from '@/shared/ui/PageIcon'

/** Every email linked to one shipment, with the AI's status for emails it started. */
export default function ShipmentEmails({ shipmentId }: { shipmentId: string }) {
  const { flash, node } = useToast()
  const m = useShipmentEmails(shipmentId, flash)
  const [picking, setPicking] = useState(false)
  const rows = m.rows || []
  const attention = rows.filter(r => needsPerson(r.agent)).length

  return (
    <CollapseCard
      id="shipment-emails"
      style={{ padding: '20px 24px', marginBottom: 20 }}
      headerStyle={{ marginBottom: 12 }}
      header={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1 }}>
          <span
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              color: 'var(--byk-text)',
              letterSpacing: '0.03em',
            }}
          >
            EMAILS
          </span>
          <span style={{ fontFamily: mono, fontSize: 12, color: C.faint }}>{m.rows ? m.rows.length : ''}</span>
          {attention > 0 && (
            <span
              style={{
                fontFamily: mono,
                fontSize: 12,
                color: C.amber,
                border: `1px solid ${C.amber}`,
                borderRadius: 4,
                padding: '1px 6px',
              }}
            >
              <Sign name="warning" /> {attention} NEED A PERSON
            </span>
          )}
        </div>
      }
    >
      {node}
      {m.failed && (
        <div role="alert" style={{ fontFamily: exo, fontSize: 14, color: C.sec, paddingBottom: 8 }}>
          {m.failed}{' '}
          <Btn small variant="ghost" onClick={m.load}>
            Try again
          </Btn>
        </div>
      )}
      {!m.rows ? (
        !m.failed && <div style={{ fontFamily: mono, fontSize: 13, color: C.faint }}>Loading…</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
          {!rows.length && (
            <div style={{ fontFamily: exo, fontSize: 14, color: C.sec, padding: '4px 0 10px' }}>
              No emails linked yet. Link one from here or from the Inbox; the whole conversation follows (earlier and
              later emails), and emails the AI sends for this shipment appear here by themselves.
            </div>
          )}
          {rows.map(r => (
            <EmailRowView key={r.id} row={r} m={m} />
          ))}
          <div style={{ borderTop: rows.length ? `1px solid ${C.border}` : undefined, paddingTop: 10 }}>
            {picking ? (
              <LinkEmail m={m} onClose={() => setPicking(false)} />
            ) : (
              <Btn small variant="ghost" onClick={() => setPicking(true)}>
                + Link another email
              </Btn>
            )}
          </div>
        </div>
      )}
    </CollapseCard>
  )
}
