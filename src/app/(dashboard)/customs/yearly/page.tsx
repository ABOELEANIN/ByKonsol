import { YearlyClient } from '@/features/yearly'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// YEARLY RECONCILIATION: fiscal years, used against accepted, and the yearly report to customs.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function YearlyPage() {
  return (
    <WorkPage page="/customs/yearly">
      <YearlyClient />
    </WorkPage>
  )
}
