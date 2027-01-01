import { WorkPage } from '@/features/access/workPage'
import { CustomsReports } from '@/features/customsReports'

export const dynamic = 'force-dynamic'

// CUSTOMS REPORTS: twenty-two reports of customs, on the screen, as PDF and as Excel.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function CustomsReportsPage() {
  return (
    <WorkPage page="/customs/reports">
      <CustomsReports />
    </WorkPage>
  )
}
