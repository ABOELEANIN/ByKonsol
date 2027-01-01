import { Qiz } from '@/features/qiz'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// QUALIFIED ZONES: factories, products, periods with their shares, and one list of what stands in the way.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function QualifiedZonesPage() {
  return (
    <WorkPage page="/customs/qiz">
      <Qiz />
    </WorkPage>
  )
}
