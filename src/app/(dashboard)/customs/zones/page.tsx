import { ZonesClient } from '@/features/zones'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// FREE ZONES: entry permits, periods of customs custody with counts, production, component certificates, rules and fees.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function FreeZonesPage() {
  return (
    <WorkPage page="/customs/zones">
      <ZonesClient zone="FREE_ZONE" />
    </WorkPage>
  )
}
