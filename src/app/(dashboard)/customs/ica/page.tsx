import { IcaClient } from '@/features/industrial'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// INDUSTRIAL CONTROL AUTHORITY: consumption in four layers, production, mass balance and disagreements.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function IcaPage() {
  return (
    <WorkPage page="/customs/ica">
      <IcaClient />
    </WorkPage>
  )
}
