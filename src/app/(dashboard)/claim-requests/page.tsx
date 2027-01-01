import { redirect } from '@/infra/http/open'
import { BillsClient, type InvoiceRow } from '@/features/providers'
import { providerBills } from '@/features/providers/api'
import { getMe } from '@/infra/session/me'
import { createClient } from '@/infra/supabase/server'
import { needed, rowsOf } from '@/shared/lib/answers'

/** CLAIM REQUESTS of the service providers (docs/adr/0108), for the managers of a Portal Customer */
export default async function ClaimRequestsPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.isPlatformAdmin && me.portal_role !== 'logistics_manager') redirect('/inbox')
  const rows = rowsOf<InvoiceRow>(needed(await providerBills(await createClient())))
  return <BillsClient rows={rows} kind="CLAIM" organization={me.organization_name || ''} />
}
