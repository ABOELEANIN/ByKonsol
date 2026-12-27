'use client'
import { createClient } from '@/infra/supabase/client'
import { modesOf } from '@/shared/lib/loadTypes'
import { savePlan } from '../../data/shipments'
import { isOwn, partsOf, planForm, planSaved, siteName, whoOf, type PlanForm, type ShipmentPlan } from '../../lib/plan'
import { EditCard } from './EditCard'
import { Field, grid, Shown } from './fields'
import { font } from './look'
import { PlanBoxes } from './PlanBoxes'

/** The Incoterm of the orders: who arranges and pays each part of the way */
function Terms({ plan }: { plan: ShipmentPlan }) {
  const { incoterm, abroad, inbound } = plan
  if (!incoterm)
    return (
      <div role="status" style={{ fontFamily: font, fontSize: 13, color: '#F97316', marginBottom: 16 }}>
        This shipment has no Incoterm: agree with the other side who arranges the transport.
      </div>
    )
  return (
    <div style={{ borderBottom: '1px solid var(--byk-border)', paddingBottom: 16, marginBottom: 16 }}>
      <div className="byk-kpi" style={grid}>
        <Field shown label="INCOTERM">
          <Shown value={[incoterm.code, incoterm.name].filter(Boolean).join(' · ')} />
        </Field>
        {partsOf(incoterm, abroad).map(([part, who]) => (
          <Field key={part} shown label={part}>
            <span
              style={{ fontFamily: font, fontSize: 14, fontWeight: isOwn(who, inbound) ? 700 : 400 }}
              title={isOwn(who, inbound) ? 'Your organization arranges this' : undefined}
            >
              {whoOf(who) || '—'}
              {isOwn(who, inbound) && ' ●'}
            </span>
          </Field>
        ))}
      </div>
      <div style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)', marginTop: 10 }}>
        <span aria-hidden>●</span> <span>Your organization arranges this</span>
      </div>
    </div>
  )
}

function PlanView({ plan }: { plan: ShipmentPlan }) {
  const mode = modesOf(plan.module).find(m => m.code === plan.mot)?.label ?? ''
  return (
    <div className="byk-kpi" style={grid}>
      <Field shown label="MODE OF TRANSPORT (MOT)">
        <Shown value={mode} words />
      </Field>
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

/** THE PLAN, step 2 of every process: the Logistics team checks the Incoterm and plans how the goods move. */
export default function PlanCard({ shipmentId, plan }: { shipmentId: string; plan: ShipmentPlan | null }) {
  if (!plan) return null
  return (
    <EditCard<ShipmentPlan, PlanForm>
      id="shipment-plan"
      title="THE PLAN"
      note="Step 2, done by the Logistics team: check the Incoterm and plan the route."
      first={plan}
      may={plan.may}
      open={p => (p.planned_at ? 'CHANGE THE PLAN' : 'PLAN THE ROUTE')}
      formOf={planForm}
      view={p => (
        <>
          <Terms plan={p} />
          <PlanView plan={p} />
        </>
      )}
      boxes={(form, set) => (
        <>
          <Terms plan={plan} />
          <PlanBoxes {...{ shipmentId, plan, form, set }} />
        </>
      )}
      save={f => savePlan(createClient(), { p_shipment: shipmentId, p: planSaved(f, plan.abroad) })}
    />
  )
}
