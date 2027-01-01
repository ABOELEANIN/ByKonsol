import { CrossingsClient } from '@/features/crossings'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// RE-EXPORTS: goods that leave again as they came.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function ReExportsPage() {
  return (
    <WorkPage page="/customs/re-exports">
      <CrossingsClient code="REX" />
    </WorkPage>
  )
}
