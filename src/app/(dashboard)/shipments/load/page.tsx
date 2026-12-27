import { createClient } from '@/infra/supabase/server'
import { NewLoad, type LoadChoices } from '@/features/shipments/load'
import { loadChoices } from '@/features/shipments/pages'
import { needed, recordOf } from '@/shared/lib/answers'
import { Crumbs, PageName } from '@/shared/ui/PageParts'
import { Sign } from '@/shared/ui/Sign'

export default async function LoadPage(props: { searchParams: Promise<{ request?: string }> }) {
  const { request } = await props.searchParams
  const choices = recordOf<LoadChoices>(needed(await loadChoices(await createClient())))
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <Crumbs above={[['/shipments', 'SHIPMENTS']]} here="NEW SHIPMENT" color="#129AF1" />
      <PageName icon={<Sign name="shipments" size={30} />} sub="STEP 3 · LOAD SHIPPING REQUESTS ON A SHIPMENT">
        THE SHIPMENT
      </PageName>
      <div style={{ marginTop: 20 }}>
        {choices ? (
          <NewLoad choices={choices} first={request} />
        ) : (
          <div role="status" style={{ fontSize: 13, color: 'var(--byk-dim)' }}>
            Open this page as a person of the organization that ships.
          </div>
        )}
      </div>
    </div>
  )
}
