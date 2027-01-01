import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { ProfileClient } from '@/features/account'

export const dynamic = 'force-dynamic'

// MY PROFILE (20 Dec 2026): every signed-in user, every role.
export default async function ProfilePage() {
  const me = await getMe()
  if (!me) redirect('/login')
  // nobody stands above the Super Admin, so that person also changes the own e-mail and department
  return <ProfileClient superAdminOf={me.isSuperAdmin ? me.tenant_id : undefined} />
}
