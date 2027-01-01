import { FilesClient } from '@/features/clearance'
import { wayAsked } from '@/features/customs/names'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// CUSTOMS FILES: every shipment that customs has to clear, opened by the end of STEP 4 of a FIN or FOU shipment.
// For managers, admins and people whose work role opens it; the database checks every call.
type Asked = { way?: string | string[] }
export default async function FilesPage(props: { searchParams: Promise<Asked> }) {
  const way = wayAsked((await props.searchParams).way)
  return (
    <WorkPage page="/customs/files">
      <FilesClient key={way} way={way} />
    </WorkPage>
  )
}
