import { createClient } from '@/infra/supabase/server'
import { NewShipmentForm, type StartChoices } from '@/features/shipments/new'
import { issuedChoices } from '@/features/shipments/pages'
import { needed, recordOf } from '@/shared/lib/answers'
import { Crumbs, PageName } from '@/shared/ui/PageParts'

/** THE TRIGGER from the other side (docs/adr/0044): a vendor or customer asks for goods of orders that were issued to it */
export default async function NewPortalRequestPage() {
  const choices = recordOf<StartChoices>(needed(await issuedChoices(await createClient())))
  return (
    <div style={{ padding: '24px 32px', maxWidth: 900 }}>
      <Crumbs above={[['/portal', 'MY PORTAL']]} here="NEW SHIPPING REQUEST" color="#129AF1" />
      <PageName sub="THE TRIGGER · STEP 1">NEW SHIPPING REQUEST</PageName>
      <div style={{ marginTop: 20 }}>
        <NewShipmentForm choices={choices} issued />
      </div>
    </div>
  )
}
