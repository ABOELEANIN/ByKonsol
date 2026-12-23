import { createClient } from '@/infra/supabase/server'
import { companyRows } from '@/infra/session/companies'
import { needed } from '@/shared/lib/answers'

export default async function TenantsPage() {
  const supabase = await createClient()
  const tenants = needed(
    await companyRows(supabase)
      .select('*')
      .neq('account_type', 'none')
      .order('is_platform', { ascending: false })
      .order('name', { ascending: true }),
  )
  const all = tenants || []

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 24 }}>
        <div>
          <h1
            style={{
              margin: '0 0 4px',
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 20,
              color: 'var(--byk-text)',
              letterSpacing: '0.01em',
            }}
          >
            TENANTS
          </h1>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
            }}
          >
            {all.length} TENANT{all.length !== 1 ? 'S' : ''}
          </div>
        </div>
      </div>

      <div
        style={{
          background: 'var(--byk-surface)',
          border: '1px solid var(--byk-border)',
          borderRadius: 10,
          overflow: 'hidden',
        }}
      >
        {all.length === 0 ? (
          <div
            style={{
              padding: '48px 24px',
              textAlign: 'center',
              fontFamily: "'Poppins',sans-serif",
              fontSize: 13,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
            }}
          >
            NO TENANTS FOUND
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--byk-border)', background: 'var(--byk-bg)' }}>
                {['NAME', 'SLUG', 'PLAN', 'STATUS', 'CREATED'].map(h => (
                  <th
                    key={h}
                    style={{
                      padding: '10px 14px',
                      textAlign: 'left',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      color: 'var(--byk-dim)',
                      letterSpacing: '0.03em',
                      fontWeight: 400,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {all.map(t => (
                <tr key={t.id} style={{ borderBottom: '1px solid var(--byk-border)' }}>
                  <td style={{ padding: '10px 14px' }}>
                    <div
                      style={{
                        fontFamily: "'Poppins',sans-serif",
                        fontWeight: 600,
                        fontSize: 14,
                        color: 'var(--byk-text)',
                      }}
                    >
                      {t.name}
                    </div>
                    <div
                      style={{
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 12,
                        color: 'var(--byk-dim)',
                        marginTop: 2,
                      }}
                    >
                      {t.id?.slice(0, 8)}...
                    </div>
                  </td>
                  <td
                    style={{
                      padding: '10px 14px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 13,
                      color: '#6366F1',
                      letterSpacing: '0.03em',
                    }}
                  >
                    {(t as { slug?: string }).slug || '—'}
                  </td>
                  <td style={{ padding: '10px 14px' }}>
                    <span
                      style={{
                        border: '1px solid var(--byk-muted)',
                        color: '#38BDF8',
                        borderRadius: 3,
                        padding: '2px 7px',
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 12,
                        letterSpacing: '0.03em',
                      }}
                    >
                      {t.plan || 'STANDARD'}
                    </span>
                  </td>
                  <td style={{ padding: '10px 14px' }}>
                    <span
                      style={{
                        color: t.is_active ? '#22C55E' : 'var(--byk-dim)',
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 12,
                      }}
                    >
                      {t.is_active ? '● ACTIVE' : '○ INACTIVE'}
                    </span>
                  </td>
                  <td
                    style={{
                      padding: '10px 14px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      color: 'var(--byk-dim)',
                    }}
                  >
                    {t.created_at ? new Date(t.created_at).toLocaleDateString() : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
