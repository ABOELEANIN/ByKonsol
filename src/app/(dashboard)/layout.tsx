import { headers } from 'next/headers'
import { notFound } from 'next/navigation'
import { redirect } from '@/infra/http/open'
import { getSignedIn } from '@/infra/session/user'
import { getMe } from '@/infra/session/me'
import { MenuAddresses, Sidebar } from '@/features/navigation'
import { addressHolds, menuLayout } from '@/features/navigation/server'
import { ADDRESS } from '@/infra/http/address'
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

/** The code of the two-step sign-in is still to come */
async function codeWaits(supabase: Awaited<ReturnType<typeof getSignedIn>>['supabase']) {
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  return aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2'
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { supabase, user } = await getSignedIn()
  if (!user) redirect('/login')
  if (await codeWaits(supabase)) redirect('/mfa')

  const [me, zones, menu] = await Promise.all([getMe(), readMyZone(supabase), menuLayout(supabase)])
  if (me?.must_change_password) redirect('/account/password')

  // Signed in but no company yet: register one, or say "I already have an account"
  if (!me) redirect('/onboarding')
  // the menu does not have this address, or not any more
  if (!addressHolds(menu, (await headers()).get(ADDRESS))) notFound()

  return (
    <MenuAddresses rows={menu} role={me.portal_role}>
      <AppShell>
        <TimeZone {...zones} />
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
    </MenuAddresses>
  )
}
