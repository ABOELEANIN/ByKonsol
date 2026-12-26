import { IdaClient } from '@/features/development'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// INDUSTRIAL DEVELOPMENT AUTHORITY: licences, products, capacity, import requirements and local content.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function IdaPage() {
  return (
    <WorkPage page="/customs/ida">
      <IdaClient />
    </WorkPage>
  )
}
