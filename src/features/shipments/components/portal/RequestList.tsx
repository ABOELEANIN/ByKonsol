import Link from '@/shared/lib/nav'
import type { myBookings, myTenders } from '../../data/pages'
import { Sign, type SignName } from '@/shared/ui/Sign'
import { Moment } from '../detail/fields'
import { font } from '../detail/look'

type Request = NonNullable<Awaited<ReturnType<typeof myTenders>>['data']>[number]
export type Booking = NonNullable<Awaited<ReturnType<typeof myBookings>>['data']>[number]
const cell: React.CSSProperties = {
  ...{ padding: '12px 16px', textAlign: 'start', fontFamily: font, fontSize: 13, color: 'var(--byk-text)' },
  ...{ borderBottom: '1px solid var(--byk-border)' },
}
const top: React.CSSProperties = { ...cell, fontSize: 12, fontWeight: 400, color: 'var(--byk-dim)' }

function Standing({ r }: { r: Request }) {
  if (r.answered_at) return <span style={{ color: '#22C55E' }}>QUOTE SENT</span>
  if (!r.is_open) return <span style={{ color: 'var(--byk-dim)' }}>CLOSED</span>
  return <span style={{ color: '#F97316', fontWeight: 700 }}>WAITS FOR YOUR QUOTE</span>
}

function Table({
  title,
  icon,
  heads,
  rows,
}: {
  title: string
  icon: SignName
  heads: string[]
  rows: React.ReactNode
}) {
  return (
    <section aria-label={title} style={{ marginTop: 28 }}>
      <div style={{ fontFamily: font, fontWeight: 700, fontSize: 14, color: 'var(--byk-text)', marginBottom: 12 }}>
        <Sign name={icon} size={26} /> <span>{title}</span>
      </div>
      <div
        style={{
          ...{ overflowX: 'auto', background: 'var(--byk-surface)', borderRadius: 10 },
          border: '1px solid var(--byk-border)',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              {heads.map(h => (
                <th key={h} style={top}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>{rows}</tbody>
        </table>
      </div>
    </section>
  )
}

type FirstProps = {
  href: string
  name: string | null
  no?: string | null
  r: Pick<Request, 'from_name' | 'module' | 'mot'>
}
const First = ({ href, name, no, r }: FirstProps) => (
  <>
    <td translate="no" style={cell}>
      <Link href={href} style={{ color: '#129AF1', textDecoration: 'none' }}>
        {name}
      </Link>
      {no && <div style={{ fontSize: 12, color: 'var(--byk-dim)' }}>{no}</div>}
    </td>
    <td translate="no" style={cell}>
      {r.from_name}
    </td>
    <td translate="no" style={cell}>
      {[r.module, r.mot].filter(Boolean).join(' · ')}
    </td>
  </>
)

/** MY PORTAL of a service provider: the spot quotes it is asked for (docs/adr/0040) */
export function RequestList({ requests }: { requests: Request[] }) {
  return (
    <Table
      title="REQUESTS FOR A SPOT QUOTE"
      icon="the-tender"
      heads={['TENDER', 'FROM', 'MODE', 'ANSWER UNTIL', 'STATUS', 'YOUR QUOTE REFERENCE']}
      rows={requests.map(r => (
        <tr key={r.id}>
          <First href={`/portal/tenders/${r.id}`} name={r.tender_no} r={r} />
          <td style={cell}>
            <Moment at={r.due_at} />
          </td>
          <td style={cell}>
            <Standing r={r} />
          </td>
          <td translate="no" style={cell}>
            {r.quote_ref ?? '—'}
          </td>
        </tr>
      ))}
    />
  )
}

const todo: React.CSSProperties = {
  ...{ display: 'inline-block', padding: '7px 14px', borderRadius: 6, background: '#F97316', color: '#111827' },
  ...{ fontFamily: font, fontWeight: 700, fontSize: 12, textDecoration: 'none' },
}
export function Booked({ b }: { b: Pick<Booking, 'id' | 'is_open' | 'blank' | 'answered_at'> }) {
  if (b.answered_at) return <span style={{ color: '#22C55E' }}>ANSWERED</span>
  if (!b.is_open) return <span style={{ color: 'var(--byk-dim)' }}>CLOSED</span>
  return (
    <Link href={`/portal/bookings/${b.id}`} style={todo}>
      {b.blank ? 'FILL IN THE DETAILS' : 'CONFIRM THE BOOKING'}
    </Link>
  )
}

/** MY PORTAL of a service provider: the bookings that are requested from it (docs/adr/0055) */
export function BookingList({ bookings }: { bookings: Booking[] }) {
  return (
    <Table
      title="BOOKING REQUESTS"
      icon="the-shipment"
      heads={['SHIPMENT', 'FROM', 'MODE', 'REQUESTED ON', 'STATUS']}
      rows={bookings.map(b => (
        <tr key={b.id}>
          <First href={`/portal/bookings/${b.id}`} name={b.reference} no={b.no} r={b} />
          <td style={cell}>
            <Moment at={b.sent_at} />
          </td>
          <td style={cell}>
            <Booked b={b} />
          </td>
        </tr>
      ))}
    />
  )
}
