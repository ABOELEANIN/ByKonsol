import { WorkPage } from '@/features/access/workPage'
import { OfficesClient } from '@/features/offices'

export const dynamic = 'force-dynamic'

// CUSTOMS OFFICES: published lists of customs offices. For managers and portal admins; the database checks every call.
export default function OfficesPage() {
  return (
    <WorkPage page="/customs/offices">
      <OfficesClient />
    </WorkPage>
  )
}
