import Link from 'next/link'
import type { myTenders } from '../../data/pages'
import { Sign } from '@/shared/ui/Sign'
import { Moment } from '../detail/fields'
import { font } from '../detail/look'

type Request = NonNullable<Awaited<ReturnType<typeof myTenders>>['data']>[number]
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

/** MY PORTAL of a service provider: the spot quotes it is asked for (docs/adr/0040) */
export function RequestList({ requests }: { requests: Request[] }) {
  return (
    <section aria-label="REQUESTS FOR A SPOT QUOTE" style={{ marginTop: 28 }}>
      <div style={{ fontFamily: font, fontWeight: 700, fontSize: 14, color: 'var(--byk-text)', marginBottom: 12 }}>
        <Sign name="the-tender" size={26} /> <span>REQUESTS FOR A SPOT QUOTE</span>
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
              {['TENDER', 'FROM', 'MODE', 'ANSWER UNTIL', 'STATUS', 'YOUR QUOTE REFERENCE'].map(h => (
                <th key={h} style={top}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {requests.map(r => (
              <tr key={r.id}>
                <td translate="no" style={cell}>
                  <Link href={`/portal/tenders/${r.id}`} style={{ color: '#129AF1', textDecoration: 'none' }}>
                    {r.tender_no}
                  </Link>
                </td>
                <td translate="no" style={cell}>
                  {r.from_name}
                </td>
                <td translate="no" style={cell}>
                  {[r.module, r.mot].filter(Boolean).join(' · ')}
                </td>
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
          </tbody>
        </table>
      </div>
    </section>
  )
}
