import { ZonesClient } from '@/features/zones'
import { WorkPage } from '@/features/access/workPage'

export const dynamic = 'force-dynamic'

// ECONOMIC ZONES: the same work as FREE ZONES on tables, rules, fees and periods of their own (docs/adr/0104).
// For managers, admins and people whose work role opens it; the database checks every call.
export default function EconomicZonesPage() {
  return (
    <WorkPage page="/customs/economic-zones">
      <ZonesClient zone="ECONOMIC_ZONE" />
    </WorkPage>
  )
}
