import { CrossingsClient } from '@/features/crossings'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// PERMANENT EXPORTS: goods that leave for good, and what waits for their declaration.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function ExportsPage() {
  return (
    <WorkPage page="/customs/exports">
      <CrossingsClient code="EXF" />
    </WorkPage>
  )
}
