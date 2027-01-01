import { ZonesClient } from '@/features/zones'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// FREE & ECONOMIC ZONES: periods of customs custody with counts, component certificates and valuation rules.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function ZonesPage() {
  return (
    <WorkPage page="/customs/zones">
      <ZonesClient />
    </WorkPage>
  )
}
