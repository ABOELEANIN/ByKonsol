'use client'
import { createClient } from '@/infra/supabase/client'
import { modesOf, truckLabel } from '@/shared/lib/loadTypes'
import { isVehicle } from '@/shared/lib/vehicles'
import { EquipmentCode } from '@/shared/ui/VehicleName'
import { LoadSign } from '@/shared/ui/LoadSign'
import { PortName } from '@/shared/ui/PortName'
import { savePlan } from '../../data/shipments'
import { planForm, planSaved, siteName, type PlanForm, type ShipmentPlan } from '../../lib/plan'
import { EditCard } from './EditCard'
import { Field, Shown, wide } from './fields'
import { font } from './look'
import { PlanBoxes } from './PlanBoxes'

function TruckType({ truck }: { truck: string | null }) {
  if (!truck) return null
  return (
    <Field shown label="TRUCK TYPE">
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <LoadSign load={truck} size={30} />
        {isVehicle(truck) ? <EquipmentCode code={truck} /> : <Shown value={truckLabel(truck)} words />}
      </span>
    </Field>
  )
}

const PORTS = [
  ['PORT OF LOADING (POL)', 'pol'],
  ['PORT OF TRANSIT (POT)', 'pot'],
  ['PORT OF DISCHARGE (POD)', 'pod'],
  ['PORT OF FILING (POF)', 'pof'],
] as const

function PlanView({ plan }: { plan: ShipmentPlan }) {
  const mode = modesOf(plan.module).find(m => m.code === plan.mot)?.label ?? ''
  return (
    <div>
      <div style={wide(300)}>
        <Field shown label="MODE OF TRANSPORT (MOT)">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <LoadSign load={plan.mot ?? ''} size={30} />
            <Shown value={mode} words />
          </span>
        </Field>
        <TruckType truck={plan.truck} />
        <Field shown label="ORIGIN FACILITY (OFC)">
          <Shown value={siteName(plan.origins, plan.origin)} />
        </Field>
        <Field shown label="DESTINATION FACILITY (DFC)">
          <Shown value={siteName(plan.destinations, plan.destination)} />
        </Field>
      </div>
      {plan.abroad && (
        <div style={wide(240)}>
          {PORTS.map(([label, key]) => (
            <Field key={key} shown label={label}>
              <span translate="no" style={{ fontFamily: font, fontSize: 14, color: 'var(--byk-text)' }}>
                <PortName code={plan[key]} />
              </span>
            </Field>
          ))}
        </div>
      )}
      {plan.planned_by && (
        <Field shown label="PLANNED BY">
          <Shown value={plan.planned_by} />
        </Field>
      )}
    </div>
  )
}

/** THE MOVEMENT, the first part of THE PLAN: the Logistics team plans how the goods move. */
export default function PlanCard({ shipmentId, plan }: { shipmentId: string; plan: ShipmentPlan | null }) {
  if (!plan) return null
  return (
    <EditCard<ShipmentPlan, PlanForm>
      id="shipment-plan"
      title="THE MOVEMENT"
      icon="the-movement"
      note="Step 2, done by the Logistics team: plan how the goods move."
      first={plan}
      may={plan.may}
      open={p => (p.planned_at ? 'CHANGE THE ROUTE' : 'PLAN THE ROUTE')}
      formOf={planForm}
      view={p => <PlanView plan={p} />}
      boxes={(form, set) => <PlanBoxes {...{ shipmentId, plan, form, set }} />}
      save={f => savePlan(createClient(), { p_shipment: shipmentId, p: planSaved(f, plan.abroad) })}
    />
  )
}
