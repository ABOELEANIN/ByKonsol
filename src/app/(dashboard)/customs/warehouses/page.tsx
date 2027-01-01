import { BondedClient } from '@/features/bonded'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// CUSTOMS BONDED WAREHOUSES: public and private customs warehouses, the goods in them, and their counts.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function BondedWarehousesPage() {
  return (
    <WorkPage page="/customs/warehouses">
      <BondedClient />
    </WorkPage>
  )
}
