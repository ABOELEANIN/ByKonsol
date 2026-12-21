import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import Link from 'next/link'

const moduleColor: Record<string, string> = {
  FOU: '#38BDF8',
  FIN: '#A855F7',
  LOU: '#22C55E',
  LIN: '#F97316',
}

const statusColor: Record<string, string> = {
  DRAFT: 'var(--byk-dim)',
  PENDING: 'var(--byk-sub)',
  IN_PROGRESS: '#38BDF8',
  ON_HOLD: '#FBBF24',
  COMPLETED: '#22C55E',
  CANCELLED: '#FB7185',
}

export default async function ShipmentsPage() {
  const supabase = await createClient()
  const me = await getMe()
  const TENANT = me?.tenant_id || ''
  const { data: shipments } = await supabase
    .from('v_shipments')
    .select('id, reference, module_code, status, counterparty_name, due_at, created_at')
    .eq('tenant_id', TENANT)
    .order('created_at', { ascending: false })
    .limit(50)
  const { data: sharedWithMe } = await supabase.rpc('fn_shipments_shared_with_me')

  return (
    <div style={{ padding: '28px 32px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 24 }}>
        <div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 900,
              fontSize: 20,
              color: 'var(--byk-text)',
              letterSpacing: '0.03em',
            }}
          >
            SHIPMENTS
          </div>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 13,
              color: 'var(--byk-dim)',
              marginTop: 4,
              letterSpacing: '0.03em',
            }}
          >
            {shipments?.length ?? 0} RECORDS
          </div>
        </div>
        <Link
          href="/shipments/new"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            background: '#38BDF8',
            color: 'var(--byk-bg)',
            border: 'none',
            borderRadius: 6,
            padding: '9px 20px',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 13,
            letterSpacing: '0.03em',
            textDecoration: 'none',
          }}
        >
          + NEW SHIPMENT
        </Link>
      </div>

      {/* Gradient rule */}
      <div
        style={{
          height: 1,
          background: 'linear-gradient(90deg,#38BDF8,#6366F1,#A855F7)',
          marginBottom: 24,
          opacity: 0.4,
        }}
      />

      {/* Table */}
      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 10,
          overflow: 'hidden',
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: 'var(--byk-bg)' }}>
              {['REF', 'MODULE', 'STATUS', 'COUNTERPARTY', 'DUE', 'DATE', ''].map(h => (
                <th
                  key={h}
                  style={{
                    textAlign: 'left',
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 12,
                    color: 'var(--byk-dim)',
                    letterSpacing: '0.03em',
                    padding: '12px 16px',
                    fontWeight: 400,
                    borderBottom: '1px solid var(--byk-border)',
                  }}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {!shipments || shipments.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  style={{
                    padding: '40px 16px',
                    textAlign: 'center',
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 13,
                    color: 'var(--byk-dim)',
                  }}
                >
                  NO SHIPMENTS FOUND — CREATE YOUR FIRST SHIPMENT
                </td>
              </tr>
            ) : (
              shipments.map((s: any) => (
                <tr key={s.id} style={{ borderTop: '1px solid var(--byk-border)' }}>
                  <td
                    style={{
                      padding: '12px 16px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 13,
                      color: 'var(--byk-text)',
                    }}
                  >
                    {s.reference || s.id.slice(0, 8).toUpperCase()}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span
                      style={{
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 12,
                        color: moduleColor[s.module_code] ?? 'var(--byk-sub)',
                        border: `1px solid ${moduleColor[s.module_code] ?? 'var(--byk-dim)'}44`,
                        borderRadius: 4,
                        padding: '2px 7px',
                        background: `${moduleColor[s.module_code] ?? 'var(--byk-dim)'}10`,
                      }}
                    >
                      {s.module_code}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <span
                      style={{
                        fontFamily: "'Poppins',sans-serif",
                        fontWeight: 600,
                        fontSize: 13,
                        color: statusColor[s.status] ?? 'var(--byk-sub)',
                      }}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td
                    style={{
                      padding: '12px 16px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 13,
                      color: 'var(--byk-sub)',
                    }}
                  >
                    {s.counterparty_name ?? '—'}
                  </td>
                  <td
                    style={{
                      padding: '12px 16px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 13,
                      color: 'var(--byk-dim)',
                    }}
                  >
                    {s.due_at ? new Date(s.due_at).toLocaleDateString() : '—'}
                  </td>
                  <td
                    style={{
                      padding: '12px 16px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 13,
                      color: 'var(--byk-dim)',
                    }}
                  >
                    {new Date(s.created_at).toLocaleDateString()}
                  </td>
                  <td style={{ padding: '12px 16px' }}>
                    <Link
                      href={`/shipments/${s.id}`}
                      style={{
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 12,
                        color: '#38BDF8',
                        textDecoration: 'none',
                        border: '1px solid rgba(56,189,248,0.3)',
                        borderRadius: 4,
                        padding: '3px 10px',
                      }}
                    >
                      OPEN →
                    </Link>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {(sharedWithMe?.length ?? 0) > 0 && (
        <div style={{ marginTop: 28 }}>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 14,
              color: 'var(--byk-text)',
              letterSpacing: '0.03em',
              marginBottom: 4,
            }}
          >
            SHARED WITH MY COMPANY
          </div>
          <div style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)', marginBottom: 12 }}>
            Shipments other Portal Clients have put my company on. Open one to see the common milestones and start our
            own process on it.
          </div>
          <div
            style={{
              background: 'var(--byk-surface)',
              border: '1px solid var(--byk-border)',
              borderRadius: 10,
              overflow: 'hidden',
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ background: 'var(--byk-bg)' }}>
                  {['REF', 'SHARED BY', 'OUR ROLE', 'STATUS', 'OUR PROCESS', 'DATE'].map(h => (
                    <th
                      key={h}
                      style={{
                        textAlign: 'left',
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 12,
                        color: 'var(--byk-dim)',
                        letterSpacing: '0.03em',
                        padding: '12px 16px',
                        fontWeight: 400,
                        borderBottom: '1px solid var(--byk-border)',
                      }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(sharedWithMe as any[]).map(s => (
                  <tr key={s.shipment_id} style={{ borderTop: '1px solid var(--byk-border)' }}>
                    <td style={{ padding: '12px 16px', fontFamily: "'Poppins',sans-serif", fontSize: 13 }}>
                      <Link href={`/shipments/${s.shipment_id}`} style={{ color: '#38BDF8', textDecoration: 'none' }}>
                        {s.reference || s.shipment_id.slice(0, 8).toUpperCase()}
                      </Link>
                    </td>
                    <td
                      style={{
                        padding: '12px 16px',
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 13,
                        color: 'var(--byk-text)',
                      }}
                    >
                      {s.owner_name}
                    </td>
                    <td
                      style={{
                        padding: '12px 16px',
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 12,
                        color: '#A855F7',
                      }}
                    >
                      {String(s.role).toUpperCase()}
                    </td>
                    <td
                      style={{
                        padding: '12px 16px',
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 13,
                        color: statusColor[s.status] ?? 'var(--byk-sub)',
                      }}
                    >
                      {s.status}
                    </td>
                    <td style={{ padding: '12px 16px', fontFamily: "'Poppins',sans-serif", fontSize: 13 }}>
                      {s.my_run ? (
                        <Link href={`/shipments/${s.my_run}`} style={{ color: '#22C55E', textDecoration: 'none' }}>
                          OPEN OUR STEPS
                        </Link>
                      ) : (
                        <span style={{ color: 'var(--byk-dim)' }}>NOT STARTED</span>
                      )}
                    </td>
                    <td
                      style={{
                        padding: '12px 16px',
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 13,
                        color: 'var(--byk-dim)',
                      }}
                    >
                      {new Date(s.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
