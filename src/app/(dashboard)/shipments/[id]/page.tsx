import { createClient } from '@/infra/supabase/server'
import { notFound } from 'next/navigation'
import { RunPanel, SharedShipmentCard, ShipmentEmails, ShipmentWhatsApp, type Shared } from '@/features/shipments'
import {
  colorOf,
  PhaseList,
  SharedOnly,
  ShipmentFacts,
  ShipmentHeader,
  ToolLinks,
  toolsOf,
} from '@/features/shipments/detail'
import { getShared, shipmentDetail, shipmentSteps, shipmentView, systemTools } from '@/features/shipments/pages'
import { getMe } from '@/infra/session/me'
import type { SystemTool } from '@/lib/tools'
import { rowsOf } from '@/shared/lib/answers'

export default async function ShipmentDetailPage(props: { params: Promise<{ id: string }> }) {
  const { id } = await props.params
  const supabase = await createClient()
  const [me, { data: shipment }, { data: sharedRaw }] = await Promise.all([
    getMe(),
    shipmentView(supabase, id).maybeSingle(),
    // the organizations on it and the common milestones (no private steps or documents)
    getShared(supabase, id),
  ])
  const shared = (sharedRaw || null) as Shared | null
  const isManager = me?.portal_role === 'logistics_manager' || !!me?.isPlatformAdmin

  if (!shipment) {
    if (!shared) notFound()
    return <SharedOnly id={id} shared={shared} isManager={isManager} />
  }

  const [{ data: toolRows }, { data: detail }, { data: steps }] = await Promise.all([
    systemTools(supabase),
    shipmentDetail(supabase, id),
    shipmentSteps(supabase, id),
  ])
  const tools = rowsOf<SystemTool>(toolRows)
  const { reference, module_code } = shipment

  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <ShipmentHeader id={id} shipment={shipment} description={detail?.description} />
      <RunPanel shipmentId={id} />
      <ShipmentWhatsApp shipmentId={id} />
      {shared && (shared.parties.length > 1 || (shared.owner_id === shared.my_company && isManager)) && (
        <SharedShipmentCard shipmentId={id} initial={shared} isLogisticsManager={isManager} />
      )}
      <ShipmentFacts shipment={shipment} detail={detail} />
      {detail?.tenant_id && <ShipmentEmails shipmentId={id} />}
      <PhaseList
        steps={steps}
        m={{ id, reference, color: colorOf(module_code), canSkip: !detail?.flow_version, tools }}
      />
      <ToolLinks tools={toolsOf(tools, module_code)} id={id} reference={reference} />
    </div>
  )
}
