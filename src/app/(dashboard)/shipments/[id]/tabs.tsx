// The tabs of the page of a shipment (docs/adr/0094): each reads only its own data, when it is opened.
import {
  askOf,
  type Authorization,
  AuthorizeCard,
  type Chances,
  type ContractChoice,
  CourierCard,
  type CourierOf,
  type CustomsOptions,
  type DeclarationNews,
  DeclarationNewsCard,
  type HsAccepted,
  HsAcceptedCard,
  CustomsOptionsCard,
  EightStatuses,
  ExportChancesCard,
  FileCard,
  fileOf,
  GoodsCard,
  type Goods,
  JourneyCard,
  LoadCard,
  type Journey,
  type Next,
  NextCard,
  OrdersCard,
  type Papers,
  PapersCard,
  type PaperTab,
  PhaseList,
  colorOf,
  PlanCard,
  type PortDays,
  PortDaysCard,
  ServiceCard,
  ShipmentFacts,
  type ShipmentFile,
  type ShipmentLoad,
  type ShipmentOrders,
  type ShipmentPlan,
  type ShipmentServices,
  type ShipmentTender,
  type StatusDate,
  StatusDatesCard,
  tablesOf,
  TabTables,
  TenderCard,
  tenderKey,
  ToolLinks,
  toolsOf,
} from '@/features/shipments/detail'
import { RunPanel, type Shared, SharedShipmentCard, ShipmentEmails, ShipmentWhatsApp } from '@/features/shipments'
import {
  contractChoices,
  customsOptions,
  declarationNews,
  exportChances,
  hsAccepted,
  openSteps,
  shipmentAuthorization,
  shipmentCourier,
  shipmentDates,
  shipmentDetail,
  shipmentFile,
  shipmentGoods,
  shipmentJourney,
  shipmentLoad,
  shipmentNext,
  shipmentOrders,
  shipmentPapers,
  shipmentPlan,
  shipmentPortDays,
  shipmentServices,
  shipmentStatusesOf,
  shipmentSteps,
  shipmentTab,
  shipmentTender,
  type shipmentView,
  systemTools,
} from '@/features/shipments/pages'
import type { StatusOf } from '@/features/my-map/statuses'
import { shipmentWork } from '@/features/providers/api'
import { WorkCard, type Work } from '@/features/providers/shipment'
import { ShipmentSteps, type Steps } from '@/features/steps/parts'
import { type getMe, mayOpenWholeRequest } from '@/infra/session/me'
import { levelOf } from '@/infra/session/work'
import type { createClient } from '@/infra/supabase/server'
import type { SystemTool } from '@/lib/tools'
import { found, needed, recordOf, rowsOf } from '@/shared/lib/answers'

export type Person = Awaited<ReturnType<typeof getMe>>
type Seen = NonNullable<Awaited<ReturnType<typeof shipmentView>>['data']>[number]
type Db = Awaited<ReturnType<typeof createClient>>
type Open = { id: string; tab: string; db: Db; me: Person; shipment: Seen; shared: Shared | null }
type One = (o: Open) => Promise<React.ReactNode>

export const manages = (me: Person) => !!me && (me.portal_role === 'logistics_manager' || !!me.isPlatformAdmin)
/** A work role that only sees the file has no button to close it */
const closes = (me: Person) => manages(me) || levelOf(me?.work, 'SHIPMENTS') > 1
/** With somebody else on it, or here with the one who may add others. */
const isShared = (s: Shared, manager: boolean) => s.parties.length > 1 || (s.owner_id === s.my_company && manager)
/** What keeps the file open: for managers and people whose work role opens it; without an answer the page has no such card */
const fileFor = async (db: Db, id: string, me: Person) =>
  manages(me) || levelOf(me?.work, 'SHIPMENTS') > 0 ? recordOf<ShipmentFile>((await shipmentFile(db, id)).data) : null
/** When the shipment was created, and whether it runs without a flow: only then a step can be skipped by hand */
const beginOf = (d: { flow_version: number | null; created_at: string | null } | null) => ({
  canSkip: !d?.flow_version,
  created: d?.created_at,
})

