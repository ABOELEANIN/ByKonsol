import FeatureSettings from '@/components/settings/Features'
import ComplianceSettings from '@/components/customs/Compliance'
import OrderEntrySettings, { SettingsCollapse } from '@/components/orders/OrderEntry'
import { createClient } from '@/infra/supabase/server'

// Two-column card grid. The first <div> holds the built-in cards and is flattened into the grid
// (display: contents); its first card (the page title) spans both columns.
const GRID_CSS =
  '.byk-set2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:24px;align-items:start;padding:24px 32px;max-width:1280px}.byk-set2>div:first-of-type{display:contents}.byk-set2>div:first-of-type>*{margin-bottom:24px}.byk-set2>div:first-of-type>*:first-child{grid-column:1/-1}@media (max-width:900px){.byk-set2{grid-template-columns:minmax(0,1fr);padding:16px}}'

export default async function SettingsPage() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  const section = (_title: string) => ({
    marginBottom: 24,
    background: 'var(--byk-surface)',
    border: '1px solid var(--byk-border)',
    borderRadius: 10,
    overflow: 'hidden' as const,
  })

  const sectionHeader = {
    padding: '12px 20px',
    background: 'var(--byk-bg)',
    borderBottom: '1px solid var(--byk-border)',
    fontFamily: "'Poppins',sans-serif",
    fontWeight: 700,
    fontSize: 13,
    color: 'var(--byk-sub)',
    letterSpacing: '0.03em',
  }

  const row = {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '12px 20px',
    borderBottom: '1px solid var(--byk-border)',
  }

  const label = {
    fontFamily: "'Poppins',sans-serif",
    fontSize: 12,
    color: 'var(--byk-sub)',
    letterSpacing: '0.03em',
  }

  const value = {
    fontFamily: "'Poppins',sans-serif",
    fontSize: 14,
    color: 'var(--byk-text)',
  }

  return (
    <div className="byk-set2">
      <style>{GRID_CSS}</style>
      <div>
        <div style={{ marginBottom: 28 }}>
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
            SETTINGS
          </h1>
          <div
            style={{
              fontFamily: "'Poppins',sans-serif",
              fontSize: 12,
              color: 'var(--byk-dim)',
              letterSpacing: '0.03em',
            }}
          >
            ACCOUNT & SYSTEM CONFIGURATION
          </div>
        </div>

        {/* Account section */}
        <div style={section('Account')}>
          <div style={sectionHeader}>ACCOUNT</div>
          <div style={row}>
            <span style={label}>EMAIL</span>
            <span style={value}>{user?.email}</span>
          </div>
          <div style={row}>
            <span style={label}>USER ID</span>
            <span style={{ ...value, fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-dim)' }}>
              {user?.id?.slice(0, 8)}...
            </span>
          </div>
          <div style={{ ...row, borderBottom: 'none' }}>
            <span style={label}>LAST SIGN IN</span>
            <span style={{ ...value, fontFamily: "'Poppins',sans-serif", fontSize: 13, color: 'var(--byk-sub)' }}>
              {user?.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString() : '—'}
            </span>
          </div>
        </div>

        {/* System section */}
        <div style={section('System')}>
          <div style={sectionHeader}>SYSTEM</div>
          <div style={row}>
            <span style={label}>PLATFORM</span>
            <span style={{ ...value, color: '#38BDF8' }}>ByKONSOL LOGISTICS ORCHESTRATION</span>
          </div>
          <div style={row}>
            <span style={label}>VERSION</span>
            <span style={{ ...value, fontFamily: "'Poppins',sans-serif", fontSize: 13, color: '#6366F1' }}>v1.0.0</span>
          </div>
          <div style={row}>
            <span style={label}>MODULES</span>
            <div style={{ display: 'flex', gap: 6 }}>
              {[
                ['FOU', '#38BDF8'],
                ['FIN', '#A855F7'],
                ['LOU', '#22C55E'],
                ['LIN', '#F97316'],
              ].map(([m, c]) => (
                <span
                  key={m}
                  style={{
                    background: c,
                    color: 'var(--byk-bg)',
                    borderRadius: 3,
                    padding: '2px 7px',
                    fontFamily: "'Poppins',sans-serif",
                    fontWeight: 900,
                    fontSize: 11,
                  }}
                >
                  {m}
                </span>
              ))}
            </div>
          </div>
          <div style={{ ...row, borderBottom: 'none' }}>
            <span style={label}>DATABASE</span>
            <span style={{ ...value, fontFamily: "'Poppins',sans-serif", fontSize: 13, color: '#22C55E' }}>
              ● CONNECTED
            </span>
          </div>
        </div>

        {/* Appearance section */}
        <div style={section('Appearance')}>
          <div style={sectionHeader}>APPEARANCE</div>
          <div style={row}>
            <span style={label}>THEME</span>
            <span style={{ ...value, color: '#38BDF8' }}>VOID DARK (DEFAULT)</span>
          </div>
          <div style={{ ...row, borderBottom: 'none' }}>
            <span style={label}>COLOR SCHEME</span>
            <div style={{ display: 'flex', gap: 6 }}>
              {['var(--byk-bg)', '#38BDF8', '#6366F1', '#A855F7'].map(c => (
                <div
                  key={c}
                  style={{
                    width: 16,
                    height: 16,
                    borderRadius: 3,
                    background: c,
                    border: '1px solid var(--byk-border)',
                  }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      <OrderEntrySettings />
      <ComplianceSettings />
      <FeatureSettings />
      <SettingsCollapse />
    </div>
  )
}
