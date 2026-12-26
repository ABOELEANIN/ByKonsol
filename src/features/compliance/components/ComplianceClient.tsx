'use client'
import { C, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs, Value } from '@/shared/ui/register'
import { useCompliance, type Loaded, type Tab } from '../hooks/useCompliance'
import { DefectsTab } from './DefectsTab'
import { EvidenceTab } from './EvidenceTab'
import { HistoryTab, RightsTab, RulesTab } from './ListTabs'
import { State } from './parts'
import { RunsTab } from './RunsTab'
import { TestsTab } from './TestsTab'

const TABS: [Tab, string][] = [
  ['TESTS', 'TESTS'],
  ['EVIDENCE', 'EVIDENCE'],
  ['RUNS', 'RUNS'],
  ['DEFECTS', 'DEFECTS'],
  ['RULES', 'RULES'],
  ['HISTORY', 'HISTORY'],
]
const PAGES = {
  ...{ TESTS: TestsTab, EVIDENCE: EvidenceTab, RUNS: RunsTab, DEFECTS: DefectsTab },
  ...{ RULES: RulesTab, HISTORY: HistoryTab, RIGHTS: RightsTab },
}

/** How far the run is that is going on now */
function Progress({ m }: { m: Loaded }) {
  const { going } = m
  if (!going) return null
  const done = going.passed + going.failed + going.blocked
  return (
    <div
      role="status"
      style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 12, color: C.sec, fontSize: 13 }}
    >
      <State>{going.status}</State>
      <progress aria-label="PROGRESS" value={done} max={going.tests} style={{ width: 220 }} />
      <Value>
        {done} / {going.tests}
      </Value>
    </div>
  )
}
function Page({ m }: { m: Loaded }) {
  const At = PAGES[m.tab]
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      <Progress m={m} />
      <Tabs tabs={m.home.may.give ? [...TABS, ['RIGHTS', 'RIGHTS']] : TABS} at={m.tab} go={m.setTab} />
      <At m={m} />
    </>
  )
}

/** COMPLIANCE TESTS: listed tests with made-up data, and the evidence under each of them */
export function ComplianceClient() {
  const { flash, node } = useToast()
  const m = useCompliance(flash)
  const { home } = m
  return (
    <div style={{ padding: '24px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="ADMIN"
        title="COMPLIANCE TESTS"
        sub="Quantities, duties and approvals, tried with made-up data. Every step shows what was expected and what was read back."
      />
      {home ? <Page m={{ ...m, home }} /> : <Waiting why={m.why} again={m.load} />}
      {node}
    </div>
  )
}
