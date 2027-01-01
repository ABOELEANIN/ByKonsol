import Link from '@/shared/lib/nav'
import { CollapseCard } from '@/shared/ui/Collapse'
import { toolHref, type SystemTool } from '@/lib/tools'
import { When } from '@/shared/ui/TimeZone'
import type { shipmentSteps } from '../../data/pages'
import { standOf, type Journey } from '../../lib/journey'
import { standOfNext, type Next } from '../../lib/next'
import { stepsByPhase, toolOfStep } from '../../lib/phases'
import { tabHref } from '../../lib/tabs'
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
  /** Nothing for a shipping request */
  journey?: Pick<Journey, 'now' | 'booking' | 'finished'> | null
  /** The step after it, at customs or at the warehouse */
  next?: Next | null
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

const WAITS = 'Waits for the Logistics team'
const DAY = { day: 'numeric', month: 'short', year: 'numeric' } as const

/** A step before the steps of the process: what was done, and when */
function First({ name, said, at, href }: { name: string; said: string; at: string | null; href?: string }) {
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
      {href ? (
        <Link href={href} style={{ fontWeight: 700, color: 'var(--byk-text)', letterSpacing: '0.03em' }}>
          {name}
        </Link>
      ) : (
        <span style={{ fontWeight: 700, color: 'var(--byk-text)', letterSpacing: '0.03em' }}>{name}</span>
      )}
      <span style={{ color: 'var(--byk-dim)' }}>{said}</span>
      {at && (
        <span style={{ color: 'var(--byk-dim)' }}>
          <When at={at} day lang="en-GB" how={DAY} />
        </span>
      )}
    </div>
  )
}

/** The steps of every process: a team asked for the shipment, Logistics planned the route, gave it a number and books its journey;
 *  then it goes to customs or to the warehouse */
function Steps({ m }: { m: Ship }) {
  if (!m.created) return null
  const { created, request, plan, journey, next } = m
  return (
    <>
      <First name="THE TRIGGER" said={request ? 'Shipping request created' : 'Shipment created'} at={created} />
      {plan && (
        <First
          name="THE PLAN"
          said={plan.planned_at ? 'Route planned by the Logistics team' : WAITS}
          at={plan.planned_at}
          href={tabHref(m.id, 'DETAILS')}
        />
      )}
      <First name="THE SHIPMENT" said={request ? WAITS : 'The shipment has its number'} at={request ? null : created} />
      {journey && <First name="THE JOURNEY" {...standOf(journey)} href={tabHref(m.id, 'BOOKING')} />}
      {next && <First {...standOfNext(next)} href={tabHref(m.id, 'DELIVERY')} />}
    </>
  )
}

/** The steps of a shipment, and under them the phases of a process that the organization built itself. `steps` is null when
 *  there was no answer. */
export function PhaseList({ steps, m }: { steps: Step[] | null; m: Ship }) {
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
        STEPS
      </div>
      <Steps m={m} />
      {!steps && (
        <p role="alert" style={{ fontFamily: font, fontSize: 13, color: 'var(--byk-dim)', margin: 0 }}>
          Something went wrong. Please try again.
        </p>
      )}
      {stepsByPhase(steps ?? []).map(p => (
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
