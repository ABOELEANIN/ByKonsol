import type { CSSProperties, ReactNode } from 'react'
import Link from 'next/link'
import type { recentShipments, shipmentsSharedWithMe } from '../../pages'
import { Sign } from '@/shared/ui/Sign'

type Shipment = NonNullable<Awaited<ReturnType<typeof recentShipments>>['data']>[number]
type Shared = NonNullable<Awaited<ReturnType<typeof shipmentsSharedWithMe>>['data']>[number]

const moduleColor: Record<string, string> = {
  FOU: '#129AF1',
  FIN: '#8844F5',
  LOU: '#22C55E',
  LIN: '#F97316',
}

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
const wide: CSSProperties = { ...dim, padding: '40px 16px', textAlign: 'center' }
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
const day = (at: string | null) => new Date(at ?? '').toLocaleDateString()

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

function ModuleBadge({ code }: { code: string | null }) {
  const color = moduleColor[code ?? '']
  return (
    <span
      style={{
        fontFamily: font,
        fontSize: 12,
        color: color ?? 'var(--byk-sub)',
        border: `1px solid ${color ?? 'var(--byk-dim)'}44`,
        borderRadius: 4,
        padding: '2px 7px',
        background: `${color ?? 'var(--byk-dim)'}10`,
      }}
    >
      {code}
    </span>
  )
}

function ShipmentRow({ s }: { s: Shipment }) {
  return (
    <tr style={line}>
      <td style={{ ...cell, color: 'var(--byk-text)' }}>
        {nameOf(s.reference, s.id)}
        {s.equipment && (
          <span translate="no" style={{ color: 'var(--byk-sub)' }}>
            {` ${s.equipment}`}
          </span>
        )}
        {s.is_request && (
          <div style={{ fontSize: 11, color: 'var(--byk-dim)' }}>
            <Sign name="shipping-request" /> <span>SHIPPING REQUEST</span>
          </div>
        )}
        {s.asked_by_party && <div style={{ fontSize: 11, color: '#8844F5' }}>CREATED BY THE COUNTERPARTY</div>}
      </td>
      <td style={{ padding: '12px 16px' }}>
        <ModuleBadge code={s.module_code} />
      </td>
      <td style={{ padding: '12px 16px' }}>
        <span style={{ fontFamily: font, fontWeight: 600, fontSize: 13, color: colorOf(s.status) }}>{s.status}</span>
      </td>
      <td style={{ ...cell, color: 'var(--byk-sub)' }}>{s.counterparty_name ?? '—'}</td>
      <td style={dim}>{s.due_at ? day(s.due_at) : '—'}</td>
      <td style={dim}>{day(s.created_at)}</td>
      <td style={{ padding: '12px 16px' }}>
        <Link
          href={`/shipments/${s.id}`}
          style={{
            ...plainLink('#129AF1'),
            fontFamily: font,
            fontSize: 12,
            border: '1px solid rgba(18,154,241,0.3)',
            borderRadius: 4,
            padding: '3px 10px',
          }}
        >
          OPEN →
        </Link>
      </td>
    </tr>
  )
}

/** The newest shipments of the organization. `shipments` is null when there was no answer. */
export function ShipmentTable({ shipments }: { shipments: Shipment[] | null }) {
  return (
    <Table heads={['REF', 'MODULE', 'STATUS', 'COUNTERPARTY', 'DUE', 'DATE', '']}>
      {shipments?.map(s => (
        <ShipmentRow key={s.id} s={s} />
      ))}
      {!shipments?.length && (
        <tr>
          <td colSpan={7} style={wide}>
            {shipments ? (
              'NO SHIPMENTS FOUND — CREATE YOUR FIRST SHIPPING REQUEST'
            ) : (
              <span role="alert">Something went wrong. Please try again.</span>
            )}
          </td>
        </tr>
      )}
    </Table>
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
      <td style={dim}>{day(s.created_at)}</td>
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
