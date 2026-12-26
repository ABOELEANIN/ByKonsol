import { ObligationsClient } from '@/features/obligations'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// CUSTOMS OBLIGATIONS: what is owed on imports, its changes, releases for the local market, guarantee cover, treatment.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function ObligationsPage() {
  return (
    <WorkPage page="/customs/obligations">
      <ObligationsClient />
    </WorkPage>
  )
}
