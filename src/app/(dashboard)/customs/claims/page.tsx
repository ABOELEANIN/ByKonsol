import { ClaimsClient } from '@/features/claims'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// GUARANTEES & CLAIMS: customs guarantees, duty paid, drawback and export support claims, deadlines and legal sources.
// For managers, admins and people whose work role opens it; the database checks every call.
export default async function ClaimsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const { tab } = await searchParams
  return (
    <WorkPage page="/customs/claims">
      <ClaimsClient tab={tab} />
    </WorkPage>
  )
}
