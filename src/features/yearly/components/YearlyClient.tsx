'use client'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useYearly, type Loaded, type Tab } from '../hooks/useYearly'
import { ReportTab } from './ReportTab'
import { SharesTab } from './SharesTab'
import { SoFarTab } from './SoFarTab'
import { YearlyForms } from './YearlyForms'
import { YearsTab } from './YearsTab'

const TABS: [Tab, string][] = [
  ['YEARS', 'FISCAL YEARS'],
  ['SO_FAR', 'RECONCILIATION SO FAR'],
  ['SHARES', 'SHARED ORDERS'],
  ['REPORT', 'YEARLY REPORT'],
]
const PAGES = { YEARS: YearsTab, SO_FAR: SoFarTab, SHARES: SharesTab, REPORT: ReportTab }

function Loadable({ m }: { m: Loaded }) {
  const Page = PAGES[m.tab]
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
      <Page m={m} />
      <YearlyForms m={m} />
    </>
  )
}

/** YEARLY RECONCILIATION: fiscal years and their periods, used against accepted, and the yearly report to customs */
export function YearlyClient() {
  const { flash, node } = useToast()
  const m = useYearly(flash)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="INDUSTRIAL COMPLIANCE"
        title="YEARLY RECONCILIATION"
        sub="Fiscal years, what was really used against what the authority accepts, and the yearly report to customs with its papers."
      />
      {home ? <Loadable m={{ ...m, home }} /> : <Waiting why={m.why} again={m.load} />}
      {node}
    </div>
  )
}
