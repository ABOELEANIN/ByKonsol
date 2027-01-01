import { WorkPage } from '@/features/access/workPage'
import { Finance } from '@/features/finance'

export const dynamic = 'force-dynamic'

// CUSTOMS FINANCE: what was estimated, worked out by the broker, assessed by customs and paid, side by side.
// For managers, admins and people whose work role opens it; the database checks every call.
export default async function FinancePage({ searchParams }: { searchParams: Promise<{ declaration?: string }> }) {
  const { declaration } = await searchParams
  return (
    <WorkPage page="/customs/finance">
      <Finance declaration={declaration} />
    </WorkPage>
  )
}
