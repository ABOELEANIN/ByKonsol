'use client'
import { useState } from 'react'
import { Empty, PageHeader, Select, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useSteps } from '../hooks/useSteps'
import { ofTeam, TEAMS, type Steps } from '../lib/steps'
import { FinishedList, OpenList } from './StepLists'
import { PermitsTab } from './PermitsTab'

type Tab = 'OPEN' | 'DONE' | 'PERMITS'
const TABS: [Tab, string][] = [
  ['OPEN', 'OPEN STEPS'],
  ['DONE', 'FINISHED'],
  ['PERMITS', 'PERMITS'],
]
type Flash = (msg: string, ok?: boolean) => void

function Lists({ steps, tab, showPermits }: { steps: Steps; tab: 'OPEN' | 'DONE'; showPermits: () => void }) {
  const [team, setTeam] = useState('')
  return (
    <>
      <div style={{ maxWidth: 260, marginBottom: 12 }}>
        <Select aria-label="Team" value={team} onChange={setTeam} placeholder="All teams" options={TEAMS} />
      </div>
      {tab === 'OPEN' ? (
        <OpenList rows={ofTeam(steps.open, team)} showPermits={showPermits} />
      ) : (
        <FinishedList rows={ofTeam(steps.done, team)} showPermits={showPermits} />
      )}
    </>
  )
}

function Shown({ steps, reload, flash }: { steps: Steps; reload: () => void; flash: Flash }) {
  const [tab, setTab] = useState<Tab>('OPEN')
  const go = (to: Tab) => {
    // a permit that was just entered can have closed a step
    if (tab === 'PERMITS') reload()
    setTab(to)
  }
  return (
    <>
      <Tabs tabs={TABS.filter(([t]) => t !== 'PERMITS' || steps.permits)} at={tab} go={go} />
      {tab === 'PERMITS' ? (
        <PermitsTab flash={flash} />
      ) : (
        <Lists steps={steps} tab={tab} showPermits={() => setTab('PERMITS')} />
      )}
    </>
  )
}

/** OPEN STEPS: what every team has to do now, in one list, and the permits of the authorities */
export function StepsClient() {
  const { flash, node } = useToast()
  const { steps, none, why, load } = useSteps()
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="OPERATIONS"
        title="OPEN STEPS"
        sub="What every team has to do now. A step leaves the list when it is done on its own page, and stays under FINISHED for 90 days."
      />
      {steps && (
        <>
          <NoAnswer why={why} again={load} />
          <Shown steps={steps} reload={load} flash={flash} />
        </>
      )}
      {none && <Empty>This page is for the people who work on shipments and customs.</Empty>}
      {!steps && !none && <Waiting why={why} again={load} />}
      {node}
    </div>
  )
}
