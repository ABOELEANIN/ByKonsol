import { WorkPage } from '@/features/access/workPage'
import { Authorities } from '@/features/authorities'

export const dynamic = 'force-dynamic'

// GOEIC AND NTRA: the inspection or approval of an import by an authority, and the HS codes each one looks at.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function AuthoritiesPage() {
  return (
    <WorkPage page="/customs/authorities">
      <Authorities />
    </WorkPage>
  )
}
