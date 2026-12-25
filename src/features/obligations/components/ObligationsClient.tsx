'use client'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useObligations, type Loaded, type Tab } from '../hooks/useObligations'
import { ChangeForm, Changes } from './Changes'
import { CoverTab } from './CoverTab'
import { Owed } from './Owed'
import { ReleaseForm, ReleasesTab, ReleaseWindow } from './ReleasesTab'
import { TreatmentForm, TreatmentTab } from './TreatmentTab'

const TABS: [Tab, string][] = [
  ['OWED', 'WHAT IS OWED'],
  ['CHANGES', 'CHANGES'],
  ['RELEASES', 'RELEASES FOR THE LOCAL MARKET'],
  ['COVER', 'GUARANTEE COVER'],
  ['TREATMENT', 'TREATMENT'],
]
const PAGES = { OWED: Owed, CHANGES: Changes, RELEASES: ReleasesTab, COVER: CoverTab, TREATMENT: TreatmentTab }

function Loadable({ m }: { m: Loaded }) {
  const Page = PAGES[m.tab]
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
      <Page m={m} />
      <ChangeForm m={m} />
      <TreatmentForm m={m} />
      <ReleaseForm m={m} />
      {m.shownRelease && <ReleaseWindow m={m} r={m.shownRelease} />}
    </>
  )
}

/** CUSTOMS OBLIGATIONS: what is owed on imports, every change of it, releases for the local market, cover and treatment */
export function ObligationsClient() {
  const { flash, node } = useToast()
  const m = useObligations(flash)
  const { home, releases } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="CUSTOMS MANAGEMENT"
        title="CUSTOMS OBLIGATIONS"
        sub="What is owed on every import, charge by charge: assessed, paid, suspended, deferred, in dispute and still to pay."
      />
      {home && releases ? <Loadable m={{ ...m, home, releases }} /> : <Waiting why={m.why} again={m.load} />}
      {node}
    </div>
  )
}
