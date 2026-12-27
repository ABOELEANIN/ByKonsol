'use client'
import { createClient } from '@/infra/supabase/client'
import { modesOf, truckLabel } from '@/shared/lib/loadTypes'
import { LoadSign } from '@/shared/ui/LoadSign'
import { savePlan } from '../../data/shipments'
import { planForm, planSaved, siteName, type PlanForm, type ShipmentPlan } from '../../lib/plan'
import { EditCard } from './EditCard'
import { Field, grid, Shown } from './fields'
import { PlanBoxes } from './PlanBoxes'

function TruckType({ truck }: { truck: string | null }) {
  if (!truck) return null
  return (
    <Field shown label="TRUCK TYPE">
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
        <LoadSign load={truck} size={30} />
        <Shown value={truckLabel(truck)} words />
      </span>
    </Field>
  )
}

function PlanView({ plan }: { plan: ShipmentPlan }) {
  const mode = modesOf(plan.module).find(m => m.code === plan.mot)?.label ?? ''
  return (
    <div className="byk-kpi" style={grid}>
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
      {plan.abroad && (
        <>
          <Field shown label="PORT OF LOADING (POL)">
            <Shown value={plan.pol ?? ''} />
          </Field>
          <Field shown label="PORT OF TRANSIT (POT)">
            <Shown value={plan.pot ?? ''} />
          </Field>
          <Field shown label="PORT OF DISCHARGE (POD)">
            <Shown value={plan.pod ?? ''} />
          </Field>
          <Field shown label="PORT OF FILING (POF)">
            <Shown value={plan.pof ?? ''} />
          </Field>
        </>
      )}
      <Field shown label="DESTINATION FACILITY (DFC)">
        <Shown value={siteName(plan.destinations, plan.destination)} />
      </Field>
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
