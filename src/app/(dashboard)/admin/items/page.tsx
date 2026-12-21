import { redirect } from 'next/navigation'
import { getMe } from '@/infra/session/me'
import MasterView from '@/components/master/MasterView'
import ItemsClient from '@/components/items/ItemsClient'

// Items: the item master runs on the new data layer (ItemsClient).
// Classifications, units, HS and duty classes stay in Master Data (?view=classes).
export default async function ItemsPage(props: {
  searchParams?: Promise<{ t?: string; q?: string; view?: string; company?: string }>
}) {
  const searchParams = await props.searchParams
  const me = await getMe()
  if (!me) redirect('/login')
  if (searchParams?.view === 'classes' || (searchParams?.t && searchParams.t !== 'ITM')) {
    return (
      <MasterView
        title="ITEMS · CLASSIFICATIONS"
        color="#34D399"
        searchParams={searchParams}
        note="Master Data · item classes, units, HS and duty classes · the item list itself is under ITEMS"
        only={['MC1', 'MC2', 'MC3', 'MC4', 'IRL', 'HSC', 'DTC', 'UOM', 'CNV']}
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
