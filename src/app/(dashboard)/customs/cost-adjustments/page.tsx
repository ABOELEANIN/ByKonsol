import { AdjustmentsClient } from '@/features/adjustments'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// LANDED COST ADJUSTMENTS: the cost of goods before and after a settlement with customs, with the report for Finance.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function CostAdjustmentsPage() {
  return (
    <WorkPage page="/customs/cost-adjustments">
      <AdjustmentsClient />
    </WorkPage>
  )
}
