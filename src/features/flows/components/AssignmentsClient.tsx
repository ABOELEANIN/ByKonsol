'use client'
// STEP ASSIGNMENT: each step of a process goes to a department or to one function in it, own or external.
import { useMemo } from 'react'
import { Badge, Btn, C, Empty, PageHeader, Panel, Select, exo, mono, useToast } from '@/shared/ui/kit'
import { plural } from '@/shared/lib/format'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { useAssignments, type Routing, type Step } from '../hooks/useAssignments'
import { assignmentChoices, assignmentLabel, choiceOf, type Assign } from '../lib/assignmentRules'

const MOD: Record<string, string> = { FOU: '#38BDF8', FIN: '#A855F7', LOU: '#22C55E', LIN: '#F97316' }

function StepRow({
  s,
  phase,
  r,
  owner,
  choices,
  busy,
  assign,
  unassign,
}: {
  s: Step
  phase: number
  r: Routing
  owner: string
  choices: ReturnType<typeof assignmentChoices>
  busy: boolean
  assign: (step: string, pick: string) => void
  unassign: (a: Assign) => void
}) {
  const mine = r.assigns.filter(a => a.step_id === s.id)
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '1fr 1.2fr 260px',
        gap: 12,
        alignItems: 'center',
        padding: '10px 16px',
        borderBottom: `1px solid ${C.border}`,
      }}
    >
      <div>
        <span style={{ fontFamily: mono, fontSize: 12, color: C.faint, marginInlineEnd: 8 }}>
          {phase}.{s.position}
        </span>
        <span style={{ fontFamily: exo, fontSize: 14, color: C.text }}>{s.name}</span>
        {s.is_external && (
          <span style={{ marginInlineStart: 8 }}>
            <Badge color={C.orange}>EXTERNAL</Badge>
          </span>
        )}
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {mine.length === 0 ? (
          <span style={{ fontFamily: mono, fontSize: 12, color: C.amber }}>UNASSIGNED</span>
        ) : (
          mine.map(a => {
            const d = r.depts.find(x => x.id === a.department_id)
            const internal = d?.organization_id === owner
            return (
              <span
                key={a.id}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontFamily: exo,
                  fontSize: 13,
                  color: internal ? C.green : C.orange,
                  border: `1px solid ${internal ? C.green : C.orange}44`,
                  borderRadius: 4,
                  paddingBlock: '2px',
                  paddingInline: '8px 4px',
                }}
              >
                {assignmentLabel(a, d, owner, r.companyNames, r.functionNames)}
                <button
                  type="button"
                  disabled={busy}
                  aria-label="Clear assignment"
                  onClick={() => unassign(a)}
                  title="Clear assignment"
                  style={{
                    background: 'none',
                    border: 'none',
                    color: C.muted,
                    cursor: 'pointer',
                    fontSize: 13,
                  }}
                >
                  ×
                </button>
              </span>
            )
          })
        )}
      </div>
      <Select
        value=""
        onChange={v => assign(s.id, v)}
        placeholder="+ assign to department or function…"
        options={choices.filter(o => !mine.some(a => choiceOf(a) === o.value))}
        style={{ padding: '6px 8px', fontSize: 13 }}
      />
    </div>
  )
}

type Part = { m: ReturnType<typeof useAssignments> }
type Tpl = NonNullable<Part['m']['tpl']>

const ModuleBadge = ({ code }: { code: string }) => <Badge color={MOD[code] || C.blue}>{code || 'PROCESS'}</Badge>

const Totals = ({ tpl, routing }: { tpl: Tpl; routing: Part['m']['routing'] }) => {
  const totalSteps = routing?.phases.reduce((n, p) => n + p.steps.length, 0) ?? 0
  const routed = new Set(routing?.assigns.map(a => a.step_id)).size
  const linked = routing?.linked.length ?? 0
  return (
    <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
      <ModuleBadge code={tpl.modules?.code || ''} />
      <span style={{ fontFamily: mono, fontSize: 12, color: C.muted, letterSpacing: '0.03em' }}>
        {routed} OF {totalSteps} STEPS ROUTED · {plural(linked, 'LINKED EXTERNAL ORGANIZATION')}
      </span>
    </div>
  )
}

/** The steps of each phase, with where each one goes */
function Phases({ m, tpl }: Part & { tpl: Tpl }) {
  const { routing, err, busy, assign, unassign } = m
  const choices = useMemo(
    () => (routing ? assignmentChoices(tpl.tenant_id, routing.depts, routing.fns, routing.companyNames) : []),
    [tpl, routing],
  )
  if (err)
    return (
      <Panel>
        <div role="alert" style={{ padding: 16, color: C.red, fontSize: 14 }}>
          {err}
        </div>
      </Panel>
    )
  if (!routing)
    return (
      <Panel>
        <Empty>LOADING…</Empty>
      </Panel>
    )
  return (
    <>
      {routing.phases.map(p => (
        <Panel
          key={p.id}
          id={p.id}
          title={`PHASE ${p.position} · ${p.name.toUpperCase()}`}
          style={{ marginBottom: 12 }}
        >
          {p.steps.length === 0 ? (
            <Empty>NO STEPS</Empty>
          ) : (
            p.steps.map(s => (
              <StepRow
                key={s.id}
                s={s}
                phase={p.position}
                r={routing}
                owner={tpl.tenant_id}
                choices={choices}
                busy={busy}
                assign={assign}
                unassign={unassign}
              />
            ))
          )}
        </Panel>
      ))}
      {choices.length === 0 && (
        <div style={{ fontFamily: mono, fontSize: 12, color: C.amber, marginTop: 8 }}>
          NO DEPARTMENTS AVAILABLE — CREATE INTERNAL DEPARTMENTS OR LINK AN EXTERNAL ORGANIZATION FIRST.
        </div>
      )}
    </>
  )
}

export default function AssignmentsClient({
  myCompanyId,
  isPlatformAdmin,
}: {
  myCompanyId: string
  isPlatformAdmin: boolean
}) {
  const { flash, node } = useToast()
  const m = useAssignments(myCompanyId, flash)
  const { tpls, tplId, setTplId, tpl, routing, companyNames, err, load } = m
  const nameOf = (t: Tpl) => (t.modules?.code ? `${t.modules.code} · ${t.name}` : t.name)
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="ROUTING"
        title="STEP ASSIGNMENT"
        sub="ASSIGN EACH STEP TO A DEPARTMENT, OR TO ONE FUNCTION IN IT — INTERNAL OR A LINKED EXTERNAL ORGANIZATION"
        right={
          <Select
            value={tplId}
            onChange={setTplId}
            style={{ width: 340 }}
            options={tpls.map(t => ({
              value: t.id,
              label: nameOf(t),
              group: isPlatformAdmin ? companyNames[t.tenant_id] || 'Organization' : undefined,
            }))}
          />
        }
      />

      {!tpl ? (
        <Panel>
          {err ? (
            <NoAnswer why={err} again={() => void m.loadList()} />
          ) : (
            <Empty>NO PROCESSES YET — CREATE ONE UNDER PROCESSES</Empty>
          )}
        </Panel>
      ) : (
        <>
          <Totals tpl={tpl} routing={routing} />
          <Phases m={m} tpl={tpl} />
          <div style={{ marginTop: 10 }}>
            <Btn small variant="ghost" color={C.sec} onClick={load}>
              REFRESH
            </Btn>
          </div>
        </>
      )}
      {node}
    </div>
  )
}
