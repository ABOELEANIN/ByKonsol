'use client'
import dynamic from 'next/dynamic'
import { PageHeader, useToast } from '@/shared/ui/kit'
import { NoAnswer, Waiting } from '@/shared/ui/NoAnswer'
import { Tabs } from '@/shared/ui/register'
import { useAdjustments, type Loaded, type Tab } from '../hooks/useAdjustments'
import { AdjustmentForm, StepForm } from './AdjustmentForms'
import { AdjustmentsList } from './AdjustmentsList'
import { RateForm, RatesTab } from './RatesTab'
import { WaitingTab } from './WaitingTab'

// One adjustment, and the tabs that are opened less often, are fetched when they are needed
const loading = () => null
const AdjustmentWindow = dynamic(() => import('./AdjustmentWindow').then(m => m.AdjustmentWindow), { loading })
const BooksTab = dynamic(() => import('./BooksTab').then(m => m.BooksTab), { loading })
const SumsTab = dynamic(() => import('./SumsTab').then(m => m.SumsTab), { loading })

const TABS: [Tab, string][] = [
  ['LIST', 'ADJUSTMENTS'],
  ['WAITING', 'SETTLEMENTS NOT IN THE COST YET'],
  ['BOOKS', 'BOOKS'],
  ['RATES', 'EXCHANGE RATES'],
  ['SUMS', 'SUMS'],
]
const PAGES = { LIST: AdjustmentsList, WAITING: WaitingTab, BOOKS: BooksTab, RATES: RatesTab, SUMS: SumsTab }

function Loadable({ m }: { m: Loaded }) {
  const Page = PAGES[m.tab]
  return (
    <>
      <NoAnswer why={m.why} again={m.load} />
      <Tabs tabs={TABS} at={m.tab} go={m.setTab} />
      <Page m={m} />
      {m.shown && <AdjustmentWindow m={m} a={m.shown} />}
      <AdjustmentForm m={m} />
      <StepForm m={m} />
      <RateForm m={m} />
    </>
  )
}

/** LANDED COST ADJUSTMENTS: the cost of goods before and after a settlement with customs, and what Finance did with it */
export function AdjustmentsClient() {
  const { flash, node } = useToast()
  const m = useAdjustments(flash)
  const { home } = m
  return (
    <div style={{ padding: '28px 32px', maxWidth: '100%' }}>
      <PageHeader
        kicker="LANDED COST MANAGEMENT"
        title="LANDED COST ADJUSTMENTS"
        sub="What customs settles after the goods came in: the landed cost before and after, where the change belongs, and what Finance did with it."
      />
      {home ? <Loadable m={{ ...m, home }} /> : <Waiting why={m.why} again={m.load} />}
      {node}
    </div>
  )
}