const Overview: One = async ({ id, db, me, shipment, shared }) => {
  const [{ data: toolRows }, details, stepList, { data: journey }, { data: dates }, file, planned, next, open, eight] =
    await Promise.all([
      systemTools(db),
      shipmentDetail(db, id),
      shipmentSteps(db, id),
      shipmentJourney(db, id),
      shipmentDates(db, id),
      fileFor(db, id, me),
      shipmentPlan(db, id),
      shipmentNext(db, id),
      openSteps(db),
      shipmentStatusesOf(db, id),
    ])
  const { reference, module_code } = shipment
  const tools = rowsOf<SystemTool>(toolRows)
  return (
    <>
      <EightStatuses id={id} statuses={rowsOf<StatusOf>(eight.data)} />
      <RunPanel shipmentId={id} />
      <ShipmentWhatsApp shipmentId={id} />
      {shared && isShared(shared, manages(me)) && (
        <SharedShipmentCard shipmentId={id} initial={shared} isLogisticsManager={manages(me)} />
      )}
      <ShipmentSteps steps={recordOf<Steps>(open.data)} reference={reference} />
      <FileCard shipmentId={id} file={file} mayClose={closes(me)} />
      <PhaseList
        steps={needed(stepList)}
        m={{
          ...{ id, reference, tools, color: colorOf(module_code), request: !!shipment.is_request },
          ...beginOf(found(details)),
          ...{ plan: recordOf<ShipmentPlan>(planned.data), journey: recordOf<Journey>(journey) },
          ...{ next: recordOf<Next>(next.data), dates: dates as StatusDate[] | null },
        }}
      />
      <ToolLinks tools={toolsOf(tools, module_code)} id={id} reference={reference} />
    </>
  )
}

const Orders: One = async o => {
  const { id, db, shipment } = o
  const [orders, goods] = await Promise.all([shipmentOrders(db, id), shipmentGoods(db, id)])
  return (
    <>
      <OrdersCard shipmentId={id} module={shipment.module_code ?? ''} home={recordOf<ShipmentOrders>(orders.data)} />
      <GoodsCard shipmentId={id} goods={recordOf<Goods>(goods.data)} />
      {!shipment.is_request && <Tables {...o} />}
    </>
  )
}

/** The papers of one kind, and what Customs says about their data */
const PapersTab: One = async o => {
  const papers = needed(await shipmentPapers(o.db, o.id)) as Papers | null
  return (
    <>
      <PapersCard key={o.tab} papers={papers} tab={o.tab as PaperTab} />
      {o.tab === 'DOCUMENTS' ? <ShipmentEmails shipmentId={o.id} /> : <Tables {...o} papers={papers} />}
    </>
  )
}

/** THE PLAN, step 2 of every process: the route; and step 3, the shipment */
const Details: One = async ({ id, db, me, shipment }) => {
  const [planned, loaded, details] = await Promise.all([
    shipmentPlan(db, id),
    shipmentLoad(db, id),
    shipmentDetail(db, id),
  ])
  const plan = recordOf<ShipmentPlan>(planned.data)
  return (
    <>
      <PlanCard shipmentId={id} plan={plan} />
      <LoadCard id={id} load={recordOf<ShipmentLoad>(loaded.data)} way={plan} whole={mayOpenWholeRequest(me)} />
      <ShipmentFacts id={id} shipment={shipment} detail={found(details)} />
    </>
  )
}

/** The services, the tender and the booking. The services and rates of a shipment that was loaded stand on its requests. */
const Booking: One = async ({ id, db }) => {
  const [needs, rates, loaded, journey, authorized] = await Promise.all([
    shipmentServices(db, id),
    shipmentTender(db, id),
    shipmentLoad(db, id),
    shipmentJourney(db, id),
    shipmentAuthorization(db, id),
  ])
  const own = recordOf<ShipmentLoad>(loaded.data)?.request !== false
  const services = own ? recordOf<ShipmentServices>(needs.data) : null
  const tender = own ? recordOf<ShipmentTender>(rates.data) : null
  return (
    <>
      {services && <ServiceCard key={`${services.mot} ${services.planned}`} shipmentId={id} services={services} />}
      {tender?.ready && <TenderCard key={tenderKey(tender)} shipmentId={id} tender={tender} />}
      <AuthorizeCard shipmentId={id} authorization={recordOf<Authorization>(authorized.data)} />
      <JourneyCard shipmentId={id} journey={recordOf<Journey>(journey.data)} />
    </>
  )
}

