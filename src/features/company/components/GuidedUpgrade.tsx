'use client'
import { Btn, C, Field, Input, exo, mono } from '@/shared/ui/kit'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { becomesText, type Candidate, type UpgradePlan } from '../lib/companies'
import type { Role } from '../lib/people'
import { ConnectionsStep, ManagerStep, ModulesStep, StepWindow } from './GuidedSteps'
import type { MakePortal } from './useMakePortal'

function CandidateRow({ c, on, onPick }: { c: Candidate; on: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onPick}
      style={{
        textAlign: 'start',
        padding: '10px 12px',
        cursor: 'pointer',
        border: 'none',
        borderBottom: `1px solid ${C.border}`,
        background: on ? 'rgba(71,84,232,0.10)' : 'transparent',
        borderInlineStart: `2px solid ${on ? C.indigo : 'transparent'}`,
      }}
    >
      <div style={{ fontFamily: exo, fontWeight: 600, fontSize: 14, color: on ? C.text : C.sec }}>{c.name}</div>
      <div style={{ fontFamily: mono, fontSize: 12, color: c.temporary ? C.amber : C.muted, marginTop: 3 }}>
        {`${c.tax_id} · ${c.country || '—'} · EXTERNAL ORGANIZATION`}
        {c.temporary && ' · TEMPORARY TAX ID'}
      </div>
    </button>
  )
}

/** The candidates, or what to do when there are none. */
function Candidates({ m }: { m: MakePortal }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        border: `1px solid ${C.border}`,
        borderRadius: 4,
        maxHeight: 280,
        overflowY: 'auto',
      }}
    >
      {m.found.length === 0 && (
        <div style={{ padding: 14, fontFamily: exo, fontSize: 13, color: C.muted }}>
          {m.search.trim().length < 2
            ? 'Type a name or Tax ID to find an external organization.'
            : 'No external organization matches. Use + NEW ORGANIZATION for an organization that is not in any list yet.'}
        </div>
      )}
      {m.found.map(c => (
        <CandidateRow key={c.id} c={c} on={m.pick?.id === c.id} onPick={() => m.setPick(c)} />
      ))}
    </div>
  )
}

const text = { fontFamily: exo, fontSize: 13, color: C.muted, lineHeight: 1.7 } as const

/** What happens to the picked organization, or why it can not become a Portal Customer. */
function Outcome({ name, plan }: { name: string; plan: UpgradePlan }) {
  if (plan.temporary)
    return (
      <div style={{ ...text, color: C.amber }}>
        This organization has a temporary Tax ID. Verify its real Tax ID in the External Organizations list first.
      </div>
    )
  return (
    <>
      {plan.request && (
        <div style={{ ...text, color: C.text }}>
          <div>Its External Admin asked for this upgrade.</div>
          {plan.request.note && <div translate="no">“{plan.request.note}”</div>}
        </div>
      )}
      <div style={text}>
        {becomesText(name, plan.listed_by.length).map(t => (
          <div key={t}>{t}</div>
        ))}
      </div>
      {plan.listed_by.length > 0 && (
        <Field label="PORTAL CUSTOMERS THAT HAVE IT AS AN EXTERNAL ORGANIZATION">
          <div translate="no" style={{ ...text, color: C.text }}>
            {plan.listed_by.join(', ')}
          </div>
        </Field>
      )}
    </>
  )
}

/** Step 1: which organization, and what happens to it. */
function UpgradeStep({ m }: { m: MakePortal }) {
  return (
    <StepWindow
      m={m}
      actions={
        <Btn disabled={m.busy || !m.pick || !m.plan || m.plan.temporary} onClick={m.make}>
          {m.busy ? 'SAVING…' : 'MAKE PORTAL CUSTOMER'}
        </Btn>
      }
    >
      {!m.fixed && (
        <Field label="FIND THE EXTERNAL ORGANIZATION">
          <Input
            autoFocus
            value={m.search}
            onChange={e => m.find(e.target.value)}
            placeholder="Name or Tax ID, at least 2 characters"
          />
        </Field>
      )}
      {m.why ? <NoAnswer why={m.why} again={m.again} /> : <Candidates m={m} />}
      <NoAnswer why={m.planWhy} again={m.planAgain} />
      {m.pick && m.plan && <Outcome name={m.pick.name} plan={m.plan} />}
    </StepWindow>
  )
}

/** An external organization becomes a Portal Customer in one window: the upgrade, its Logistics Manager, its modules, its connections. */
export function GuidedUpgrade({ m, ...viewer }: { m: MakePortal; viewerId: string; viewerRole: Role | null }) {
  if (!m.open) return null
  if (m.step === 1 || !m.pick) return <UpgradeStep m={m} />
  if (m.step === 2) return <ManagerStep m={m} company={m.pick} {...viewer} />
  return m.step === 3 ? <ModulesStep m={m} company={m.pick} /> : <ConnectionsStep m={m} company={m.pick} />
}
