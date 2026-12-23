'use client'
// Above the orders: external organizations without a real tax ID, and new ones that wait for the Logistics Manager.
import { Btn, C, exo, mono } from '@/shared/ui/kit'
import type { Party } from '../lib/ordersShared'
import { sel } from './orderStyles'
import type { OrdersM } from './useOrders'

type RowProps = { m: OrdersM; p: Party }

function TempRow({ m: { editable, busy, verify, setVerify, verifyParty }, p }: RowProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '6px 0',
        flexWrap: 'wrap',
        borderTop: '1px solid rgba(168,85,247,0.15)',
      }}
    >
      <span style={{ fontFamily: exo, fontSize: 14, color: C.text, fontWeight: 600, minWidth: 180 }}>{p.name}</span>
      <span style={{ fontFamily: mono, fontSize: 12, color: C.purple }}>{p.tax_id}</span>
      <span style={{ flex: 1 }} />
      {editable ? (
        <>
          <input
            aria-label={`Tax ID for ${p.name}`}
            placeholder="Real tax ID"
            value={verify[p.id]?.tax || ''}
            onChange={e =>
              setVerify(s => ({
                ...s,
                [p.id]: { tax: e.target.value, country: s[p.id]?.country ?? p.country_code },
              }))
            }
            style={{ ...sel, width: 160 }}
          />
          <input
            aria-label={`Country for ${p.name}`}
            maxLength={2}
            value={verify[p.id]?.country ?? p.country_code}
            onChange={e =>
              setVerify(s => ({
                ...s,
                [p.id]: { tax: s[p.id]?.tax || '', country: e.target.value.toUpperCase() },
              }))
            }
            style={{ ...sel, width: 52 }}
          />
          <Btn small color={C.purple} disabled={busy} onClick={() => verifyParty(p)}>
            VERIFY
          </Btn>
        </>
      ) : (
        <span style={{ fontFamily: mono, fontSize: 12, color: C.purple }}>NOT VERIFIED</span>
      )}
    </div>
  )
}

export function TemporaryIds({ m }: { m: OrdersM }) {
  const { temps } = m
  if (!temps.length) return null
  return (
    <div
      style={{
        background: 'rgba(168,85,247,0.06)',
        border: '1px solid rgba(168,85,247,0.35)',
        borderRadius: 10,
        padding: '12px 16px',
        marginBottom: 14,
      }}
    >
      <div style={{ fontFamily: mono, fontSize: 12, color: C.purple, letterSpacing: '0.03em', marginBottom: 4 }}>
        TEMPORARY EXTERNAL ORGANIZATION IDS TO VERIFY
      </div>
      <div style={{ fontFamily: exo, fontSize: 13, color: C.sec, marginBottom: 8 }}>
        These came without a tax ID. Type the real one; their orders' keys update, and a tax ID already in the portal
        joins that external organization.
      </div>
      {temps.map(p => (
        <TempRow key={p.id} m={m} p={p} />
      ))}
    </div>
  )
}

function PendingRow({ m: { isManager, company, busy, decide }, p }: RowProps) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '6px 0',
        flexWrap: 'wrap',
        borderTop: '1px solid rgba(251,191,36,0.15)',
      }}
    >
      <span style={{ fontFamily: exo, fontSize: 14, color: C.text, fontWeight: 600 }}>{p.name}</span>
      <span style={{ fontFamily: mono, fontSize: 12, color: C.sec }}>
        TAX {p.tax_id} · {p.country_code} · {p.category}
      </span>
      {p.requested_by && (
        <span style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>asked by {p.requested_by}</span>
      )}
      <span style={{ flex: 1 }} />
      {isManager && company ? (
        <>
          <Btn small color={C.green} disabled={busy} onClick={() => decide(p, true)}>
            APPROVE
          </Btn>
          <Btn small variant="ghost" color={C.red} disabled={busy} onClick={() => decide(p, false)}>
            REJECT
          </Btn>
        </>
      ) : (
        <span style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>WAITING</span>
      )}
    </div>
  )
}

export function PendingParties({ m }: { m: OrdersM }) {
  const { pending } = m
  if (!pending.length) return null
  return (
    <div
      style={{
        background: 'rgba(251,191,36,0.06)',
        border: '1px solid rgba(251,191,36,0.35)',
        borderRadius: 10,
        padding: '12px 16px',
        marginBottom: 14,
      }}
    >
      <div style={{ fontFamily: mono, fontSize: 12, color: C.amber, letterSpacing: '0.03em', marginBottom: 8 }}>
        NEW EXTERNAL ORGANIZATIONS AWAITING THE LOGISTICS MANAGER
      </div>
      {pending.map(p => (
        <PendingRow key={p.id} m={m} p={p} />
      ))}
    </div>
  )
}
