import { createClient } from '@/infra/supabase/server'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import { MODULE_COLORS } from '@/shared/lib/modules'

export default async function ProcessMapPage() {
  const me = await getMe()
  if (!me?.isPlatformAdmin && !me?.actingAsManager) redirect('/home')
  const supabase = await createClient()
  const { data: templates } = await supabase
    .from('templates')
    .select('id, name, description, is_default, module_id, modules(code, name), phases(id, steps(id))')
    .order('name')

  const all = templates || []

  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          marginBottom: 20,
          fontFamily: "'Poppins',sans-serif",
          fontSize: 12,
          color: 'var(--byk-dim)',
          letterSpacing: '0.03em',
        }}
      >
        <Link href="/admin" style={{ color: 'var(--byk-dim)', textDecoration: 'none' }}>
          ADMIN
        </Link>
        <span>/</span>
        <span style={{ color: '#6366F1' }}>PROCESS MAP</span>
      </div>

      <div style={{ marginBottom: 24 }}>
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
          PROCESS MAP
        </h1>
        <div
          style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}
        >
          WORKFLOW CONFIGURATION BY MODULE
        </div>
      </div>

      {/* Module tabs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4,1fr)', gap: 10, marginBottom: 24 }}>
        {['FOU', 'FIN', 'LOU', 'LIN'].map(mod => {
          const count = all.filter((t: any) => t.modules?.code === mod).length
          const accent = MODULE_COLORS[mod]
          return (
            <div
              key={mod}
              style={{
                background: 'var(--byk-surface)',
                border: `1px solid ${accent}`,
                borderRadius: 10,
                padding: '16px',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontWeight: 900,
                  fontSize: 18,
                  color: accent,
                  marginBottom: 4,
                }}
              >
                {mod}
              </div>
              <div
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontSize: 12,
                  color: 'var(--byk-dim)',
                  letterSpacing: '0.03em',
                }}
              >
                {count} TEMPLATE{count !== 1 ? 'S' : ''}
              </div>
            </div>
          )
        })}
      </div>

      {/* Template list */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {all.map((t: any) => {
          const moduleCode = t.modules?.code || 'N/A'
          const accent = MODULE_COLORS[moduleCode] || '#38BDF8'
          const phaseCount = Array.isArray(t.phases) ? t.phases.length : 0
          const stepCount = Array.isArray(t.phases)
            ? t.phases.reduce((s: number, p: any) => s + (Array.isArray(p.steps) ? p.steps.length : 0), 0)
            : 0
          return (
            <div
              key={t.id}
              style={{
                background: 'var(--byk-surface)',
                border: '1px solid var(--byk-border)',
                borderRadius: 10,
                padding: '16px 20px',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <span
                  style={{
                    background: accent,
                    color: 'var(--byk-bg)',
                    borderRadius: 3,
                    padding: '2px 8px',
                    fontFamily: "'Poppins',sans-serif",
                    fontWeight: 900,
                    fontSize: 12,
                  }}
                >
                  {moduleCode}
                </span>
                <div>
                  <div
                    style={{
                      fontFamily: "'Poppins',sans-serif",
                      fontWeight: 700,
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
                      letterSpacing: '0.03em',
                      marginTop: 3,
                    }}
                  >
                    {phaseCount} PHASES · {stepCount} STEPS
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {t.is_default && (
                  <span
                    style={{
                      background: 'var(--byk-muted)',
                      color: '#6366F1',
                      borderRadius: 3,
                      padding: '2px 7px',
                      fontFamily: "'Poppins',sans-serif",
                      fontSize: 11,
                    }}
                  >
                    DEFAULT
                  </span>
                )}
                <Link
                  href={`/templates/${t.id}`}
                  style={{
                    color: accent,
                    fontFamily: "'Poppins',sans-serif",
                    fontSize: 12,
                    letterSpacing: '0.03em',
                    textDecoration: 'none',
                  }}
                >
                  VIEW →
                </Link>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
