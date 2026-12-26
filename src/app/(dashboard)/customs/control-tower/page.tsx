import { TowerClient } from '@/features/tower'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// CONTROL TOWER: what is open at customs, by its own kind, and the ports by what they do.
// For managers, admins and people whose work role opens it; the database checks every call.
export default function ControlTowerPage() {
  return (
    <WorkPage page="/customs/control-tower">
      <TowerClient />
    </WorkPage>
  )
}
