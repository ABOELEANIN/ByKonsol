import { WorkPage } from '@/features/access/workPage'
import { Reconciliation } from '@/features/reconciliation'

export const dynamic = 'force-dynamic'

// CUSTOMS RECONCILIATION: eleven reconciliations with their status, open quantity, open amount and last day.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function ReconciliationPage() {
  return (
    <WorkPage page="/customs/reconciliation">
      <Reconciliation />
    </WorkPage>
  )
}
