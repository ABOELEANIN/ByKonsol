import { OriginClient } from '@/features/origin'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// PROOF OF ORIGIN: the register of certificates and declarations, and one product under every agreement.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function OriginPage() {
  return (
    <WorkPage page="/customs/origin">
      <OriginClient />
    </WorkPage>
  )
}
