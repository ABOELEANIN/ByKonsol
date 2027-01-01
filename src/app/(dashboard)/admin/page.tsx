import Link from '@/shared/lib/nav'
import { PageIcon } from '@/shared/ui/PageIcon'
import { Sign } from '@/shared/ui/Sign'
import { getMe } from '@/infra/session/me'

const ADMIN_ONLY = ['/admin/master-data', '/admin/change-log', '/admin/tools', '/admin/engineering-health']

const adminModules = [
  {
    href: '/admin/process-map',
    label: 'PROCESS MAP',
    desc: 'Workflow phases and step configuration',
    color: '#4754E8',
  },
  {
    href: '/admin/master-data',
    label: 'MASTER DATA',
    desc: 'Ports, carriers, incoterms, HSCodes',
    color: '#8844F5',
  },
  {
    href: '/admin/access',
    label: 'ACCESS CONTROL',
    desc: 'Users, roles, and permissions',
    color: '#22C55E',
  },
  {
    href: '/admin/change-log',
    label: 'CHANGE LOG',
    desc: 'Full audit trail of system changes',
    color: '#FBBF24',
  },
  {
    href: '/admin/data-quality',
    label: 'DATA QUALITY',
    desc: 'Nightly score per data rule (ISO/IEC 25012)',
    color: '#22C55E',
  },
  {
    href: '/admin/speed',
    label: 'SPEED',
    desc: 'Slowest database calls of the last 7 days',
    color: '#0EA5E9',
  },
  {
    href: '/admin/engineering-health',
    label: 'ENGINEERING HEALTH',
    desc: 'Measured state of security, quality, speed and operation',
    color: '#14B8A6',
  },
  {
    href: '/admin/compliance-tests',
    label: 'COMPLIANCE TESTS',
    desc: 'Listed tests with made-up data, and the evidence under each',
    color: '#EC4899',
  },
  {
    href: '/admin/tools',
    label: 'SYSTEM TOOLS',
    desc: 'B/L checker, rate engine, diagnostics',
    color: '#F97316',
  },
]

export default async function AdminPage() {
  const me = await getMe()
  const modules = adminModules.filter(m => me?.isSuperAdmin || !ADMIN_ONLY.includes(m.href))
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      {/* Header */}
      <div style={{ marginBottom: 28 }}>
        <div
          style={{
            fontFamily: "'Poppins',sans-serif",
            fontSize: 12,
            color: 'var(--byk-dim)',
            letterSpacing: '0.03em',
            marginBottom: 6,
          }}
        >
          SYSTEM
        </div>
        <h1
          style={{
            margin: '0 0 4px',
            fontFamily: "'Poppins',sans-serif",
            fontWeight: 700,
            fontSize: 24,
            color: 'var(--byk-text)',
            letterSpacing: '0.01em',
          }}
        >
          ADMIN PANEL
        </h1>
        <div
          style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: 'var(--byk-dim)', letterSpacing: '0.03em' }}
        >
          SYSTEM CONFIGURATION & ADMINISTRATION
        </div>
      </div>

      {/* Warning banner */}
      <div
        style={{
          background: 'rgba(251,191,36,0.08)',
          border: '1px solid rgba(251,191,36,0.3)',
          borderRadius: 8,
          padding: '10px 16px',
          marginBottom: 24,
          display: 'flex',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <Sign name="warning" size={20} />
        <span style={{ fontFamily: "'Poppins',sans-serif", fontSize: 12, color: '#FBBF24', letterSpacing: '0.03em' }}>
          ADMIN ACCESS ONLY — CHANGES AFFECT ALL USERS AND TENANTS
        </span>
      </div>

      {/* Module grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 14 }}>
        {modules.map(mod => (
          <Link key={mod.href} href={mod.href} style={{ textDecoration: 'none' }}>
            <div
              style={{
                background: 'var(--byk-surface)',
                border: '1px solid var(--byk-border)',
                borderRadius: 10,
                padding: '20px',
                cursor: 'pointer',
                borderTop: `2px solid ${mod.color}`,
                transition: 'border-color 0.15s',
              }}
            >
              <div style={{ marginBottom: 14 }}>
                <PageIcon href={mod.href} size={44} />
              </div>
              <div
                style={{
                  fontFamily: "'Poppins',sans-serif",
                  fontWeight: 700,
                  fontSize: 13,
                  color: 'var(--byk-text)',
                  letterSpacing: '0.03em',
                  marginBottom: 6,
                }}
              >
                {mod.label}
              </div>
              <div
                style={{ fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-sub)', lineHeight: 1.4 }}
              >
                {mod.desc}
              </div>
              <div
                style={{
                  marginTop: 14,
                  fontFamily: "'Poppins',sans-serif",
                  fontSize: 12,
                  color: mod.color,
                  letterSpacing: '0.03em',
                }}
              >
                OPEN →
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
