import { WorkPage } from '@/features/access/workPage'
import { ComplianceRegister } from '@/features/disputes'

export const dynamic = 'force-dynamic'

// COMPLIANCE & DISPUTES: sixteen kinds of points in one register, the case files of disputes, findings and corrective actions.
// For managers, admins and people whose work role opens it; the database checks every call.
export default async function CompliancePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams
  return (
    <WorkPage page="/customs/compliance">
      <ComplianceRegister tab={tab} />
    </WorkPage>
  )
}
