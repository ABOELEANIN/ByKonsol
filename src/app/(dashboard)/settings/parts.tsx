// What the page with all settings (page.tsx) and the page of one setting ([section]/page.tsx) share.
import { companyRows } from '@/infra/session/companies'
import { getMe } from '@/infra/session/me'
import { getSignedIn } from '@/infra/session/user'
import { needed } from '@/shared/lib/answers'

/** The Portal Super Admin picks whose settings are shown: ByKonsol or a Portal Customer. Everybody else has only their own. */
export async function pickedOrganization(asked: string | undefined) {
  const me = await getMe()
  if (!me?.isSuperAdmin) return null
  const { supabase } = await getSignedIn()
  const rows = needed(
    await companyRows(supabase)
      .select('id, name, account_type')
      .in('account_type', ['customer', 'platform'])
      .order('name')
      .limit(1000),
  )
  const organizations = (rows || []).flatMap(o => (o.id && o.name ? [{ id: o.id, name: o.name }] : []))
  const company = organizations.find(o => o.id === asked)?.id ?? me.tenant_id
  return { organizations, company }
}

const section = {
  marginBottom: 24,
  background: 'var(--byk-surface)',
  border: '1px solid var(--byk-border)',
  borderRadius: 10,
  overflow: 'hidden' as const,
}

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

export function Account({ user }: { user: Awaited<ReturnType<typeof getSignedIn>>['user'] }) {
  return (
    <div style={section}>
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
  )
}

export function System() {
  return (
    <div style={section}>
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
  )
}
