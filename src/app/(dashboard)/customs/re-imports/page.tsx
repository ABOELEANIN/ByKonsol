import { CrossingsClient } from '@/features/crossings'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// RE-IMPORTS: goods that came back, with the proof that they are the same.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function ReImportsPage() {
  return (
    <WorkPage page="/customs/re-imports">
      <CrossingsClient code="RIM" />
    </WorkPage>
  )
}
