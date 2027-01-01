import type { CSSProperties, ReactNode } from 'react'
import Link from '@/shared/lib/nav'
import { When } from '@/shared/ui/TimeZone'
import type { shipmentsSharedWithMe } from '../../pages'

export type Shared = NonNullable<Awaited<ReturnType<typeof shipmentsSharedWithMe>>['data']>[number]

const statusColor: Record<string, string> = {
  DRAFT: 'var(--byk-dim)',
  PENDING: 'var(--byk-sub)',
  IN_PROGRESS: '#129AF1',
  ON_HOLD: '#FBBF24',
  COMPLETED: '#22C55E',
  CANCELLED: '#FB7185',
}
const colorOf = (status: string | null) => statusColor[status ?? ''] ?? 'var(--byk-sub)'

const font = "'Poppins',sans-serif"
const cell: CSSProperties = { padding: '12px 16px', fontFamily: font, fontSize: 13 }
const dim: CSSProperties = { ...cell, color: 'var(--byk-dim)' }
const head: CSSProperties = {
  ...dim,
  textAlign: 'start',
  fontSize: 12,
  letterSpacing: '0.03em',
  fontWeight: 400,
  borderBottom: '1px solid var(--byk-border)',
}
const frame: CSSProperties = {
  background: 'var(--byk-surface)',
  border: '1px solid var(--byk-border)',
  borderRadius: 10,
  overflow: 'hidden',
}
const line: CSSProperties = { borderTop: '1px solid var(--byk-border)' }
const plainLink = (color: string): CSSProperties => ({ color, textDecoration: 'none' })

/** The reference of a shipment, or the first signs of its id. */
const nameOf = (reference: string | null, id: string | null) => reference || (id ?? '').slice(0, 8).toUpperCase()

function Table({ heads, children }: { heads: string[]; children: ReactNode }) {
  return (
    <div style={frame}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr style={{ background: 'var(--byk-bg)' }}>
            {heads.map(h => (
              <th key={h} style={head}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

function SharedRow({ s, external }: { s: Shared; external: boolean }) {
  return (
    <tr style={line}>
      <td style={cell}>
        <Link href={`/shipments/${s.shipment_id}`} style={plainLink('#129AF1')}>
          {nameOf(s.reference, s.shipment_id)}
        </Link>
      </td>
      <td style={{ ...cell, color: 'var(--byk-text)' }}>{s.owner_name}</td>
      <td style={{ ...cell, fontSize: 12, color: '#8844F5' }}>{String(s.role).toUpperCase()}</td>
      <td style={{ ...cell, color: colorOf(s.status) }}>{s.status}</td>
      {!external && (
        <td style={cell}>
          {s.my_run ? (
            <Link href={`/shipments/${s.my_run}`} style={plainLink('#22C55E')}>
              OPEN OUR STEPS
            </Link>
          ) : (
            <span style={{ color: 'var(--byk-dim)' }}>NOT STARTED</span>
          )}
        </td>
      )}
      <td style={dim}>
        <When at={s.created_at} day />
      </td>
    </tr>
  )
}

/** Shipments of other portal customers the organization has a part in. An external organization has no own process on them. */
export function SharedTable({ shipments, external = false }: { shipments: Shared[]; external?: boolean }) {
  return (
    <div style={{ marginTop: 28 }}>
      <div
        style={{
          fontFamily: font,
          fontWeight: 700,
          fontSize: 14,
          color: 'var(--byk-text)',
          letterSpacing: '0.03em',
          marginBottom: 4,
        }}
      >
        SHARED WITH MY ORGANIZATION
      </div>
      <div style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)', marginBottom: 12 }}>
        {external
          ? 'Shipments my organization takes part in. Open one to see the common milestones.'
          : 'Shipments other Portal Customers have put my organization on. Open one to see the common milestones and start our own process on it.'}
      </div>
      <Table heads={['REF', 'SHARED BY', 'OUR ROLE', 'STATUS', ...(external ? [] : ['OUR PROCESS']), 'DATE']}>
        {shipments.map(s => (
          <SharedRow key={s.shipment_id} s={s} external={external} />
        ))}
      </Table>
    </div>
  )
}
