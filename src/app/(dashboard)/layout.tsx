import { redirect } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { Sidebar } from '@/features/navigation'
import SecurityGuard from '@/components/portal/SecurityGuard'
import SessionGuard from '@/components/portal/SessionGuard'
import MobilePreview from '@/components/portal/MobilePreview'
import ActAsBar from '@/components/portal/ActAs'
import DirectorHome from '@/components/portal/DirectorHome'
import GlobalSearch from '@/shared/ui/GlobalSearch'
import TableKit from '@/shared/ui/TableKit'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') redirect('/mfa')
  }

  const me = await getMe()
  if (me?.must_change_password) redirect('/account/password')

  if (!me) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: 'var(--byk-bg)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            textAlign: 'center',
            fontFamily: "'Poppins',sans-serif",
            color: 'var(--byk-sub)',
            fontSize: 13,
            letterSpacing: '0.03em',
          }}
        >
          YOUR SIGN-IN IS NOT LINKED TO A COMPANY YET.
          <br />
          ASK YOUR LOGISTICS MANAGER OR THE PORTAL ADMIN.
          <form action="/auth/signout" method="post" style={{ marginTop: 18 }}>
            <button
              style={{
                background: 'transparent',
                border: '1px solid var(--byk-muted)',
                color: 'var(--byk-sub)',
                borderRadius: 6,
                padding: '6px 14px',
                fontFamily: 'inherit',
                cursor: 'pointer',
              }}
            >
              SIGN OUT
            </button>
          </form>
        </div>
      </div>
    )
  }

  return (
    <div className="byk-shell" style={{ display: 'flex', minHeight: '100vh', background: 'var(--byk-bg)' }}>
      <Sidebar
        me={{
          full_name: me.full_name,
          username: me.username,
          company_name: me.company_name,
          portal_role: me.portal_role,
          isPlatformAdmin: me.isPlatformAdmin,
          canBuildProcesses: me.canBuildProcesses,
        }}
      />
      <TableKit isSuperAdmin={me.portal_role === 'super_admin'} />
      <main className="byk-main" style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
        {me.isPlatformAdmin && <GlobalSearch />}
        {children}
        <ActAsBar />
        <MobilePreview />
        <SessionGuard />
        <SecurityGuard
          role={me.portal_role}
          k={String((me as any).tenant_id) + String((me as any).actingAsInternal) + String((me as any).actingAsManager)}
        />
        <DirectorHome />
      </main>
    </div>
  )
}
