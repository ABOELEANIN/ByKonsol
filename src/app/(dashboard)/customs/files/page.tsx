import { FilesClient } from '@/features/clearance'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// CUSTOMS FILES: every shipment that customs has to clear, opened by the end of STEP 4 of a FIN or FOU shipment.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function FilesPage() {
  return (
    <WorkPage page="/customs/files">
      <FilesClient />
    </WorkPage>
  )
}
