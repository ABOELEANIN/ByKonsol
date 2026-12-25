'use client'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Hint, Tabs } from '@/shared/ui/register'
import { useLanded, type Tab } from '../hooks/useLanded'
import { Bills, BillStepWindow, BillWindow } from './Bills'
import { Containers, ContainerWindow } from './Containers'
import { ChargeWindow } from './ChargeWindow'
import { CostReports } from './CostReports'
import { Costs } from './Costs'
import { Kinds, KindWindow } from './Kinds'
import { PackingWindow } from './PackingWindow'
import { Prices, PriceWindow } from './Prices'

const TABS: [Tab, string][] = [
  ['COSTS', 'CONSIGNMENTS'],
  ['CONTAINERS', 'CONTAINER DAYS'],
  ['KINDS', 'KINDS OF COST'],
  ['PRICES', 'PRICES OF CONTRACTS'],
  ['BILLS', 'BILLS'],
  ['REPORTS', 'REPORTS'],
]

/** LANDED COST: what goods cost until they are in the store, and the days of each container */
export function LandedClient() {
  const { flash, node } = useToast()
  const m = useLanded(flash)
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="OPERATIONS"
        title="LANDED COST"
        sub="What goods cost until they are in the store: their value, freight and other costs, and the duty."
      />
      {!m.home ? (
        <Waiting why={m.why} again={m.load} />
      ) : (
        <>
          <NoAnswer why={m.why} again={m.load} />
          {!m.home.on && (
            <Hint>
              This module is switched off for this organization. The Logistics Manager can switch it on in Settings.
            </Hint>
          )}
          <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
          {m.tab === 'COSTS' && <Costs m={m} home={m.home} />}
          {m.tab === 'CONTAINERS' && <Containers m={m} home={m.home} />}
          {m.tab === 'KINDS' && <Kinds m={m} home={m.home} />}
          {m.tab === 'PRICES' && <Prices m={m} home={m.home} />}
          {m.tab === 'BILLS' && <Bills m={m.bills} on={m.home.on} />}
          {m.tab === 'REPORTS' && <CostReports flash={flash} />}
          <ChargeWindow m={m} home={m.home} />
          <ContainerWindow m={m} />
          <KindWindow m={m} home={m.home} />
          <PackingWindow m={m} />
          <PriceWindow m={m} home={m.home} />
          <BillWindow m={m.bills} />
          <BillStepWindow m={m.bills} />
        </>
      )}
      {node}
    </div>
  )
}
