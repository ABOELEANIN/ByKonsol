'use client'
import Link from '@/shared/lib/nav'
import { C, exo, mono } from '@/shared/ui/kit'
import { iconBtn } from '../inboxStyles'
import type { InboxM } from '../useInbox'
import { Sign } from '@/shared/ui/Sign'

/** The shipments the open conversation is linked to. */
export function LinkedShipments({ m }: { m: InboxM }) {
  const { shipLinks, unlinkShipment } = m
  if (!shipLinks.length) return null
  return (
    <div
      style={{
        display: 'flex',
        gap: 6,
        flexWrap: 'wrap',
        alignItems: 'center',
        marginBottom: 10,
        fontFamily: exo,
        fontSize: 13,
        color: C.sec,
      }}
    >
      {shipLinks.length > 0 && (
        <span title="The whole conversation is linked: earlier and later emails follow automatically. You can link it to several shipments.">
          Linked to
        </span>
      )}
      {shipLinks.map(l => (
        <span
          key={l.id}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            border: `1px solid ${C.border}`,
            borderRadius: 6,
            paddingBlock: '2px',
            paddingInline: '8px 4px',
          }}
        >
          <Link href={`/shipments/${l.shipment_id}`} style={{ color: C.blue, fontFamily: mono, fontSize: 13 }}>
            <Sign name="hyperlink" /> {l.reference}
          </Link>
          {l.via_link_id && (
            <span
              title="Linked automatically: same email conversation"
              style={{ fontFamily: mono, fontSize: 11, color: C.faint }}
            >
              AUTO
            </span>
          )}
          {(!l.linked_by_agent_id || !!l.via_link_id) && (
            <button title="Unlink from the whole conversation" onClick={() => unlinkShipment(l.id)} style={iconBtn}>
              ✕
            </button>
          )}
        </span>
      ))}
    </div>
  )
}

/** Finds a shipment and links the whole conversation to it. */
export function ShipmentPicker({ m }: { m: InboxM }) {
  const { shipLinks, shipPick, setShipPick, linkShipment } = m
  if (!shipPick) return null
  const { found, why } = shipPick
  return (
    <div
      style={{
        border: `1px solid ${C.blue}`,
        borderRadius: 8,
        padding: 10,
        marginBottom: 12,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
      }}
    >
      <input
        autoFocus
        value={shipPick.q}
        onChange={e => setShipPick({ ...shipPick, q: e.target.value })}
        placeholder="Find a shipment by reference or counterparty"
        onKeyDown={e => {
          if (e.key === 'Escape') setShipPick(null)
        }}
        style={{
          background: 'transparent',
          border: `1px solid ${C.border}`,
          borderRadius: 6,
          padding: '6px 10px',
          color: C.text,
          fontFamily: exo,
          fontSize: 14,
        }}
      />
      {(found || [])
        .filter(f => !shipLinks.some(l => l.shipment_id === f.id))
        .map(f => (
          <button
            key={f.id}
            onClick={() => linkShipment(f.id)}
            style={{
              textAlign: 'start',
              background: 'transparent',
              border: `1px solid ${C.border}`,
              borderRadius: 6,
              padding: '6px 10px',
              cursor: 'pointer',
              color: C.text,
              fontFamily: exo,
              fontSize: 14,
            }}
          >
            <span style={{ fontFamily: mono, fontSize: 13 }}>
              {f.module_code} {f.reference || f.id.slice(0, 8).toUpperCase()}
            </span>
            {f.counterparty_name && <span style={{ color: C.faint }}> · {f.counterparty_name}</span>}
          </button>
        ))}
      {!found?.length && (
        <div style={{ fontFamily: exo, fontSize: 13, color: C.faint }}>
          {why || (found ? 'No shipments match.' : 'Loading…')}
        </div>
      )}
      <div style={{ fontFamily: exo, fontSize: 12, color: C.faint }}>
        The whole conversation is linked: earlier and later emails follow automatically. You can link it to several
        shipments.
      </div>
    </div>
  )
}
