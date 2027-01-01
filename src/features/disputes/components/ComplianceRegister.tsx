'use client'
import { Empty, PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { type Loaded, useRegister } from '../hooks/useRegister'
import type { Home, Tab } from '../lib/disputes'
import { Disputes } from './Disputes'
import { Findings } from './Findings'
import { Mandates } from './Mandates'
import { Points } from './Points'
import { Windows } from './Windows'

const PARTS = { REGISTER: Points, DISPUTES: Disputes, FINDINGS: Findings, MANDATES: Mandates }
const tabs = (home: Home): [Tab, string][] => [
  ['REGISTER', `REGISTER (${home.rows.length})`],
  ['DISPUTES', `DISPUTES (${home.disputes.filter(d => d.status === 'OPEN').length})`],
  ['FINDINGS', `FINDINGS AND ACTIONS (${home.findings.filter(f => !f.done_on).length})`],
  ['MANDATES', `MANDATES OF BROKERS (${home.mandates.length})`],
]
function Page({ m }: { m: Loaded }) {
  const Part = PARTS[m.tab]
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      <Tabs tabs={tabs(m.home)} at={m.tab} go={m.setTab} />
      <Part m={m} />
      <Windows m={m} />
    </>
  )
}

/** COMPLIANCE & DISPUTES: every open point with the page that settles it, disputes with customs, findings and actions */
export function ComplianceRegister({ tab }: { tab?: string }) {
  const { flash, node } = useToast()
  const m = useRegister(flash, tab)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="MYCOMPLIANCE"
        title="COMPLIANCE & DISPUTES"
        sub="Every open point with customs in one list, each dispute with its case file, findings and corrective actions."
      />
      {!home ? (
        <Waiting why={m.why} again={m.load} />
      ) : !home.rows ? (
        <Empty>Customs is switched off for this organization.</Empty>
      ) : (
        <Page m={{ ...m, home }} />
      )}
      {node}
    </div>
  )
}
