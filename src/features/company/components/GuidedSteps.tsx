'use client'
// Steps 2 to 4 of the guided upgrade, and the window that all four steps share.
import { through } from '@/infra/http/open'
import { useState, type ReactNode } from 'react'
import { FlowSwitches, ModuleSwitches, useModules } from '@/features/customs/settings'
import { createClient } from '@/infra/supabase/client'
import { NoAnswer } from '@/shared/ui/NoAnswer'
import { Badge, Btn, C, Drawer, exo, mono, errMsg } from '@/shared/ui/kit'
import { actAsManagerStart } from '../data/structure'
import type { Candidate, UpgradePlan } from '../lib/companies'
import { signsInAs, type Person, type Role } from '../lib/people'
import PeopleDrawers from './PeopleDrawers'
import { useCompanyPeople, type PeopleM } from './useCompanyPeople'
import type { MakePortal, Step } from './useMakePortal'

const STEPS: [Step, string][] = [
  [1, 'UPGRADE'],
  [2, 'LOGISTICS MANAGER'],
  [3, 'MODULES'],
  [4, 'CONNECTIONS'],
]
const note = { fontFamily: exo, fontSize: 13, color: C.muted, lineHeight: 1.7 } as const
const line = {
  display: 'flex',
  alignItems: 'center',
  gap: 12,
  flexWrap: 'wrap',
  padding: '10px 12px',
  borderBottom: `1px solid ${C.border}`,
} as const
const box = { border: `1px solid ${C.border}`, borderRadius: 4 } as const

const colorOf = (step: Step, now: Step) => (step === now ? C.text : step < now ? C.green : C.faint)
function Progress({ now }: { now: Step }) {
  return (
    <ol style={{ display: 'flex', gap: 18, flexWrap: 'wrap', listStyle: 'none', margin: 0, padding: 0 }}>
      {STEPS.map(([step, name]) => (
        <li
          key={step}
          aria-current={step === now ? 'step' : undefined}
          style={{
            ...{ display: 'flex', gap: 6, fontFamily: mono, fontSize: 12, color: colorOf(step, now) },
            borderBottom: `2px solid ${step === now ? C.indigo : 'transparent'}`,
            paddingBottom: 4,
          }}
        >
          <span>{step < now ? '✓' : step}</span>
          <span>{name}</span>
        </li>
      ))}
    </ol>
  )
}

const titleOf = (m: MakePortal) => {
  if (m.step > 1) return 'SET UP THE PORTAL CUSTOMER'
  return m.pick ? 'UPGRADE TO PORTAL CUSTOMER' : 'MAKE A PORTAL ORGANIZATION'
}
/** The window of one step. After step 1 the organization is a Portal Customer: the rest can wait, so it is CLOSE and not CANCEL. */
export function StepWindow({ m, actions, children }: { m: MakePortal; actions: ReactNode; children: ReactNode }) {
  return (
    <Drawer
      open
      onClose={m.close}
      kicker="PLATFORM"
      title={titleOf(m)}
      footer={
        <>
          <Btn variant="ghost" color={C.muted} onClick={m.close}>
            {m.step === 1 ? 'CANCEL' : 'CLOSE'}
          </Btn>
          {m.step > 2 && (
            <Btn variant="ghost" color={C.sec} onClick={() => m.go(m.step === 4 ? 3 : 2)}>
              BACK
            </Btn>
          )}
          {actions}
        </>
      }
    >
      <Progress now={m.step} />
      {m.step > 1 && (
        <div translate="no" style={{ fontFamily: exo, fontWeight: 600, fontSize: 16, color: C.text }}>
          {m.pick?.name}
        </div>
      )}
      {children}
    </Drawer>
  )
}

const isManager = (p: { portal_role: Role | null }) => p.portal_role === 'logistics_manager'
function PersonLine({ a, p }: { a: PeopleM; p: Person }) {
  return (
    <div style={line}>
      <div translate="no" style={{ flex: '1 1 200px' }}>
        <div style={{ fontFamily: exo, fontSize: 14, fontWeight: 600, color: C.text }}>{p.full_name}</div>
        <div style={{ fontFamily: mono, fontSize: 12, color: C.muted }}>{signsInAs(p)}</div>
      </div>
      {isManager(p) && <Badge color={C.green}>LOGISTICS MANAGER</Badge>}
      {a.rights(p).makeManager && (
        <Btn small color={C.green} onClick={() => a.makeManager(p.id)}>
          MAKE LM
        </Btn>
      )}
    </div>
  )
}

