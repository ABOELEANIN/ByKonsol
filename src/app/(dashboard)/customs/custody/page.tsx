import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { WorkPage } from '@/features/access/workPage'
import { CustodyClient } from '@/features/customs/custody'

export const dynamic = 'force-dynamic'

// CUSTODY & DUTY RECOVERY (20 Dec 2026): customs custody of imported lots (temporary admission, drawback, free / economic zone),
// loss rules per scheme, and frozen export consumption. For managers, admins and people whose work role opens it; the database checks every call.
export default async function CustodyPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  return (
    <WorkPage page="/customs/custody">
      <CustodyClient companyName={me.organization_name} />
    </WorkPage>
  )
}
