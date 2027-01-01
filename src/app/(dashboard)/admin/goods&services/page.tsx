import { redirect } from '@/infra/http/open'
import { getMe } from '@/infra/session/me'
import { MasterView } from '@/features/master-data'
import { ItemsClient } from '@/features/items'

// Items: the item master runs on the new data layer (ItemsClient).
// Classifications, units and HS codes stay in Master Data (?view=classes).
export default async function ItemsPage(props: {
  searchParams?: Promise<{ t?: string; q?: string; view?: string; company?: string }>
}) {
  const searchParams = await props.searchParams
  const me = await getMe()
  if (!me) redirect('/login')
  if (searchParams?.view === 'classes' || (searchParams?.t && searchParams.t !== 'ITM')) {
    return (
      <MasterView
        title="GOODS & SERVICES · CLASSIFICATIONS"
        color="#34D399"
        searchParams={searchParams}
        note="Master Data · goods & services classes, units and HS codes · the list itself is under GOODS & SERVICES"
        only={['MC1', 'MC2', 'MC3', 'MC4', 'IRL', 'HSC', 'UOM']}
      />
    )
  }
  return (
    <ItemsClient
      isPlatformAdmin={!!me.isPlatformAdmin}
      initialQ={searchParams?.q}
      initialCompany={me.isPlatformAdmin ? searchParams?.company : undefined}
    />
  )
}
