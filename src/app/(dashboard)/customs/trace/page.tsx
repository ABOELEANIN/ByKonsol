import { TraceClient } from '@/features/trace'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// MATERIAL TRACE: the way of a lot from its purchase order to the books, and of an export back to its materials.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function TracePage() {
  return (
    <WorkPage page="/customs/trace">
      <TraceClient />
    </WorkPage>
  )
}
