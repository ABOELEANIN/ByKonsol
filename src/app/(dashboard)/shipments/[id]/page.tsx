import { createClient } from '@/infra/supabase/server'
import { notFound, redirect } from 'next/navigation'
import { RunPanel, SharedShipmentCard, ShipmentEmails, ShipmentWhatsApp, type Shared } from '@/features/shipments'
import {
  type Asked,
  colorOf,
  type ContractChoice,
  CourierCard,
  type CustomsOptions,
  CustomsOptionsCard,
  type CourierOf,
  FileCard,
  JourneyCard,
  LoadCard,
  type Next,
  NextCard,
  GoodsCard,
  type Goods,
  OrdersCard,
  type Papers,
  PapersCard,
  PhaseList,
  PlanCard,
  type PortDays,
  type StatusDate,
  StatusDatesCard,
  PortDaysCard,
  ServiceCard,
  SharedOnly,
  ShipmentFacts,
  type ShipmentFile,
  type ShipmentLoad,
  type ShipmentPlan,
  type ShipmentOrders,
  type ShipmentServices,
  type ShipmentTender,
  TenderCard,
  tenderKey,
  ShipmentHeader,
  ToolLinks,
  type Journey,
  toolsOf,
} from '@/features/shipments/detail'
import {
  contractChoices,
  customsOptions,
  getShared,
  issuedGoods,
  myBookings,
  shipmentCourier,
  shipmentDetail,
  shipmentFile,
  shipmentGoods,
  shipmentJourney,
  shipmentLoad,
  shipmentNext,
  shipmentOrders,
  shipmentPapers,
  shipmentPlan,
  shipmentDates,
  shipmentPortDays,
  shipmentServices,
  shipmentTender,
  shipmentSteps,
  shipmentView,
  systemTools,
} from '@/features/shipments/pages'
import { shipmentWork } from '@/features/providers/api'
import { WorkCard, type Work } from '@/features/providers/shipment'
import { getMe, mayOpenWholeRequest } from '@/infra/session/me'
import type { SystemTool } from '@/lib/tools'
import { levelOf } from '@/infra/session/work'
import { found, needed, recordOf, rowsOf } from '@/shared/lib/answers'

/** With somebody else on it, or here with the one who may add others. */
const isShared = (s: Shared, isManager: boolean) => s.parties.length > 1 || (s.owner_id === s.my_company && isManager)

type Person = Awaited<ReturnType<typeof getMe>>
const manages = (me: Person) => !!me && (me.portal_role === 'logistics_manager' || !!me.isPlatformAdmin)

/** A work role that only sees the file has no button to close it */
const closes = (me: Person) => manages(me) || levelOf(me?.work, 'SHIPMENTS') > 1
const isAdmin = (me: Person) => !!me?.isPlatformAdmin

/** What keeps the file open: for managers and people whose work role opens it; without an answer the page has no such card */
const fileFor = async (supabase: Awaited<ReturnType<typeof createClient>>, id: string, me: Person) =>
  manages(me) || levelOf(me?.work, 'SHIPMENTS') > 0
    ? recordOf<ShipmentFile>((await shipmentFile(supabase, id)).data)
    : null

/** What somebody it is shared with has to do: the goods to hand over, and the booking that is requested from a service provider */
async function forGuest(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const [goods, booked] = await Promise.all([issuedGoods(supabase, id), myBookings(supabase)])
  return { asked: rowsOf<Asked>(goods.data), booking: needed(booked)?.find(b => b.id === id) }
}

/** When the shipment was created, and whether it runs without a flow: only then a step can be skipped by hand */
const beginOf = (d: { flow_version: number | null; created_at: string | null } | null) => ({
  canSkip: !d?.flow_version,
  created: d?.created_at,
})

/** The page of a whole request is for managers: others are taken to its line in SHIPMENTS, or to the shipment it was loaded on */
function placeFor(s: { is_request: boolean | null; loaded_on: string | null; reference: string | null }, me: Person) {
  if (!s.is_request || mayOpenWholeRequest(me)) return null
  return s.loaded_on ? `/shipments/${s.loaded_on}` : `/shipments?find=${encodeURIComponent(s.reference ?? '')}`
}

type Parts = {
  id: string
  /** Whether the numbers of its requests lead to their pages */
  whole: boolean
  plan: ShipmentPlan | null
  services: ShipmentServices | null
  tender: ShipmentTender | null
  load: ShipmentLoad | null
}
/** THE PLAN, step 2 of every process: the route, then the services, then the tender; and step 3, the shipment. The services and
 *  rates of a shipment that was loaded stand on its requests. */
function PlanParts({ id, whole, plan, services, tender, load }: Parts) {
  const loaded = load?.request === false
  return (
    <>
      <PlanCard shipmentId={id} plan={plan} />
      {!loaded && services && (
        <ServiceCard key={`${services.mot} ${services.planned}`} shipmentId={id} services={services} />
      )}
      {!loaded && tender?.ready && <TenderCard key={tenderKey(tender)} shipmentId={id} tender={tender} />}
      <LoadCard id={id} load={load} way={plan} whole={whole} />
    </>
  )
}