/** The people to choose from, and those who are invited and have no login yet. */
function PeopleOf({ a }: { a: PeopleM }) {
  if (a.why) return <NoAnswer why={a.why} again={a.loadAll} />
  if (a.loading) return <div style={note}>Loading…</div>
  const active = a.listed.filter(p => p.is_active)
  if (!active.length && !a.invites.length)
    return <div style={note}>This organization has no people yet. Add its Logistics Manager with + ADD PERSON.</div>
  return (
    <div style={box}>
      {active.map(p => (
        <PersonLine key={p.id} a={a} p={p} />
      ))}
      {a.invites.map(i => (
        <div key={i.id} style={line}>
          <span translate="no" style={{ flex: 1, fontFamily: exo, fontSize: 14, color: C.text }}>
            {i.full_name}
          </span>
          <Badge color={C.amber}>AWAITING LOGIN</Badge>
          <Btn small variant="ghost" color={C.green} onClick={() => a.openLogin(i)}>
            CREATE LOGIN
          </Btn>
        </div>
      ))}
    </div>
  )
}

type StepProps = { m: MakePortal; company: Candidate }
/** Step 2: one of its people becomes the Logistics Manager, or a new person. */
export function ManagerStep({ m, company, ...viewer }: StepProps & { viewerId: string; viewerRole: Role | null }) {
  const a = useCompanyPeople({ companyId: company.id, companyType: 'customer', ...viewer })
  const chosen = a.people.some(p => isManager(p) && p.is_active)
  return (
    <>
      <StepWindow m={m} actions={<Btn onClick={() => m.go(3)}>{chosen ? 'NEXT' : 'SKIP FOR NOW'}</Btn>}>
        <div style={note}>
          The Logistics Manager runs the organization: its people, its processes, its external organizations and its
          connections.
        </div>
        <PeopleOf a={a} />
        <div>
          <Btn small variant="ghost" color={C.indigo} onClick={() => a.openAdd()}>
            + ADD PERSON
          </Btn>
        </div>
        {!chosen && !a.loading && (
          <div style={{ ...note, color: C.amber }}>
            Without a Logistics Manager nobody in this organization can answer its connection requests.
          </div>
        )}
      </StepWindow>
      <PeopleDrawers a={a} />
      {a.node}
    </>
  )
}

/** Step 3: the compliance modules. A Portal Admin may only look: the switches belong to the Logistics Manager. */
export function ModulesStep({ m, company }: StepProps) {
  const a = useModules(company.id)
  return (
    <StepWindow m={m} actions={<Btn onClick={() => m.go(4)}>NEXT</Btn>}>
      <div style={note}>
        Orders, shipments and master data are always there. Customs is the base of the compliance modules, and it needs
        all four logistics modules.
      </div>
      {a.mods && !a.canEdit && (
        <div style={{ ...note, color: C.amber }}>Its Logistics Manager switches the modules on in Settings.</div>
      )}
      <NoAnswer why={a.why} again={() => void a.load()} />
      <div style={box}>
        <FlowSwitches a={a} />
        <ModuleSwitches a={a} />
      </div>
      {a.node}
    </StepWindow>
  )
}

const STATUS: Record<UpgradePlan['connections'][number]['status'], [string, string]> = {
  pending: ['WAITING', C.amber],
  approved: ['CONNECTED', C.green],
  rejected: ['DECLINED', C.red],
}
function ConnectionLines({ plan }: { plan: UpgradePlan }) {
  if (!plan.connections.length)
    return (
      <div style={note}>No Portal Customer has it as an external organization, so there is nothing to connect.</div>
    )
  return (
    <div style={box}>
      {plan.connections.map(c => (
        <div key={c.id} style={line}>
          <span translate="no" style={{ flex: 1, fontFamily: exo, fontSize: 14, color: C.text }}>
            {c.name}
          </span>
          <Badge color={STATUS[c.status][1]}>{STATUS[c.status][0]}</Badge>
        </div>
      ))}
    </div>
  )
}

/** Step 4: the connections that wait, and the way to answer them as its Logistics Manager. */
export function ConnectionsStep({ m, company }: StepProps) {
  const [busy, setBusy] = useState(false)
  const { plan } = m
  const waits = !!plan?.connections.some(c => c.status === 'pending')
  async function answer() {
    setBusy(true)
    const { error } = await actAsManagerStart(createClient(), { p_customer: company.id })
    if (!error) return window.location.assign(through('/connections'))
    setBusy(false)
    m.flash(errMsg(error), false)
  }
  return (
    <StepWindow m={m} actions={<Btn onClick={m.close}>DONE</Btn>}>
      <NoAnswer why={m.planWhy} again={m.planAgain} />
      {plan && <ConnectionLines plan={plan} />}
      {waits && (
        <>
          <div style={note}>
            Its Logistics Manager got a message and answers on the page CONNECTIONS. You can also act as its Logistics
            Manager and answer now.
          </div>
          <div>
            <Btn small color={C.green} disabled={busy} onClick={answer}>
              ANSWER AS ITS LOGISTICS MANAGER
            </Btn>
          </div>
        </>
      )}
    </StepWindow>
  )
}
