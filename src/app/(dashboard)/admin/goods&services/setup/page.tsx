// /admin/goods&services/setup: item details for trading, manufacturing and services (owner 17 Dec 2026). The database checks every call.
import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { ItemSetupClient } from '@/features/items/setup'

export const dynamic = 'force-dynamic'

export default async function ItemSetupPage(props: {
  searchParams?: Promise<{ company?: string; item?: string; tab?: string }>
}) {
  const searchParams = await props.searchParams
  const me = await getMe()
  if (!me) redirect('/login')
  return (
    <ItemSetupClient
      isPlatformAdmin={!!me.isPlatformAdmin}
      initialCompany={me.isPlatformAdmin ? searchParams?.company : undefined}
      initialItem={searchParams?.item}
      initialTab={searchParams?.tab}
    />
  )
}
