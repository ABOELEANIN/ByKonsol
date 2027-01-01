import { TransitClient } from '@/features/transit'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// TRANSIT: goods that travel under customs control, when they should arrive, and what was done about late ones.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function TransitPage() {
  return (
    <WorkPage page="/customs/transit">
      <TransitClient />
    </WorkPage>
  )
}
