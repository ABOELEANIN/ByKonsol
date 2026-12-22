import { redirect } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { getMe } from '@/infra/session/me'
import { Sidebar } from '@/features/navigation'
import { SecurityGuard } from '@/features/access'
import { SessionGuard } from '@/features/access'
import { MobilePreview } from '@/features/access'
import { ActAsBar } from '@/features/access'
import { DirectorHome } from '@/features/director/home'
import { RealSpeed } from '@/features/admin/realSpeed'
import { AwaitingRoleBanner } from '@/features/signup'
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

  // Signed in but no company yet: register one, or say "I already have an account"
  if (!me) redirect('/onboarding')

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
        {me.portal_role === 'stakeholder_user' && <AwaitingRoleBanner />}
        {children}
        <ActAsBar />
        <MobilePreview />
        <SessionGuard />
        <SecurityGuard
          role={me.portal_role}
          k={String(me.tenant_id) + String(me.actingAsInternal) + String(me.actingAsManager)}
        />
        <DirectorHome />
        <RealSpeed />
      </main>
    </div>
  )
}
