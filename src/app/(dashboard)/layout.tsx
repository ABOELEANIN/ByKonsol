import { redirect } from 'next/navigation'
import { getSignedIn } from '@/infra/session/user'
import { getMe } from '@/infra/session/me'
import { Sidebar } from '@/features/navigation'
import { SecurityGuard } from '@/features/access'
import { SessionGuard } from '@/features/access'
import { MobilePreview } from '@/features/access'
import { readMyZone } from '@/features/account/zone'
import { ActAsBar } from '@/features/access'
import { DirectorHome } from '@/features/director/home'
import { RealSpeed } from '@/features/admin/realSpeed'
import { AwaitingRoleBanner } from '@/features/signup'
import { AppMain, AppShell } from '@/shared/ui/AppFrame'
import GlobalSearch from '@/shared/ui/GlobalSearch'
import { TimeZone } from '@/shared/ui/TimeZone'
import TableKit from '@/shared/ui/TableKit'

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user } = await getSignedIn()
  if (!user) redirect('/login')
  {
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal && aal.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') redirect('/mfa')
  }

  const [me, zone] = await Promise.all([getMe(), readMyZone(supabase)])
  if (me?.must_change_password) redirect('/account/password')

  // Signed in but no company yet: register one, or say "I already have an account"
  if (!me) redirect('/onboarding')

  return (
    <AppShell>
      <TimeZone zone={zone} />
      <Sidebar
        me={{
          full_name: me.full_name,
          username: me.username,
          organization_name: me.organization_name,
          portal_role: me.portal_role,
          isPlatformAdmin: me.isPlatformAdmin,
          canBuildProcesses: me.canBuildProcesses,
          work: me.work,
          provider: me.provider,
        }}
      />
      <TableKit isSuperAdmin={me.portal_role === 'super_admin'} />
      <AppMain>
        {me.isPlatformAdmin && <GlobalSearch />}
        {me.portal_role === 'stakeholder_user' && <AwaitingRoleBanner />}
        {children}
        <ActAsBar />
        <MobilePreview />
        <SessionGuard />
        <SecurityGuard
          role={me.portal_role}
          k={
            String(me.tenant_id) +
            String(me.actingAsInternal) +
            String(me.actingAsManager) +
            String(me.actingAsPortalAdmin)
          }
        />
        <DirectorHome />
        <RealSpeed />
      </AppMain>
    </AppShell>
  )
}
