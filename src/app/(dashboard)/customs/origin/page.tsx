import { OriginClient } from '@/features/origin'
import { Qiz } from '@/features/qiz'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// PROOF OF ORIGIN: the register of certificates and declarations, one product under every agreement, and the qualified zones.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function OriginPage() {
  return (
    <WorkPage page="/customs/origin">
      <OriginClient qiz={<Qiz />} />
    </WorkPage>
  )
}
