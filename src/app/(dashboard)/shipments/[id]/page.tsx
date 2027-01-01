import { createClient } from '@/infra/supabase/server'
import { notFound } from 'next/navigation'
import { redirect } from '@/infra/http/open'
import type { Shared } from '@/features/shipments'
import {
  type Asked,
  groupsFor,
  openTab,
  SharedOnly,
  ShipmentHeader,
  ShipmentTabs,
  type TabRights,
} from '@/features/shipments/detail'
import {
  getShared,
  issuedGoods,
  myBookings,
  shipmentDetail,
  shipmentTabs,
  shipmentView,
} from '@/features/shipments/pages'
import { getMe, mayOpenWholeRequest } from '@/infra/session/me'
import { found, needed, recordOf, rowsOf } from '@/shared/lib/answers'
import { manages, type Person, TabBody } from './tabs'

/** What somebody it is shared with has to do: the goods to hand over, and the booking that is requested from a service provider */
async function forGuest(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const [goods, booked] = await Promise.all([issuedGoods(supabase, id), myBookings(supabase)])
  return { asked: rowsOf<Asked>(goods.data), booking: needed(booked)?.find(b => b.id === id) }
}

/** The page of a whole request is for managers: others are taken to its line in SHIPMENTS, or to the shipment it was loaded on */
function placeFor(s: { is_request: boolean | null; loaded_on: string | null; reference: string | null }, me: Person) {
  if (!s.is_request || mayOpenWholeRequest(me)) return null
  return s.loaded_on ? `/shipments/${s.loaded_on}` : `/shipments?find=${encodeURIComponent(s.reference ?? '')}`
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }
/** One page for each shipment, for Logistics and Customs: 5 groups with 22 tabs (docs/adr/0094) */
export default async function ShipmentDetailPage(props: Props) {
  const [{ id }, { tab: asked }] = await Promise.all([props.params, props.searchParams])
  const supabase = await createClient()
  const [me, view, sharedView, details, rights] = await Promise.all([
    getMe(),
    shipmentView(supabase, id).maybeSingle(),
    // the organizations on it and the common milestones (no private steps or documents)
    getShared(supabase, id),
    shipmentDetail(supabase, id),
    shipmentTabs(supabase, id),
  ])
  const shipment = found(view)
  const shared = found(sharedView) as Shared | null

  if (!shipment) {
    if (!shared) notFound()
    return <SharedOnly {...{ id, shared, isManager: manages(me), ...(await forGuest(supabase, id)) }} />
  }
  const elsewhere = placeFor(shipment, me)
  if (elsewhere) redirect(elsewhere)

  const has = recordOf<TabRights>(rights.data)
  const groups = groupsFor(has, !!shipment.is_request)
  const tab = openTab(groups, asked)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <ShipmentHeader id={id} shipment={shipment} description={found(details)?.description} />
      <ShipmentTabs id={id} groups={groups} at={tab} states={has?.states} />
      <TabBody key={tab} {...{ id, tab, me, shipment, shared, db: supabase }} />
    </div>
  )
}
