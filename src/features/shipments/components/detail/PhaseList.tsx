import Link from 'next/link'
import { CollapseCard } from '@/shared/ui/Collapse'
import { toolHref, type SystemTool } from '@/lib/tools'
import type { shipmentSteps } from '../../data/pages'
import { stepsByPhase, toolOfStep } from '../../lib/phases'
import StepActions from '../StepActions'
import { font } from './look'

type Step = NonNullable<Awaited<ReturnType<typeof shipmentSteps>>['data']>[number]
type Phase = ReturnType<typeof stepsByPhase<Step>>[number]
type Ship = {
  id: string
  reference: string | null
  color: string
  canSkip: boolean
  tools: SystemTool[]
  created?: string | null
  /** Purchasing or Sales asked for it; Logistics makes the shipment later */
  request?: boolean
  plan?: { planned_at: string | null } | null
}

const stepStatusColor: Record<string, string> = {
  PENDING: 'var(--byk-dim)',
  IN_PROGRESS: '#129AF1',
  COMPLETED: '#22C55E',
  SKIPPED: 'var(--byk-sub)',
  BLOCKED: '#FB7185',
}

function PhaseHead({ phase, steps, color }: Phase & { color: string }) {
  const done = steps.filter(s => s.status === 'COMPLETED').length
  const total = steps.length
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)' }}>
          {String(phase.position).padStart(2, '0')}
        </span>
        <span
          style={{
            fontFamily: font,
            fontWeight: 700,
            fontSize: 13,
            color: 'var(--byk-text)',
            letterSpacing: '0.03em',
          }}
        >
          {phase.name}
        </span>
      </div>
      {total > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <div
            style={{
              width: 80,
              height: 3,
              background: 'var(--byk-bg)',
              borderRadius: 2,
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${(done / total) * 100}%`,
                height: '100%',
                background: color,
                transition: 'width 0.3s',
              }}
            />
          </div>
          <span style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)' }}>
            {done}/{total}
          </span>
        </div>
      )}
    </div>
  )
}

function StepTool({ tool, m }: { tool: SystemTool; m: Ship }) {
  const ext = tool.kind === 'LINK'
  return (
    <Link
      href={toolHref(tool, m.id, m.reference)}
      target={ext ? '_blank' : undefined}
      rel={ext ? 'noreferrer' : undefined}
      style={{
        fontFamily: font,
        fontSize: 12,
        color: tool.color,
        border: `1px solid ${tool.color}44`,
        borderRadius: 3,
        padding: '1px 6px',
        textDecoration: 'none',
        whiteSpace: 'nowrap',
      }}
    >
      {tool.icon} {tool.name}
    </Link>
  )
}

function StepLine({ ss, last, m }: { ss: Phase['steps'][number]; last: boolean; m: Ship }) {
  const tool = toolOfStep(m.tools, ss.stepDef.tool_type)
  return (
    <div
      style={{
        paddingBlock: '10px',
        paddingInline: '44px 20px',
        borderBottom: !last ? '1px solid var(--byk-bg)' : 'none',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            flexShrink: 0,
            background: stepStatusColor[ss.status] ?? 'var(--byk-dim)',
          }}
        />
        <span
          style={{
            fontFamily: font,
            fontWeight: 600,
            fontSize: 13,
            color: ss.status === 'COMPLETED' ? 'var(--byk-dim)' : 'var(--byk-text)',
          }}
        >
          {ss.stepDef.name}
        </span>
        {tool && <StepTool tool={tool} m={m} />}
        {ss.stepDef.is_external && (
          <span
            style={{
              fontFamily: font,
              fontSize: 12,
              color: '#4754E8',
              border: '1px solid rgba(71,84,232,0.2)',
              borderRadius: 3,
              padding: '1px 5px',
            }}
          >
            EXT
          </span>
        )}
        {ss.stepDef.sla_hours && (
          <span style={{ fontFamily: font, fontSize: 12, color: 'var(--byk-dim)' }}>{ss.stepDef.sla_hours}h</span>
        )}
      </div>
      <StepActions step={{ id: ss.id, status: ss.status, step_name: ss.stepDef.name }} canSkip={m.canSkip} />
    </div>
  )
}

const day = (at: string) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** A step before the steps of the process: what was done, and when */
function First({ name, said, at }: { name: string; said: string; at: string | null }) {
  return (
    <div
      style={{
        ...{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, padding: '14px 20px', borderRadius: 10 },
        ...{ background: 'var(--byk-surface)', border: '1px solid var(--byk-border)', fontFamily: font, fontSize: 13 },
      }}
    >
      <span
        style={{
          ...{ width: 8, height: 8, borderRadius: '50%' },
          background: at ? stepStatusColor.COMPLETED : stepStatusColor.PENDING,
        }}
      />
      <span style={{ fontWeight: 700, color: 'var(--byk-text)', letterSpacing: '0.03em' }}>{name}</span>
      <span style={{ color: 'var(--byk-dim)' }}>{said}</span>
      {at && <span style={{ color: 'var(--byk-dim)' }}>{day(at)}</span>}
    </div>
  )
}

/** Steps 1 and 2 of every process: a team created the shipping request, and Logistics plans its route */
function Begin({ created, request, plan }: Pick<Ship, 'created' | 'request' | 'plan'>) {
  return (
    <>
      {created && (
        <First name="THE TRIGGER" said={request ? 'Shipping request created' : 'Shipment created'} at={created} />
      )}
      {plan && (
        <First
          name="THE PLAN"
          said={plan.planned_at ? 'Route planned by the Logistics team' : 'Waits for the Logistics team'}
          at={plan.planned_at}
        />
      )}
    </>
  )
}

function NoSteps({ failed }: { failed: boolean }) {
  return (
    <div
      style={{
        background: 'var(--byk-surface)',
        border: '1px solid var(--byk-border)',
        borderRadius: 10,
        padding: '32px',
        textAlign: 'center',
      }}
    >
      <div style={{ fontFamily: font, fontSize: 13, color: 'var(--byk-dim)' }}>
        {failed ? (
          <span role="alert">Something went wrong. Please try again.</span>
        ) : (
          'NO WORKFLOW STEPS — TEMPLATE MAY NOT BE ASSIGNED'
        )}
      </div>
    </div>
  )
}

/** The steps of a shipment under their phases. `steps` is null when there was no answer. */
export function PhaseList({ steps, m }: { steps: Step[] | null; m: Ship }) {
  const phases = stepsByPhase(steps ?? [])
  if (!phases.length) return <NoSteps failed={!steps} />
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div
        style={{
          fontFamily: font,
          fontWeight: 700,
          fontSize: 13,
          color: 'var(--byk-text)',
          letterSpacing: '0.03em',
          marginBottom: 4,
        }}
      >
        WORKFLOW PHASES
      </div>
      <Begin created={m.created} request={m.request} plan={m.plan} />
      {phases.map(p => (
        <CollapseCard
          key={p.phase.id}
          id={'phase-' + p.phase.id}
          headerStyle={{ padding: '14px 20px', borderBottom: '1px solid var(--byk-border)' }}
          header={<PhaseHead {...p} color={m.color} />}
        >
          {p.steps.map((ss, i) => (
            <StepLine key={ss.id} ss={ss} last={i === p.steps.length - 1} m={m} />
          ))}
        </CollapseCard>
      ))}
    </div>
  )
}