const Tracking: One = async ({ id, db, me }) => {
  const [dates, days, contracts, courier] = await Promise.all([
    shipmentDates(db, id),
    shipmentPortDays(db, id),
    contractChoices(db),
    shipmentCourier(db, id),
  ])
  return (
    <>
      <StatusDatesCard shipmentId={id} dates={dates.data as StatusDate[] | null} />
      <PortDaysCard
        shipmentId={id}
        days={days.data as PortDays | null}
        contracts={rowsOf<ContractChoice>(contracts.data)}
      />
      <CourierCard shipmentId={id} courier={recordOf<CourierOf>(courier.data)} live={!!me?.isPlatformAdmin} />
    </>
  )
}

/** The jobs of service providers, and step 5: the warehouse, or customs for an organization without the Customs module */
const Delivery: One = async ({ id, db }) => {
  const [given, next] = await Promise.all([shipmentWork(db, id), shipmentNext(db, id)])
  return (
    <>
      <WorkCard shipmentId={id} work={recordOf<Work>(given.data)} />
      <NextCard shipmentId={id} next={recordOf<Next>(next.data)} />
    </>
  )
}

const Release: One = async ({ id, db }) => (
  <NextCard shipmentId={id} next={recordOf<Next>((await shipmentNext(db, id)).data)} />
)

/** Before the declaration: the customs regimes, the authorization of an import, and what an export can do */
const Readiness: One = async o => {
  const [options, authorized, chances] = await Promise.all([
    customsOptions(o.db, o.id),
    shipmentAuthorization(o.db, o.id),
    exportChances(o.db, o.id),
  ])
  return (
    <>
      <AuthorizeCard shipmentId={o.id} authorization={recordOf<Authorization>(authorized.data)} />
      <CustomsOptionsCard shipmentId={o.id} options={recordOf<CustomsOptions>(options.data)} />
      <ExportChancesCard chances={recordOf<Chances>(chances.data)} />
      <Tables {...o} />
    </>
  )
}

/** Above the lists: the code customs accepted beside the one of the company */
const HsCodes: One = async o => (
  <>
    <HsAcceptedCard codes={recordOf<HsAccepted>((await hsAccepted(o.db, o.id)).data)} />
    <Tables {...o} />
  </>
)
const Declarations: One = async o => (
  <>
    <DeclarationNewsCard news={recordOf<DeclarationNews>((await declarationNews(o.db, o.id)).data)} />
    <Tables {...o} />
  </>
)

/** The lists of a tab that only reads. Their files carry the shipment and its UCRD or ACID. */
async function Tables({ id, db, tab, shipment, papers }: Open & { papers?: Papers | null }) {
  const ask = askOf(tab)
  if (!ask) return null
  const [answer, paper] = await Promise.all([
    shipmentTab(db, id, ask),
    papers === undefined ? shipmentPapers(db, id).then(p => needed(p) as Papers | null) : papers,
  ])
  return <TabTables id={id} tables={tablesOf(tab, recordOf(needed(answer)))} file={fileOf(shipment.reference, paper)} />
}

const TABS: Record<string, One> = {
  ...{ OVERVIEW: Overview, ORDERS: Orders, DETAILS: Details, BOOKING: Booking, TRACKING: Tracking },
  ...{ INVOICES: PapersTab, PACKING: PapersTab, SHIPPING: PapersTab, DOCUMENTS: PapersTab },
  ...{ DELIVERY: Delivery, RELEASE: Release, CST_READINESS: Readiness },
  ...{ HS: HsCodes, DECLARATIONS: Declarations },
}
/** What stands on the open tab: its cards, or the lists it shows */
export function TabBody(o: Open) {
  const Body = TABS[o.tab] ?? Tables
  return <Body {...o} />
}
