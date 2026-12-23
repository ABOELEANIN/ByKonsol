import { redirect } from 'next/navigation'
import { createClient } from '@/infra/supabase/server'
import { companyRows } from '@/infra/session/companies'
import { getMe } from '@/infra/session/me'
import { needed } from '@/shared/lib/answers'
import { WecomSetupClient } from '@/features/messaging/wecom'

export const dynamic = 'force-dynamic'

export default async function WecomSetupPage() {
  const me = await getMe()
  if (!me) redirect('/login')
  if (!me.isPlatformAdmin) redirect('/wecom')
  // the organizations that use the portal; the others only stand in somebody's list
  const rows = needed(
    await companyRows(await createClient())
      .select('id, name, account_type')
      .in('account_type', ['customer', 'platform'])
      .order('name')
      .limit(1000),
  )
  const organizations = (rows || []).flatMap(o => (o.id && o.name ? [{ id: o.id, name: o.name }] : []))
  return <WecomSetupClient organizations={organizations} />
}
