import { redirect } from '@/infra/http/open'
import { WarehouseClient } from '@/features/shipments/warehouse'
import { getMe } from '@/infra/session/me'

// WAREHOUSE (30 Dec 2026, docs/adr/0073): STEP 5 of local shipments. LIN is unloaded here, LOU is loaded here.
export default async function WarehousePage() {
  const me = await getMe()
  if (!me) redirect('/login')
  const internal = me.portal_role === 'stakeholder_user' && me.company_type === 'customer'
  if (!me.isPlatformAdmin && me.portal_role !== 'logistics_manager' && !internal) redirect('/inbox')
  return <WarehouseClient companyName={me.organization_name || ''} />
}
