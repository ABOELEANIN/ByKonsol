import { WorkPage } from '@/features/access/workPage'
import { JobsClient } from '@/features/jobs'

export const dynamic = 'force-dynamic'

// BACKGROUND WORK: yearly reports in work, and what waits or failed. The database shows each person only what they may see.
export default function JobsPage() {
  return (
    <WorkPage page="/customs/jobs">
      <JobsClient />
    </WorkPage>
  )
}
