import { CrossingsClient } from '@/features/crossings'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// TEMPORARY EXPORTS: goods that are abroad for a time.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function TemporaryExportsPage() {
  return (
    <WorkPage page="/customs/temporary-exports">
      <CrossingsClient code="EXT" />
    </WorkPage>
  )
}
