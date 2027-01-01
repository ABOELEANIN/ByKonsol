import { redirect } from '@/infra/http/open'
import { createClient } from '@/infra/supabase/server'
import { needed, recordOf } from '@/shared/lib/answers'
import { ProviderPortal } from './components/ProviderPortal'
import { providerHome } from './data/provider'
import { PORTALS, type Home, type Kind } from './lib/provider'
import { providerPerson } from './server'

/** FREIGHT FORWARDER, MAINLAND TRUCKER or CUSTOMS BROKER: only for an organization that is one (docs/adr/0079) */
const portal = (path: string) => {
  const kind = (Object.keys(PORTALS) as Kind[]).find(k => PORTALS[k].path === path)!
  return async function PortalPage() {
    const { me, first } = await providerPerson()
    if (!me.provider?.includes(kind)) redirect(first)
    const home = recordOf<Home>(needed(await providerHome(await createClient(), kind)))
    if (!home) redirect('/portal')
    return <ProviderPortal kind={kind} home={home} organization={me.organization_name} />
  }
}
export const ForwarderPage = portal('/provider/forwarder')
export const TruckerPage = portal('/provider/trucker')
export const BrokerPage = portal('/provider/broker')
