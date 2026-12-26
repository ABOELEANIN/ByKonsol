import { SettlementsClient } from '@/features/settlements'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// CUSTOMS SETTLEMENTS: the duty to settle on an import line, the charge for each month and the VAT on it.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function SettlementsPage() {
  return (
    <WorkPage page="/customs/settlements">
      <SettlementsClient />
    </WorkPage>
  )
}
