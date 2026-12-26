'use client'
import { C, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs, Value, Word } from '@/shared/ui/register'
import { useApprovals, type Loaded, type Tab } from '../hooks/useApprovals'
import { Decided } from './Decided'
import { DecisionWindow, WaitingList } from './WaitingList'
import { Handovers, HandoverWindow } from './Handovers'
import { WorkRoles } from './WorkRoles'

const TABS: [Tab, string][] = [
  ['waiting', 'WAITING'],
  ['absence', 'DURING AN ABSENCE'],
  ['decided', 'DECIDED HERE'],
]
const MANAGERS: [Tab, string][] = [['roles', 'WORK ROLES']]
const PAGES = { waiting: WaitingList, absence: Handovers, decided: Decided, roles: WorkRoles }

function Loadable({ m }: { m: Loaded }) {
  const Page = PAGES[m.tab]
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      {m.home.stands_in.map(s => (
        <div key={s.name + s.last_day} style={{ color: C.sec, fontSize: 13, marginBottom: 10 }}>
          <Word>You approve for</Word> <Value>{`${s.name} → ${s.last_day}`}</Value>
        </div>
      ))}
      <Tabs tabs={m.home.manager ? [...TABS, ...MANAGERS] : TABS} at={m.tab} go={m.setTab} />
      <Page m={m} />
      <DecisionWindow m={m} />
      <HandoverWindow m={m} />
    </>
  )
}

/** APPROVALS: everything that waits for a second person, and who decides while a manager is away */
export function ApprovalsClient() {
  const { flash, node } = useToast()
  const m = useApprovals(flash)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="OPERATIONS"
        title="APPROVALS"
        sub="Everything that waits for a second person, in one list. A manager who is away lets somebody else approve in the meantime."
      />
      {home ? <Loadable m={{ ...m, home }} /> : <Waiting why={m.why} again={m.load} />}
      {node}
    </div>
  )
}
