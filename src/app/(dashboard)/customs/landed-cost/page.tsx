import { LandedClient } from '@/features/landed'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// LANDED COST: costs divided over the goods of a consignment, and the days of each container.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function LandedCostPage() {
  return (
    <WorkPage page="/customs/landed-cost">
      <LandedClient />
    </WorkPage>
  )
}
