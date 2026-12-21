import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { CollapseCard } from '@/shared/ui/Collapse'

const moduleConfig = [
  { code: 'FOU', label: 'Foreign Outbound', color: '#38BDF8' },
  { code: 'FIN', label: 'Foreign Inbound', color: '#A855F7' },
  { code: 'LOU', label: 'Local Outbound', color: '#22C55E' },
  { code: 'LIN', label: 'Local Inbound', color: '#F97316' },
]

export default async function DashboardPage() {
  const supabase = await createClient()
  const me = await getMe()
  const TENANT = me?.tenant_id || ''
  const { data: shipments } = await supabase
    .from('v_shipments')
    .select('id, module_code, status, created_at')
    .eq('tenant_id', TENANT)
    .order('created_at', { ascending: false })
    .limit(100)

  const total = shipments?.length ?? 0
  const active = shipments?.filter(s => !['COMPLETED', 'CANCELLED'].includes(s.status ?? '')).length ?? 0
  const completed = shipments?.filter(s => s.status === 'COMPLETED').length ?? 0

  const byModule = moduleConfig.map(m => ({
    ...m,
    count: shipments?.filter(s => s.module_code === m.code).length ?? 0,
  }))

  const recent = shipments?.slice(0, 8) ?? []

  const card: React.CSSProperties = {
    background: 'var(--byk-surface)',
    border: '1px solid var(--byk-border)',
    borderRadius: 10,
    padding: '20px 24px',
  }

  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <div style={{ marginBottom: 28 }}>
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 900,
            fontSize: 20,
            color: 'var(--byk-text)',
            letterSpacing: '0.03em',
          }}
        >
          DASHBOARD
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
          LOGISTICS OPERATIONS OVERVIEW
        </div>
      </div>

      <div
        style={{
          height: 1,
          background: 'linear-gradient(90deg,#38BDF8,#6366F1,#A855F7)',
          marginBottom: 28,
          opacity: 0.4,
        }}
      />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: 16, marginBottom: 24 }}>
        {[
          { label: 'TOTAL SHIPMENTS', value: total, color: '#38BDF8' },
          { label: 'ACTIVE', value: active, color: '#22C55E' },
          { label: 'COMPLETED', value: completed, color: '#A855F7' },
        ].map(k => (
          <div key={k.label} style={{ ...card, borderTop: `2px solid ${k.color}` }}>
            <div
              style={{
                fontFamily: "'Poppins',sans-serif",
                fontSize: 12,
                color: 'var(--byk-dim)',
                letterSpacing: '0.03em',
                marginBottom: 8,
              }}
            >
              {k.label}
            </div>
            <div style={{ fontFamily: "'Poppins',sans-serif", fontWeight: 900, fontSize: 36, color: k.color }}>
              {k.value}
            </div>
          </div>
        ))}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 16, marginBottom: 28 }}>
        {byModule.map(m => (
          <div key={m.code} style={{ ...card, borderLeft: `3px solid ${m.color}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <span
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontWeight: 400,
                  fontSize: 13,
                  color: m.color,
                  border: `1px solid ${m.color}44`,
                  borderRadius: 4,
                  padding: '2px 7px',
                  background: `${m.color}12`,
                }}
              >
                {m.code}
              </span>
            </div>
            <div style={{ fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-sub)', marginBottom: 6 }}>
              {m.label}
            </div>
            <div style={{ fontFamily: "'Poppins',sans-serif", fontWeight: 900, fontSize: 28, color: m.color }}>
              {m.count}
            </div>
          </div>
        ))}
      </div>

      <CollapseCard
        id="recent-shipments"
        style={card}
        headerStyle={{ marginBottom: 16 }}
        header={
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontWeight: 700,
              fontSize: 13,
              color: 'var(--byk-text)',
              letterSpacing: '0.03em',
            }}
          >
            RECENT SHIPMENTS
          </div>
        }
      >
        {recent.length === 0 ? (
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 13,
              color: 'var(--byk-dim)',
              textAlign: 'center',
              padding: '24px 0',
            }}
          >
            NO SHIPMENTS YET
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                {['REF', 'MODULE', 'STATUS', 'DATE'].map(h => (
                  <th
                    key={h}
                    style={{
                      textAlign: 'left',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 12,
                      color: 'var(--byk-dim)',
                      letterSpacing: '0.03em',
                      paddingBottom: 10,
                      fontWeight: 400,
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {recent.map((s: any) => {
                const mod = moduleConfig.find(m => m.code === s.module_code)
                return (
                  <tr key={s.id} style={{ borderTop: '1px solid var(--byk-border)' }}>
                    <td
                      style={{
                        padding: '10px 0',
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 13,
                        color: 'var(--byk-sub)',
                      }}
                    >
                      {(s.reference || s.id.slice(0, 8)).toUpperCase()}
                    </td>
                    <td style={{ padding: '10px 0' }}>
                      <span
                        style={{
                          fontFamily: "'Poppins',sans-serif",
                          fontSize: 12,
                          color: mod?.color ?? 'var(--byk-sub)',
                          border: `1px solid ${mod?.color ?? 'var(--byk-dim)'}44`,
                          borderRadius: 4,
                          padding: '2px 6px',
                          background: `${mod?.color ?? 'var(--byk-dim)'}10`,
                        }}
                      >
                        {s.module_code}
                      </span>
                    </td>
                    <td
                      style={{
                        padding: '10px 0',
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 13,
                        color: 'var(--byk-sub)',
                      }}
                    >
                      {s.status}
                    </td>
                    <td
                      style={{
                        padding: '10px 0',
                        fontFamily: "'Poppins',sans-serif",
                        fontSize: 13,
                        color: 'var(--byk-dim)',
                      }}
                    >
                      {new Date(s.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </CollapseCard>
    </div>
  )
}