type Way = {
  id: string
  live: boolean
  journey: Journey | null
  dates: StatusDate[] | null
  next: Next | null
  courier: CourierOf | null
  work: Work | null
}
/** Steps 4 and 5 of every process, the journey and then customs or the warehouse, and the courier on the way */
const WayParts = ({ id, live, journey, dates, next, courier, work }: Way) => (
  <>
    <JourneyCard shipmentId={id} journey={journey} />
    <WorkCard shipmentId={id} work={work} />
    <NextCard shipmentId={id} next={next} />
    <StatusDatesCard shipmentId={id} dates={dates} />
    <CourierCard shipmentId={id} courier={courier} live={live} />
  </>
)

export default async function ShipmentDetailPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const supabase = await createClient()
  const [me, view, sharedView] = await Promise.all([
    getMe(),
    shipmentView(supabase, id).maybeSingle(),
    // the organizations on it and the common milestones (no private steps or documents)
    getShared(supabase, id),
  ])
  const shipment = found(view)
  const shared = found(sharedView) as Shared | null
  const isManager = manages(me)

  if (!shipment) {
    if (!shared) notFound()
    return <SharedOnly {...{ id, shared, isManager, ...(await forGuest(supabase, id)) }} />
  }
  const elsewhere = placeFor(shipment, me)
  if (elsewhere) redirect(elsewhere)

  const [
    { data: toolRows },
    details,
    stepList,
    { data: journey },
    { data: dates },
    { data: days },
    { data: contracts },
    paperList,
    file,
    { data: orders },
    { data: goods },
    { data: courier },
    { data: planned },
    { data: needs },
    { data: rates },
    { data: loaded },
    { data: next },
    { data: given },
    { data: regimes },
  ] = await Promise.all([
    systemTools(supabase),
    shipmentDetail(supabase, id),
    shipmentSteps(supabase, id),
    shipmentJourney(supabase, id),
    shipmentDates(supabase, id),
    shipmentPortDays(supabase, id),
    contractChoices(supabase),
    shipmentPapers(supabase, id),
    fileFor(supabase, id, me),
    shipmentOrders(supabase, id),
    shipmentGoods(supabase, id),
    shipmentCourier(supabase, id),
    shipmentPlan(supabase, id),
    shipmentServices(supabase, id),
    shipmentTender(supabase, id),
    shipmentLoad(supabase, id),
    shipmentNext(supabase, id),
    shipmentWork(supabase, id),
    customsOptions(supabase, id),
  ])
  const [detail, steps, tools] = [found(details), needed(stepList), rowsOf<SystemTool>(toolRows)]
  const { reference, module_code } = shipment
  const [plan, passed] = [recordOf<ShipmentPlan>(planned), dates as StatusDate[] | null]
  const way = { id, journey: recordOf<Journey>(journey), next: recordOf<Next>(next), dates: passed }
  const work = recordOf<Work>(given)

  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <ShipmentHeader id={id} shipment={shipment} description={detail?.description} />
      <RunPanel shipmentId={id} />
      <ShipmentWhatsApp shipmentId={id} />
      {shared && isShared(shared, isManager) && (
        <SharedShipmentCard shipmentId={id} initial={shared} isLogisticsManager={isManager} />
      )}
      <PlanParts
        {...{ id, plan, load: recordOf<ShipmentLoad>(loaded), whole: mayOpenWholeRequest(me) }}
        services={recordOf(needs)}
        tender={recordOf(rates)}
      />
      <CustomsOptionsCard shipmentId={id} options={recordOf<CustomsOptions>(regimes)} />
      <ShipmentFacts id={id} shipment={shipment} detail={detail} />
      <OrdersCard shipmentId={id} module={module_code ?? ''} home={recordOf<ShipmentOrders>(orders)} />
      <GoodsCard shipmentId={id} goods={recordOf<Goods>(goods)} />
      <WayParts {...way} work={work} live={isAdmin(me)} courier={recordOf<CourierOf>(courier)} />
      <PortDaysCard shipmentId={id} days={days as PortDays | null} contracts={rowsOf<ContractChoice>(contracts)} />
      <PapersCard papers={needed(paperList) as Papers | null} />
      <FileCard shipmentId={id} file={file} mayClose={closes(me)} />
      {detail?.tenant_id && <ShipmentEmails shipmentId={id} />}
      <PhaseList
        steps={steps}
        m={{
          reference,
          color: colorOf(module_code),
          ...beginOf(detail),
          request: !!shipment.is_request,
          plan,
          ...way,
          tools,
        }}
      />
      <ToolLinks tools={toolsOf(tools, module_code)} id={id} reference={reference} />
    </div>
  )
}
